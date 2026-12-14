import type { PackManifest } from './manifest';

// F8-1: pack age and staleness (spec AC16, R7). A pack is never presented as current: its age and data version are always shown.
export type Freshness = 'fresh' | 'aging' | 'stale';
export type PackFreshness = {state: Freshness; ageDays: number; /** The layer closest to (or past) its stale threshold. */ mostAgedLayerKey: string};
const DAY = 86_400_000;
export function packFreshness(manifest: Pick<PackManifest, 'createdAt' | 'layers'>, now: Date): PackFreshness {
  if (!Number.isFinite(now.getTime()) || !Number.isFinite(Date.parse(manifest.createdAt))) throw new RangeError('packFreshness: invalid date');   // never fail open
  const ageDays = Math.max(0, Math.floor((now.getTime() - Date.parse(manifest.createdAt)) / DAY));
  let state: Freshness = 'fresh', worst = manifest.layers[0]!.layerKey, worstRatio = -1;
  for (const l of manifest.layers) {
    const {aging, stale} = l.source.maxAgeDays, here: Freshness = ageDays >= stale ? 'stale' : ageDays >= aging ? 'aging' : 'fresh';
    const ratio = ageDays / stale;
    if (ratio > worstRatio) { worstRatio = ratio; worst = l.layerKey; }
    if (here === 'stale' || (here === 'aging' && state === 'fresh')) state = here;
  }
  return {state, ageDays, mostAgedLayerKey: worst};
}
/** True when the plan's line changed after the pack was built. */
export const packMatchesRoute = (manifest: Pick<PackManifest, 'routeHash'>, currentRouteHash: string) => manifest.routeHash === currentRouteHash;
