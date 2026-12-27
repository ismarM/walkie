import { HIKING_AREA_LABELS, HOME_REGION_LABELS, formatHikingDistance, formatSlovenianNumber, type RouteDetail, type RouteSummary } from '@walkie/shared';
import { homeRoutes, type RouteDifficulty } from '../home-routes';

// F6C C3: Slovenian display text for catalogue routes. Pure, so it is unit-tested without React Native.
// Truth rules: figures are measured from the line or absent; difficulty is from OSM tags or "neocenjena";
// the walking time comes from the validated model of "Priprava" (`catalogueWalkingSeconds`), never from the index's provisional `estimate`.

export const UNREVIEWED_LABEL = 'Nepregledano';
export const UNREVIEWED_EXPLANATION = 'Pot je sestavljena samodejno iz označene poti v OpenStreetMap in višin GURS. Je še nihče ni ročno pregledal na zemljevidu. ' +
  'To ne pomeni, da je pot varna, odprta ali trenutno prehodna. Pred odhodom preveri stanje poti.';

export const VERIFIED_LABEL = 'Preverjena trasa';
export const VERIFIED_EXPLANATION = 'Črta markirane poti iz OpenStreetMap se ujema z objavljenim opisom: začetek, cilj, ključne točke in dolžina. ' +
  'To ne pomeni, da je pot varna, odprta ali trenutno prehodna. Pred odhodom preveri stanje poti.';

export const STATUS_LABEL: Record<RouteSummary['status'], string> = {
  reviewed: VERIFIED_LABEL, checked: 'Označena pot · OSM', unreviewed: UNREVIEWED_LABEL,
};

export const HOLD_TEXT: Record<RouteSummary['holds'][number], string> = {
  'road-heavy': 'Velik del poti poteka po cesti.',
  'very-difficult': 'Vsebuje zelo zahteven odsek (T5 ali T6).',
  'review-flag': 'Čaka na pregled: pri preverjanju vzorca smo opazili težavo.',
};
export const HOLD_NOTE = 'Te poti ne predlagamo, dokler je nihče ne pregleda. Najdeš jo z iskanjem.';

export function difficultyOf(route: Pick<RouteSummary, 'id' | 'difficulty'>): RouteDifficulty {
  const published = homeRoutes.find(item => item.id === route.id);
  if (published) return published.difficulty;   // a photo route: its rating comes from the published source, not from OpenStreetMap
  const {level, sacScale} = route.difficulty;
  if (level === 'unknown') return {level: 'unknown'};
  return {level, sourceUrl: `https://www.openstreetmap.org/relation/${route.id.replace('osm-r', '')}`,
    classification: sacScale ? `oznaka sac_scale ${sacScale} v OpenStreetMap` : 'oznaka v OpenStreetMap'};
}

export const DESTINATION_LABEL: Record<RouteSummary['destination']['kind'], string> = {
  peak: 'vrh', hut: 'koča', shelter: 'zavetišče', saddle: 'sedlo', pass: 'prelaz', lake: 'jezero', viewpoint: 'razglednik', waterfall: 'slap',
  cave: 'jama', castle: 'grad', church: 'cerkev', place: 'naselje', loop: 'krožna pot',
};
export const START_LABEL: Record<RouteSummary['startAccess'], string> = {
  trailhead: 'izhodišče', parking: 'parkirišče', 'bus-stop': 'postajališče', hut: 'koča', shelter: 'zavetišče', pass: 'prelaz', place: 'naselje', road: 'cesta',
};

export const areaName = (route: Pick<RouteSummary, 'area'>) => route.area ? HIKING_AREA_LABELS[route.area].name : 'Slovenija';
export const regionName = (route: Pick<RouteSummary, 'homeRegion'>) => route.homeRegion ? HOME_REGION_LABELS[route.homeRegion] : null;

export function routeTitleLine(route: RouteSummary): string {
  if (route.loop) return `Krožna pot · ${areaName(route)}`;
  const parts = [route.to ?? DESTINATION_LABEL[route.destination.kind], areaName(route)];
  return parts.join(' · ');
}

export type Figure = {key: 'distance' | 'ascent'; label: string; value: string};
/** Measured figures only. Missing elevation means no ascent, never a guess. */
export function measuredFigures(route: Pick<RouteSummary, 'distanceMeters' | 'ascentMeters'>): Figure[] {
  return [
    {key: 'distance', label: 'Dolžina', value: formatHikingDistance(route.distanceMeters)},
    ...(route.ascentMeters === null ? [] : [{key: 'ascent' as const, label: 'Vzpon', value: `↑ ${formatSlovenianNumber(route.ascentMeters)} m`}]),
  ];
}
export const ELEVATION_MISSING = 'Višine za to pot nimamo zanesljivih, zato vzpona in profila ne prikazujemo.';

export function checkedDate(ms: number | null): string | null {
  if (ms === null) return null;
  const d = new Date(ms);
  return `${d.getUTCDate()}. ${d.getUTCMonth() + 1}. ${d.getUTCFullYear()}`;
}
/** The calm note under the catalogue when it comes from the device. Null when nothing needs saying. */
export function catalogueNote(input: {status: 'unconfigured' | 'loading' | 'ready' | 'unavailable'; freshness: 'fresh' | 'stale' | null; checkedAt: number | null; routeCount: number}): string | null {
  if (input.status === 'unavailable') return 'Več poti se naloži, ko bo povezava na voljo.';
  if (input.status !== 'ready' || input.routeCount === 0) return null;
  if (input.freshness === 'stale') {
    const date = checkedDate(input.checkedAt);
    return date ? `Prikazujem shranjene poti · posodobljeno ${date}` : 'Prikazujem shranjene poti';
  }
  return null;
}

export function sourceLinks(detail: RouteDetail) {
  return [
    {label: `Relacija v OpenStreetMap (v${detail.provenance.osm.version})`, url: detail.provenance.osm.url},
    {label: `Licenca podatkov · ${detail.provenance.licence.name}`, url: detail.provenance.licence.url},
    ...(detail.provenance.elevation ? [{label: `Licenca višin · ${detail.provenance.elevation.licence.name}`, url: detail.provenance.elevation.licence.url}] : []),
  ];
}
