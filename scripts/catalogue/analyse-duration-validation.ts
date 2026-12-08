// F6b: descriptive analysis of a validation set for one or more models (not a gate; the gate is evaluateDurationModel). Deterministic (seeded bootstrap).
//   npx tsx scripts/catalogue/analyse-duration-validation.ts [--fresh]      -> prints JSON, writes nothing
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DURATION_MODELS, type DurationModelName, type ReferenceRoute } from '../../packages/shared/src/route-catalogue/duration-validation';

const fresh = process.argv.includes('--fresh');
const file = JSON.parse(readFileSync(join(__dirname, `../../data/catalogue/validation/${fresh ? 'duration-reference-fresh' : 'duration-reference'}.json`), 'utf8')) as {routes: (ReferenceRoute & {routeName?: string; includesStops?: unknown})[]};
const median = (v: number[]) => { const s = [...v].sort((a, b) => a - b), m = s.length >> 1; return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2; };
const quant = (v: number[], q: number) => { const s = [...v].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.max(0, Math.floor(q * (s.length - 1))))]!; };
let seed = 20261208;
const rand = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
const pct = (x: number | null) => x === null ? null : Math.round(x * 1000) / 10;
const hribi = (r: ReferenceRoute) => /hribi/.test(r.source.name);
function summary(errors: number[]) {
  if (!errors.length) return {n: 0};
  const boot = Array.from({length: 4000}, () => median(errors.map(() => errors[Math.floor(rand() * errors.length)]!)));
  return {n: errors.length, medianPct: pct(median(errors)), ci95Pct: [pct(quant(boot, 0.025)), pct(quant(boot, 0.975))], within25Pct: pct(errors.filter(e => Math.abs(e) <= 0.25).length / errors.length),
    within15Pct: pct(errors.filter(e => Math.abs(e) <= 0.15).length / errors.length), medianAbsPct: pct(median(errors.map(Math.abs))), p10Pct: pct(quant(errors, 0.1)), p90Pct: pct(quant(errors, 0.9))};
}
const out: Record<string, unknown> = {};
for (const model of Object.keys(DURATION_MODELS) as DurationModelName[]) {
  const predict = DURATION_MODELS[model];
  const rows = file.routes.map(r => ({r, e: (predict(r.distanceMeters, r.ascentMeters, r.descentMeters) - r.referenceSeconds) / r.referenceSeconds}));
  const by = (f: (x: typeof rows[number]) => boolean) => summary(rows.filter(f).map(x => x.e));
  const km = (r: ReferenceRoute) => r.distanceMeters / 1000;
  out[model] = {
    all: by(() => true), gentle: by(x => x.r.terrain === 'gentle'), alpine: by(x => x.r.terrain === 'alpine'),
    hribiFamily: by(x => hribi(x.r)), otherFamilies: by(x => !hribi(x.r)),
    shortUnder3km: by(x => km(x.r) < 3), from3to8km: by(x => km(x.r) >= 3 && km(x.r) < 8), over8km: by(x => km(x.r) >= 8),
    biggestOutliers: rows.sort((a, b) => Math.abs(b.e) - Math.abs(a.e)).slice(0, 8).map(x => ({id: x.r.id, name: x.r.routeName ?? null, terrain: x.r.terrain, km: Math.round(km(x.r) * 10) / 10, ascent: x.r.ascentMeters, referenceMin: x.r.referenceSeconds / 60,
      modelMin: predict(x.r.distanceMeters, x.r.ascentMeters, x.r.descentMeters) / 60, errorPct: pct(x.e), source: x.r.source.name})),
  };
}
console.log(JSON.stringify(out, null, 1));
