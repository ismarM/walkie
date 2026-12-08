// F6b-0: assembles data/catalogue/validation/duration-reference.json from the raw published times collected in
// data/catalogue/validation/research/*.json, under rules that are FIXED BEFORE ANY MODEL ERROR IS COMPUTED (docs/testing/F6B_DURATION_VALIDATION.md §2).
// The script never looks at the model. Run: npx tsx scripts/catalogue/build-duration-reference.ts [--fresh]
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { ReferenceRoute } from '../../packages/shared/src/route-catalogue/duration-validation';

const root = join(__dirname, '../..');
// Default: the 40-route development set. `--fresh` builds the separate validation set for the v2 candidate from research-v2/fresh-*.json (never mixed with the development routes).
const fresh = process.argv.includes('--fresh');
const research = join(root, fresh ? 'data/catalogue/validation/research-v2' : 'data/catalogue/validation/research');
const outFile = join(root, fresh ? 'data/catalogue/validation/duration-reference-fresh.json' : 'data/catalogue/validation/duration-reference.json');
const release = JSON.parse(readFileSync(join(root, 'catalogue/v1/manifest.json'), 'utf8')).catalogueVersion as string;
type Raw = {startsAt?: 'A' | 'B' | 'loop' | 'unknown'; id: string; name: string; timeMinutes: number; timeMinutesMax: number | null; includesStops: boolean | 'unknown'; direction: string;
  statedLengthKm: number | null; statedAscentM: number | null; source: {name: string; url: string}; retrieved: string; note: string};
type Summary = {id: string; name: string; distanceMeters: number; ascentMeters: number | null; descentMeters: number | null; loop: boolean};
const index = JSON.parse(readFileSync(join(root, `catalogue/v1/${release}/index.json`), 'utf8')) as {routes: Summary[]};
const byId = new Map(index.routes.map(route => [route.id, route]));
// F6b-0c: routes outside the catalogue come from the validation-only pool (scripts/catalogue/validation-pool.ts): same geometry/DEM/ascent rule, never published.
// A pool row says which end its published time starts at (`startsAt` A = the pool's first point); B reverses the line, which swaps ascent and descent.
type PoolEntry = {id: string; name: string; distanceMeters: number; ascentMeters: number; descentMeters: number; loop: boolean};
const poolFile = join(root, 'data/catalogue/validation/pool-ext/pool.json');
const pool = fresh && existsSync(poolFile) ? new Map((JSON.parse(readFileSync(poolFile, 'utf8')) as {routes: PoolEntry[]}).routes.map(entry => [entry.id, entry])) : new Map<string, PoolEntry>();
const summaryOf = (raw: Raw): Summary | undefined => {
  const entry = pool.get(raw.id);
  if (!entry) return byId.get(raw.id);
  if (raw.startsAt === 'B') return {id: entry.id, name: entry.name, distanceMeters: entry.distanceMeters, ascentMeters: entry.descentMeters, descentMeters: entry.ascentMeters, loop: entry.loop};
  if (raw.startsAt === 'A' || raw.startsAt === 'loop') return entry;
  return undefined;   // the direction of the published time is unknown: never guessed
};

// --- fixed rules ---------------------------------------------------------------------------------------------------------------
export const RULES = {
  lengthTolerance: 0.20,   // a stated length must agree with the catalogue line within 20 %
  ascentTolerance: 0.25,   // a stated ascent must agree within 25 %
  alpineFromAscentPerKm: 100, // terrain class by the catalogue's own ascent per km: >= 100 m/km alpine, else gentle (DIN's vertical term dominates from 75 m/km)
  directions: ['start-to-end', 'loop'],
};
const family = (url: string) => /hribi\.net|hike\.uno|hiking-trail\.net/.test(url) ? 'hribi.net (and mirrors)' : new URL(url).hostname.replace(/^www\./, '');

