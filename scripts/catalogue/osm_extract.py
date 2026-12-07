#!/usr/bin/env python3
"""F6C C1 — OSM extraction (build-time only).

Reads a pinned Geofabrik `slovenia-latest.osm.pbf` with pyosmium (the Python binding of libosmium) and writes ONE compact,
deterministic JSON file with everything the catalogue build needs:

  * every `type=route` + `route=hiking|foot` relation that has a member way inside a requested box,
    with its member list and the geometry/tags of its member ways,
  * named destination and gateway features (peaks, huts, saddles, lakes, trailheads, parking, bus stops,
    places, ...) and roads inside the requested boxes,
  * the outer boundary ways of Slovenia (admin_level=2), used for the "starts in Slovenia" rule,
  * the municipality (admin_level=8) boundary ways near the boxes, used to give each route its statistical region.

The output is a RAW dataset: it is large and stays OUTSIDE the repository. Nothing here runs in `npm run verify`.

  python3 scripts/catalogue/osm_extract.py --pbf <file.osm.pbf> --out <extract.json.gz> \
      --bbox 13.30,46.10,14.30,46.60 --bbox 14.90,46.30,15.85,46.75

Setup (documented in data/catalogue/README.md):  python3 -m venv .venv-catalogue && .venv-catalogue/bin/pip install osmium
"""
import argparse
import gzip
import hashlib
import json
import sys

import osmium

WAY_TAGS = ('highway', 'sac_scale', 'via_ferrata_scale', 'access', 'foot', 'surface', 'trail_visibility', 'name')
ROAD_CLASSES = {'motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'unclassified', 'residential', 'service',
                'living_street', 'motorway_link', 'trunk_link', 'primary_link', 'secondary_link', 'tertiary_link'}
PLACES = {'village', 'hamlet', 'town', 'city', 'isolated_dwelling', 'locality', 'suburb'}
SHELTERS = {'basic_hut', 'weather_shelter', 'lean_to'}


def kind_of(tags):
    """Feature kind for the catalogue's destination/gateway/key-point checks, or None."""
    get = tags.get
    if get('natural') == 'peak': return 'peak'
    if get('natural') == 'saddle': return 'saddle'
    if get('mountain_pass') == 'yes' or get('highway') == 'mountain_pass': return 'pass'
    if get('tourism') in ('alpine_hut', 'wilderness_hut'): return 'hut'
    if get('amenity') == 'shelter' and get('shelter_type') in SHELTERS: return 'shelter'
    if get('highway') == 'trailhead': return 'trailhead'
    if get('amenity') == 'parking': return 'parking'
    if get('highway') == 'bus_stop': return 'bus-stop'
    if get('tourism') == 'viewpoint': return 'viewpoint'
    if get('waterway') == 'waterfall': return 'waterfall'
    if get('natural') == 'cave_entrance': return 'cave'
    if get('historic') == 'castle': return 'castle'
    if get('amenity') == 'place_of_worship' or get('building') in ('chapel', 'church'): return 'church'
    if get('place') in PLACES: return 'place'
    return None


def inside(lon, lat, boxes):
    return any(w <= lon <= e and s <= lat <= n for w, s, e, n in boxes)


