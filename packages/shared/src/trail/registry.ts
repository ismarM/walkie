import { lovrenskaJezera } from './data/lovrenska-jezera';
import { storzic } from './data/storzic';
import type { VerifiedTrail } from './schema';

// F6: catalogue route id → verified trail. Kept beside HomeRoute (like ROUTE_PROFILE_TAGS) so the
// published record and its gRPC wire form stay unchanged. Ojstrica and Piramida stay unverified
// until their exact trails are confirmed (F6 D15, D16).
export const VERIFIED_TRAILS: Readonly<Record<string, VerifiedTrail>> = {
  [lovrenskaJezera.routeId]: lovrenskaJezera,
  [storzic.routeId]: storzic,
};
export function verifiedTrail(routeId: string | null | undefined): VerifiedTrail | null {
  return routeId ? VERIFIED_TRAILS[routeId] ?? null : null;
}