const raws: Raw[] = readdirSync(research).filter(file => file.endsWith('.json') && (!fresh || file.startsWith('fresh-') || file.startsWith('ext-'))).sort().flatMap(file => JSON.parse(readFileSync(join(research, file), 'utf8')) as Raw[]);
const excluded: {id: string; source: string; reason: string}[] = [];
const eligible = new Map<string, {raw: Raw; route: Summary; family: string; minutes: number}[]>();
for (const raw of raws) {
  const route = summaryOf(raw);
  const skip = (reason: string) => excluded.push({id: raw.id, source: raw.source.url, reason});
  if (!route) { skip(pool.has(raw.id) ? 'direction of the published time unknown' : 'unknown route id'); continue; }
  if (route.ascentMeters === null || route.descentMeters === null) { skip('catalogue has no measured elevation'); continue; }
  if (!RULES.directions.includes(raw.direction)) { skip(`direction ${raw.direction}`); continue; }
  if (!(raw.timeMinutes > 0)) { skip('no time'); continue; }
  if (fresh && /\bsum of\b|\bsummed\b|is the sum/i.test(raw.note)) { skip('composite time added up from legs, not a published total'); continue; }
  if (raw.statedLengthKm === null && raw.statedAscentM === null) { skip('identity cannot be checked: the source states neither length nor ascent'); continue; }
  const km = route.distanceMeters / 1000;
  if (raw.statedLengthKm !== null && Math.abs(raw.statedLengthKm - km) / km > RULES.lengthTolerance) { skip(`stated length ${raw.statedLengthKm} km vs ${km.toFixed(1)} km`); continue; }
  if (raw.statedAscentM !== null && Math.abs(raw.statedAscentM - route.ascentMeters) / Math.max(route.ascentMeters, 1) > RULES.ascentTolerance) { skip(`stated ascent ${raw.statedAscentM} m vs ${route.ascentMeters} m`); continue; }
  const minutes = raw.timeMinutesMax && raw.timeMinutesMax > raw.timeMinutes ? (raw.timeMinutes + raw.timeMinutesMax) / 2 : raw.timeMinutes;
  const list = eligible.get(raw.id) ?? []; list.push({raw, route, family: family(raw.source.url), minutes}); eligible.set(raw.id, list);
}
// One reference per route: a source outside hribi.net wins (the 57 fitting itineraries all came from hribi.net), otherwise the hribi.net figure.
const routes: (ReferenceRoute & {routeName: string; crossChecks: {source: string; minutes: number}[]; includesStops: boolean | 'unknown'; note: string})[] = [];
for (const [id, rows] of eligible) {
  rows.sort((a, b) => Number(a.family === 'hribi.net (and mirrors)') - Number(b.family === 'hribi.net (and mirrors)') || Number(b.raw.statedLengthKm !== null) - Number(a.raw.statedLengthKm !== null));
  const first = rows[0]!, route = first.route;
  const perKm = route.ascentMeters! / (route.distanceMeters / 1000);
  routes.push({id, routeName: route.name, terrain: perKm >= RULES.alpineFromAscentPerKm ? 'alpine' : 'gentle', distanceMeters: route.distanceMeters, ascentMeters: route.ascentMeters!,
    descentMeters: route.descentMeters!, referenceSeconds: Math.round(first.minutes * 60), source: {name: first.family, url: first.raw.source.url, licence: 'Facts only (a published duration); no text or data reproduced'},
    independentOfFit: true, includesStops: first.raw.includesStops, note: first.raw.note,
    crossChecks: rows.slice(1).map(row => ({source: row.raw.source.url, minutes: row.minutes}))});
}
routes.sort((a, b) => a.id.localeCompare(b.id));
const out = {format: 1, purpose: (fresh ? 'FRESH validation set for the v2 candidate (routes never used for development). ' : '') + 'Independent published walking times for validating the Walkie walking-time model (F6C DC7 / F6b D12). Assembled by scripts/catalogue/build-duration-reference.ts under rules fixed before any model error was computed.',
  rules: RULES, catalogueVersion: release,
  caveats: ['Published times are the authors\' walking times; none of the sources says whether breaks are included (assumed excluded, as is usual for Slovenian route descriptions).',
    'The list of the 57 itineraries used to fit the 0.75 factor was not retained, so overlap with hribi.net rows cannot be excluded (probability small); the validation reports a sensitivity analysis without hribi.net.',
    'Distance, ascent and descent are the catalogue\'s own measured values, never the source\'s.'],
  routes, excluded};
writeFileSync(outFile, JSON.stringify(out, null, 1) + '\n');
console.log(`${raws.length} raw rows -> ${routes.length} routes (${routes.filter(r => r.terrain === 'gentle').length} gentle, ${routes.filter(r => r.terrain === 'alpine').length} alpine); ${excluded.length} excluded`);