def r6(value):
    return round(value, 6)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--pbf', required=True)
    parser.add_argument('--out', required=True)
    parser.add_argument('--bbox', action='append', required=True, help='west,south,east,north (repeatable)')
    args = parser.parse_args()
    boxes = [tuple(float(x) for x in b.split(',')) for b in args.bbox]
    pad = 0.02  # roads and features are read slightly outside the boxes so edge routes keep their context
    wide = [(w - pad, s - pad, e + pad, n + pad) for w, s, e, n in boxes]

    sha = hashlib.sha256()
    with open(args.pbf, 'rb') as handle:
        for chunk in iter(lambda: handle.read(1 << 20), b''):
            sha.update(chunk)
    with osmium.io.Reader(args.pbf, osmium.osm.osm_entity_bits.NOTHING) as reader:
        header = reader.header()
        osm_base = header.get('osmosis_replication_timestamp')

    # Pass 1: relations only (fast).
    relations, boundary_way_ids = [], set()
    municipalities = {}  # relation id -> {name, ways}; outer ways of admin_level=8 boundaries (občine)
    wanted_ways = set()
    for rel in osmium.FileProcessor(args.pbf, osmium.osm.RELATION):
        tags = rel.tags
        if tags.get('type') == 'route' and tags.get('route') in ('hiking', 'foot'):
            members = [[m.type, m.ref, m.role] for m in rel.members]
            relations.append({'id': rel.id, 'version': rel.version, 'timestamp': rel.timestamp.isoformat().replace('+00:00', 'Z'),
                              'tags': {k: v for k, v in tags}, 'members': members})
            wanted_ways.update(ref for kind, ref, _ in members if kind == 'w')
        elif tags.get('boundary') == 'administrative' and tags.get('admin_level') == '2' and tags.get('ISO3166-1') == 'SI':
            boundary_way_ids.update(m.ref for m in rel.members if m.type == 'w' and m.role in ('outer', ''))
        elif tags.get('boundary') == 'administrative' and tags.get('admin_level') == '8' and tags.get('name'):
            outer = [m.ref for m in rel.members if m.type == 'w' and m.role in ('outer', '')]
            municipalities[rel.id] = {'name': tags.get('name'), 'ref': tags.get('ref:SI:obcina') or tags.get('ref'), 'ways': outer}
    muni_way_ids = {w for m in municipalities.values() for w in m['ways']}
    print(f'pass 1: {len(relations)} hiking relations, {len(wanted_ways)} member ways, {len(boundary_way_ids)} boundary ways, {len(municipalities)} municipality boundaries', file=sys.stderr)

    # Pass 2: nodes and ways with locations.
    ways, roads, features, areas, boundary, muni_ways = {}, [], [], [], {}, {}
    fp = osmium.FileProcessor(args.pbf, osmium.osm.NODE | osmium.osm.WAY).with_locations()
    for obj in fp:
        if obj.is_node():
            if not len(obj.tags): continue
            kind = kind_of(obj.tags)
            if kind is None: continue
            lon, lat = obj.location.lon, obj.location.lat
            if not inside(lon, lat, wide): continue
            name = obj.tags.get('name')
            if kind in ('peak', 'saddle', 'pass', 'hut', 'shelter', 'viewpoint', 'waterfall', 'cave', 'castle', 'church', 'place') and not name:
                continue
            ele = obj.tags.get('ele')
            features.append([f'node/{obj.id}', kind, name, r6(lat), r6(lon), ele])
            continue
        tags = obj.tags
        try:
            coords = [[r6(n.lon), r6(n.lat)] for n in obj.nodes if n.location.valid()]
        except osmium.InvalidLocationError:
            continue
        if len(coords) < 2: continue
        if obj.id in boundary_way_ids:
            boundary[obj.id] = coords
        if obj.id in muni_way_ids:
            muni_ways[obj.id] = coords
        if obj.id in wanted_ways:
            ways[obj.id] = {'tags': {k: tags.get(k) for k in WAY_TAGS if tags.get(k) is not None}, 'coords': coords}
        if not any(inside(lon, lat, wide) for lon, lat in (coords[0], coords[len(coords) // 2], coords[-1])): continue
        highway = tags.get('highway')
        if highway in ROAD_CLASSES:
            roads.append({'c': highway, 'p': coords})
        kind = kind_of(tags)
        if kind in ('parking', 'church') and (tags.get('name') or kind == 'parking'):
            lon, lat = coords[0]
            features.append([f'way/{obj.id}', kind, tags.get('name'), lat, lon, None])
        elif tags.get('natural') == 'water' and tags.get('name') and tags.get('water', 'lake') in ('lake', 'reservoir', 'pond'):
            step = max(1, len(coords) // 80)
            areas.append({'id': f'way/{obj.id}', 'kind': 'lake', 'name': tags.get('name'), 'p': coords[::step]})

    kept = [r for r in relations if any(
        m[0] == 'w' and m[1] in ways and any(inside(lon, lat, boxes) for lon, lat in ways[m[1]]['coords'][::max(1, len(ways[m[1]]['coords']) // 6)])
        for m in r['members'])]
    needed = {m[1] for r in kept for m in r['members'] if m[0] == 'w'}
    out = {
        'format': 1,
        'source': {'file': args.pbf.split('/')[-1], 'sha256': sha.hexdigest(), 'osmBase': osm_base,
                   'licence': 'ODbL 1.0', 'attribution': '© OpenStreetMap contributors'},
        'bboxes': [list(b) for b in boxes],
        'relations': sorted(kept, key=lambda r: r['id']),
        'ways': {str(i): ways[i] for i in sorted(needed) if i in ways},
        'features': sorted(features, key=lambda f: f[0]),
        'areas': sorted(areas, key=lambda a: a['id']),
        'roads': roads,
        'boundary': [boundary[i] for i in sorted(boundary)],
        'municipalities': [{'id': i, 'name': m['name'], 'ref': m['ref'], 'rings': [muni_ways[w] for w in m['ways'] if w in muni_ways]}
                           for i, m in sorted(municipalities.items()) if any(w in muni_ways and any(inside(lon, lat, wide) for lon, lat in muni_ways[w][::5]) for w in m['ways'])],
    }
    with gzip.open(args.out, 'wt', encoding='utf-8', compresslevel=6) as handle:
        json.dump(out, handle, ensure_ascii=False, separators=(',', ':'))
    print(f"wrote {args.out}: {len(out['relations'])} relations, {len(out['ways'])} ways, {len(features)} features, {len(areas)} areas, {len(roads)} roads, osmBase {osm_base}", file=sys.stderr)


if __name__ == '__main__':
    main()
