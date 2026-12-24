#!/usr/bin/env python3
"""UI3 — OpenStreetMap extraction for the printed map (build-time only, see catalogue/print-map/README.md).

Reads the pinned Geofabrik extract with pyosmium and writes the roads, paths, water, forest, buildings, signposts and
settlements inside the requested boxes as Overpass-style elements, so scripts/build-print-map.ts can use the same
conversion code as the API.

  print_map_extract.py --pbf <file.osm.pbf> --boxes <boxes.json> --out <elements.json.gz>
"""
import argparse
import gzip
import json
import sys

import osmium

KEEP = ('highway', 'area', 'footway', 'service', 'indoor', 'tunnel', 'waterway', 'natural', 'aerialway', 'railway', 'building', 'landuse',
        'information', 'amenity', 'access', 'drinking_water', 'place', 'name', 'type', 'route')
GRID = 100  # boxes are looked up in cells of 0.01 degrees


def line_or_area(tags):
    return ('highway' in tags or 'aerialway' in tags or 'railway' in tags or 'building' in tags
            or tags.get('waterway') in ('river', 'stream', 'canal', 'riverbank')
            or tags.get('natural') in ('cliff', 'wood', 'scree', 'bare_rock', 'water')
            or tags.get('landuse') in ('forest', 'reservoir') or tags.get('amenity') == 'parking')


def point(tags):
    return (tags.get('information') == 'guidepost' or tags.get('amenity') in ('parking', 'drinking_water')
            or tags.get('natural') == 'spring' or 'place' in tags)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--pbf', required=True)
    parser.add_argument('--boxes', required=True)
    parser.add_argument('--out', required=True)
    args = parser.parse_args()
    boxes = json.load(open(args.boxes, encoding='utf-8'))
    cells = set()
    for west, south, east, north in boxes:
        for x in range(int(west * GRID), int(east * GRID) + 1):
            for y in range(int(south * GRID), int(north * GRID) + 1):
                cells.add((x, y))
    near = lambda lon, lat: (int(lon * GRID), int(lat * GRID)) in cells

    with osmium.io.Reader(args.pbf, osmium.osm.osm_entity_bits.NOTHING) as reader:
        osm_base = reader.header().get('osmosis_replication_timestamp')
    keep = lambda tags: {k: tags.get(k) for k in KEEP if tags.get(k) is not None}

    relations, member_ways = [], set()
    for rel in osmium.FileProcessor(args.pbf, osmium.osm.RELATION):
        tags = rel.tags
        hiking = tags.get('type') == 'route' and tags.get('route') in ('hiking', 'foot')
        area = tags.get('type') == 'multipolygon' and line_or_area(tags)
        if not hiking and not area: continue
        members = [(m.ref, m.role) for m in rel.members if m.type == 'w']
        relations.append((rel.id, keep(tags), members, area))
        if area: member_ways.update(ref for ref, _ in members)

    elements, geometry, inside = [], {}, set()
    for obj in osmium.FileProcessor(args.pbf, osmium.osm.NODE | osmium.osm.WAY).with_locations():
        if obj.is_node():
            if len(obj.tags) and point(obj.tags) and near(obj.location.lon, obj.location.lat):
                elements.append({'type': 'node', 'id': obj.id, 'lat': round(obj.location.lat, 7), 'lon': round(obj.location.lon, 7), 'tags': keep(obj.tags)})
            continue
        wanted, member = line_or_area(obj.tags), obj.id in member_ways
        if not wanted and not member: continue
        # Slightly longer than a cell between two nodes is rare; ways are also tested at every node.
        coords = [{'lat': round(n.lat, 7), 'lon': round(n.lon, 7)} for n in obj.nodes if n.location.valid()]
        if len(coords) < 2: continue
        hit = any(near(p['lon'], p['lat']) for p in coords)
        if member:
            geometry[obj.id] = coords
            if hit: inside.add(obj.id)
        if wanted and hit:
            elements.append({'type': 'way', 'id': obj.id, 'tags': keep(obj.tags), 'geometry': coords})
    ways = {e['id'] for e in elements if e['type'] == 'way'}
    for rel_id, tags, members, area in relations:
        if area:
            if not any(ref in inside for ref, _ in members): continue
            out = [{'type': 'way', 'ref': ref, 'role': role, 'geometry': geometry[ref]} for ref, role in members if ref in geometry]
        else:
            out = [{'type': 'way', 'ref': ref, 'role': role} for ref, role in members if ref in ways]
        if out: elements.append({'type': 'relation', 'id': rel_id, 'tags': tags, 'members': out})
    with gzip.open(args.out, 'wt', encoding='utf-8', compresslevel=1) as handle:
        json.dump({'osmBase': osm_base, 'elements': elements}, handle, ensure_ascii=False, separators=(',', ':'))
    print(f'{len(elements)} elements, osmBase {osm_base}', file=sys.stderr)


if __name__ == '__main__':
    main()
