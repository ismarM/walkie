// F6C C5: marker clustering for the catalogue map. Pure and deterministic: a grid sized as a fraction of the visible region, so
// clusters split as the user zooms and merge as they zoom out. No dependency, no I/O. The map shows each route at its start.
export type MapRegion = {latitude: number; longitude: number; latitudeDelta: number; longitudeDelta: number};
export type MapPoint = {id: string; latitude: number; longitude: number};
export type MapCluster = {id: string; latitude: number; longitude: number; count: number; ids: string[]};

/** All of Slovenia with a little air: the map's first frame before any route is known. */
export const SLOVENIA_REGION: MapRegion = {latitude: 46.12, longitude: 14.82, latitudeDelta: 1.75, longitudeDelta: 2.6};
/** Below this zoom (degrees of latitude in view) every route is its own marker. */
export const NO_CLUSTER_DELTA = 0.045;
export const CLUSTER_CELL_FRACTION = 0.14;

export function clusterPoints(points: readonly MapPoint[], region: MapRegion, options: {cellFraction?: number; noClusterDelta?: number; margin?: number} = {}): MapCluster[] {
  const cellFraction = options.cellFraction ?? CLUSTER_CELL_FRACTION, margin = options.margin ?? 0.25;
  const south = region.latitude - region.latitudeDelta / 2 * (1 + margin), north = region.latitude + region.latitudeDelta / 2 * (1 + margin);
  const west = region.longitude - region.longitudeDelta / 2 * (1 + margin), east = region.longitude + region.longitudeDelta / 2 * (1 + margin);
  const visible = points.filter(p => p.latitude >= south && p.latitude <= north && p.longitude >= west && p.longitude <= east);
  const single = (p: MapPoint): MapCluster => ({id: p.id, latitude: p.latitude, longitude: p.longitude, count: 1, ids: [p.id]});
  if (region.latitudeDelta <= (options.noClusterDelta ?? NO_CLUSTER_DELTA)) return visible.map(single).sort((a, b) => (a.id < b.id ? -1 : 1));
  const cellLat = Math.max(region.latitudeDelta * cellFraction, 1e-6), cellLon = Math.max(region.longitudeDelta * cellFraction, 1e-6);
  const cells = new Map<string, MapPoint[]>();
  for (const p of visible) {
    const key = `${Math.floor(p.latitude / cellLat)}:${Math.floor(p.longitude / cellLon)}`;
    const cell = cells.get(key); if (cell) cell.push(p); else cells.set(key, [p]);
  }
  const out: MapCluster[] = [];
  for (const [key, members] of cells) {
    if (members.length === 1) { out.push(single(members[0]!)); continue; }
    members.sort((a, b) => (a.id < b.id ? -1 : 1));   // fixed order, so the average is bit-for-bit reproducible
    out.push({id: `cluster:${key}`, latitude: members.reduce((s, m) => s + m.latitude, 0) / members.length,
      longitude: members.reduce((s, m) => s + m.longitude, 0) / members.length, count: members.length, ids: members.map(m => m.id)});
  }
  return out.sort((a, b) => (a.id < b.id ? -1 : 1));
}

/** The region that shows all points with `pad` air around them (at least `minDelta` degrees, so coincident points still zoom in). */
export function regionForPoints(points: readonly {latitude: number; longitude: number}[], pad = 1.35, minDelta = 0.02): MapRegion | null {
  if (!points.length) return null;
  const lats = points.map(p => p.latitude), lons = points.map(p => p.longitude);
  const south = Math.min(...lats), north = Math.max(...lats), west = Math.min(...lons), east = Math.max(...lons);
  return {latitude: (south + north) / 2, longitude: (west + east) / 2, latitudeDelta: Math.max((north - south) * pad, minDelta), longitudeDelta: Math.max((east - west) * pad, minDelta)};
}
