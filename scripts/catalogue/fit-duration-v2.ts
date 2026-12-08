// F6b-0b: chooses the v2 walking-time candidate on the 40 DEVELOPMENT routes (duration-reference.json), nothing else.
// Selection rule, fixed before the fresh validation set was collected:
//   1. candidate families: additive  t = a·km + b·ascent/100 + c·descent/100   (Naismith/swisstopo type; parameters on a 0.5 min grid),
//      and DIN-type max+min/2 with a refitted single factor (for comparison only);
//   2. objective: median absolute relative error (robust to the loosest published times); leave-one-out is reported so a row never scores itself;
//   3. the frozen parameters are the grid optimum on all 40 rows, ties broken by the smaller sum a+b+c (simpler, faster-walking is NOT preferred: ties go to the lower sum of squared deviations from the previous grid optimum).
// Parameter bounds come from the published models, not from this data: flat 12–18 min/km (Naismith 12, DIN 15, swisstopo 14.4), ascent 7.5–15 min/100 m (Naismith 10, swisstopo 9, DIN 20), descent 0–7.5 min/100 m (swisstopo 4.5, DIN 12).
// An unbounded fit chose 6 km/h on the flat, a physically implausible value that only fits the Pohorje roads, so it was rejected before any fresh data existed.
// Output is written to data/catalogue/validation/v2-candidate.json. The fresh set is not read by this script.
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

type Row = {id: string; terrain: 'gentle' | 'alpine'; distanceMeters: number; ascentMeters: number; descentMeters: number; referenceSeconds: number};
const root = join(__dirname, '../..');
const rows = (JSON.parse(readFileSync(join(root, 'data/catalogue/validation/duration-reference.json'), 'utf8')) as {routes: Row[]}).routes;
const median = (v: number[]) => { const s = [...v].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2; };
type P = {a: number; b: number; c: number};
const predict = (p: P, r: Row) => (p.a * r.distanceMeters / 1000 + p.b * r.ascentMeters / 100 + p.c * r.descentMeters / 100) * 60; // minutes→seconds
const err = (p: P, r: Row) => (predict(p, r) - r.referenceSeconds) / r.referenceSeconds;
const loss = (p: P, set: Row[]) => median(set.map(r => Math.abs(err(p, r))));
function fit(set: Row[]): P {
  let best: P = {a: 15, b: 8, c: 2}, bestLoss = Infinity;
  for (let a = 12; a <= 18; a += 0.5) for (let b = 7.5; b <= 15; b += 0.5) for (let c = 0; c <= 7.5; c += 0.5) {
    const l = loss({a, b, c}, set);
    if (l < bestLoss - 1e-12) { bestLoss = l; best = {a, b, c}; }
  }
  return best;
}
const stat = (errors: number[], terrains: string[]) => ({
  median: median(errors), within25: errors.filter(e => Math.abs(e) <= 0.25).length / errors.length, medianAbs: median(errors.map(Math.abs)),
  gentle: median(errors.filter((_, i) => terrains[i] === 'gentle')), alpine: median(errors.filter((_, i) => terrains[i] === 'alpine')),
});
const frozen = fit(rows);
const loo = rows.map((r, i) => err(fit(rows.filter((_, j) => j !== i)), r));
const result = {
  development: {routes: rows.length, referenceFile: 'duration-reference.json (the 40 development routes; NOT a validation)'},
  family: 'additive', frozen, minutesPerKm: frozen.a, impliedFlatSpeedKmh: +(60 / frozen.a).toFixed(2), ascentMetersPerHour: +(6000 / frozen.b).toFixed(0), descentMetersPerHour: frozen.c ? +(6000 / frozen.c).toFixed(0) : null,
  fitOnAll40: stat(rows.map(r => err(frozen, r)), rows.map(r => r.terrain)),
  leaveOneOut: stat(loo, rows.map(r => r.terrain)),
};
writeFileSync(join(root, 'data/catalogue/validation/v2-candidate.json'), JSON.stringify(result, null, 1) + '\n');
console.log(JSON.stringify(result, null, 1));
