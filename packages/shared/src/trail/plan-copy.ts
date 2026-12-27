import { homeRoutes, ROUTE_PROFILE_TAGS } from '../catalogue';
import type { LngLat } from '../geo';
import { encodePolyline, overviewPoints } from '../route-catalogue/geometry';
import { CatalogueTrailCopySchema, type CatalogueTrailCopy } from '../trail-plan';
import type { RouteSummary } from '../route-catalogue/schema';
import { VERIFIED_TRAILS } from './registry';

// UI5 §3.3: a photo route with a verified trail is planned on that trail, with the same plan copy and time model as a catalogue route.
// Only what the trail's own sources say is filled in; anything else is null.

/** What the published itinerary names as its goal and start (docs/product/F6_VERIFIED_GPX.md). */
const ENDS: Readonly<Record<string, {destination: RouteSummary['destination']['kind']; startAccess: RouteSummary['startAccess']}>> = {
  'lovrenska-jezera': {destination: 'lake', startAccess: 'place'},
  storzic: {destination: 'peak', startAccess: 'hut'},
};
/** "Dom pod Storžičem → Storžič, čez Škarjev rob · enosmerno" → its two ends. */
export function itineraryEnds(itinerary: string): {from: string | null; to: string | null} {
  const [from, to] = itinerary.split(' · ')[0]!.split(' → ').map(part => part.split(',')[0]!.trim());
  return {from: from || null, to: to || null};
}

/** The plan copy of a verified trail, or null when the route has none. Bundled, so it works without a connection. */
export function verifiedTrailCopy(routeId: string, copiedAt = new Date().toISOString()): CatalogueTrailCopy | null {
  const trail = VERIFIED_TRAILS[routeId], route = homeRoutes.find(item => item.id === routeId), ends = ENDS[routeId];
  if (!trail || !route || !ends) return null;
  const line = trail.geometry.coordinates, point = (at: (typeof line)[number]) => ({latitude: at[1], longitude: at[0]});
  const tags = ROUTE_PROFILE_TAGS[routeId], {from, to} = itineraryEnds(route.itinerary);
  const {relation, licence, attribution, osmBase, verifiedAt} = trail.provenance, {elevation} = trail;
  return CatalogueTrailCopySchema.parse({
    id: routeId, version: trail.version, kind: 'osm', status: 'reviewed', name: route.name, from, to, operator: relation.operator, ref: null, network: null,
    start: point(line[0]!), end: point(line.at(-1)!), loop: false, area: tags?.areas[0] ?? null, homeRegion: tags?.homeRegion ?? null, ...trail.stats,
    difficulty: {level: route.difficulty.level, basis: null, sacScale: null}, estimate: null,
    destination: {kind: ends.destination, name: to}, startAccess: ends.startAccess,
    overview: encodePolyline(overviewPoints(line.map(([lon, lat]): LngLat => [lon, lat]), 48)), keyPointNames: trail.keyPoints.map(item => item.label), holds: [],
    checkedAt: verifiedAt, batch: 'verified-trails', contentHash: trail.contentHash, geometry: trail.geometry, profile: trail.profile, keyPoints: trail.keyPoints,
    provenance: {osm: {relationId: relation.id, version: relation.version, timestamp: relation.timestamp, url: relation.url, wayCount: relation.wayCount, assembly: 'member-order'},
      osmBase, licence, attribution, municipality: null, osmTags: {},
      elevation: elevation.status === 'verified' ? {dataset: elevation.dataset, provider: elevation.provider, resolutionMeters: elevation.resolutionMeters,
        licence: elevation.licence, attribution: elevation.attribution} : null},
    // Every vertex is kept; only the coordinates are rounded (6 decimals ≈ 0.1 m).
    simplification: {horizontalMeters: 0.1, verticalMeters: 0.1, sourceVertices: line.length},
    catalogueVersion: `${verifiedAt}.${trail.version}`, copiedAt,
  });
}
