import type { LayerSource } from './sources';

// F8-1: attribution and credits (spec AC1, AC14). Every visible layer shows its attribution; the credits list every layer with licence and version.
export function attributionLines(sources: readonly Pick<LayerSource, 'attribution'>[]): string[] {
  return [...new Set(sources.map(s => s.attribution.trim()))];
}
/** One line for the map corner, joined with " · ". */
export const attributionText = (sources: readonly Pick<LayerSource, 'attribution'>[]) => attributionLines(sources).join(' · ');
export type CreditEntry = {name: string; version: string; licenceName: string; licenceUrl: string; attribution: string};
export function creditsOf(sources: readonly Pick<LayerSource, 'name' | 'version' | 'licence' | 'attribution'>[]): CreditEntry[] {
  const seen = new Set<string>(), out: CreditEntry[] = [];
  for (const s of sources) {
    const key = `${s.name}|${s.version}`;
    if (seen.has(key)) continue;
    seen.add(key); out.push({name: s.name, version: s.version, licenceName: s.licence.name, licenceUrl: s.licence.url, attribution: s.attribution});
  }
  return out.sort((a, b) => a.name.localeCompare(b.name));
}
