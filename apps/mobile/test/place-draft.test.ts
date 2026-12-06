import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SavedPlanSchema, labelFromPlace, type HikePlanResponse, type PointLabel } from '@walkie/shared';
import { addPoint, currentResult, draftFingerprint, draftFromSaved, draftRequest, emptyDraft, isStale, placePoint, replacePoint,
  revertToCalculated, toSavedPlan, MAX_ROUTE_POINTS, type RouteDraft } from '../src/route-draft';

// F5S: place search commands on the pure draft (spec docs/product/LOCATION_SEARCH.md, AC-D1..D8).
const A = {latitude: 46.30, longitude: 14.00}, B = {latitude: 46.31, longitude: 14.02}, C = {latitude: 46.33, longitude: 14.05}, D = {latitude: 46.36, longitude: 14.1};
const plan: HikePlanResponse = {route: {distanceMeters: 4000, durationSeconds: 3200, elevationGainMeters: 300,
  geometry: {type: 'LineString', coordinates: [[14.00, 46.30], [14.02, 46.31], [14.05, 46.33]]},
  legs: [{distanceMeters: 1500, durationSeconds: 1200, startIndex: 0, endIndex: 1}, {distanceMeters: 2500, durationSeconds: 2000, startIndex: 1, endIndex: 2}]},
  weather: {status: 'unavailable', samples: []}, pointsOfInterest: {status: 'unavailable', items: []}, warnings: [],
  waypointTimeZones: ['Europe/Ljubljana', 'Europe/Ljubljana', 'Europe/Ljubljana']};
const peak: PointLabel = labelFromPlace({name: 'Triglav', kind: 'peak', source: 'gazetteer'});
const hut: PointLabel = {name: 'Aljažev dom', kind: 'hut', source: 'gazetteer'};
let counter = 0; const id = () => `p${counter++}`;
function build(): RouteDraft {
  return [[A, undefined], [C, undefined], [B, undefined]].reduce((draft, [point, label]) => addPoint(draft, point as typeof A, id(), label as PointLabel | undefined), emptyDraft('2026-11-24'));
}
const calculate = (draft: RouteDraft): RouteDraft => ({...draft,
  calculated: {fingerprint: draftFingerprint(draft.points, draft.date), points: draft.points, request: draftRequest(draft)!, plan}});

test('AC-D1/D2 a label never changes route identity: same coordinates, different name, still current', () => {
  const draft = calculate(build());
  const named = {...draft, points: draft.points.map((entry, index) => index === 1 ? {...entry, label: hut} : entry)};
  assert.equal(draftFingerprint(named.points), draftFingerprint(draft.points));
  assert.equal(isStale(named), false);
  assert.equal(currentResult(named), named.calculated);
});
test('AC-D1/D6 auto/via/end/start roles; a new place keeps the calculation as stale and never touches it', () => {
  const draft = calculate(build());
  const via = placePoint(draft, 'via', D, 'new', peak);
  assert.deepEqual(via.points.map(entry => entry.point), [A, B, D, C]);
  assert.equal(via.calculated, draft.calculated, 'calculation object untouched');
  assert.equal(isStale(via), true);
  assert.equal(via.points[2]!.label?.name, 'Triglav');
  assert.equal(placePoint(draft, 'auto', D, 'x', peak).points[2]!.point, D);
  const start = placePoint(draft, 'start', D, 's', hut);
  assert.deepEqual(start.points.map(entry => entry.point), [D, B, C]);
  assert.equal(start.points[0]!.label, hut);
  const end = placePoint(draft, 'end', D, 'e', hut);
  assert.deepEqual(end.points.map(entry => entry.point), [A, B, D]);
  // A short draft: finish appends, start on an empty draft becomes the first point.
  assert.deepEqual(placePoint(emptyDraft('2026-11-24'), 'start', A, 'a').points.map(entry => entry.point), [A]);
  assert.deepEqual(placePoint(placePoint(emptyDraft('2026-11-24'), 'start', A, 'a'), 'end', C, 'c').points.map(entry => entry.point), [A, C]);
});
test('AC-D6 the 10-point limit applies to search like the map; replacing is still allowed at the limit', () => {
  let draft = emptyDraft('2026-11-24');
  for (let index = 0; index < MAX_ROUTE_POINTS; index++) draft = addPoint(draft, {latitude: 46 + index / 100, longitude: 14}, id());
  assert.equal(draft.points.length, 10);
  assert.equal(placePoint(draft, 'auto', D, 'x', peak), draft);
  assert.equal(placePoint(draft, 'via', D, 'x', peak), draft);
  assert.equal(replacePoint(draft, 3, D, 'r', peak).points.length, 10);
  assert.equal(placePoint(draft, 'end', D, 'x', peak).points.at(-1)!.point, D, 'end replaces the finish at the limit');
});
test('AC-D3 replacePoint keeps order, ids and other labels; only the replaced point loses its stop; revert restores the labelled calculation', () => {
  const base = build();
  const labelled = {...base, points: base.points.map((entry, index) => index === 0 ? {...entry, label: hut} : entry)};
  const viaId = labelled.points[1]!.id;
  const withStops = {...labelled, stops: [{pointId: viaId, breakMinutes: 15, source: 'user' as const}, {pointId: labelled.points[2]!.id, breakMinutes: 0, source: 'user' as const}]};
  const done = calculate(withStops);
  const replaced = replacePoint(done, 1, D, 'new', peak);
  assert.deepEqual(replaced.points.map(entry => entry.point), [A, D, C]);
  assert.equal(replaced.points[0]!.label, hut);
  assert.equal(replaced.points[2]!.id, done.points[2]!.id);
  assert.deepEqual(replaced.stops.map(stop => stop.pointId), [done.points[2]!.id], 'the replaced point stop is gone, others stay');
  assert.equal(replaced.calculated, done.calculated);
  assert.equal(isStale(replaced), true);
  const reverted = revertToCalculated(replaced);
  assert.deepEqual(reverted.points, done.points);
  assert.equal(reverted.points[0]!.label, hut);
  assert.equal(replacePoint(done, 9, D, 'n'), done);
});
test('AC-D8 waypointLabels round-trip through the saved plan; unlabelled and old plans still work', () => {
  const draft = calculate({...build(), points: build().points.map((entry, index) => index === 0 ? {...entry, label: hut} : entry)});
  const saved = toSavedPlan(draft, 'Moja pot', 'copy', new Date('2026-11-24T10:00:00Z'), () => 'plan-1')!;
  assert.ok(saved, 'plan builds');
  assert.deepEqual(saved.waypointLabels, [hut, null, null]);
  const reopened = draftFromSaved(SavedPlanSchema.parse(JSON.parse(JSON.stringify(saved))), index => `r${index}`);
  assert.deepEqual(reopened.points.map(entry => entry.label ?? null), [hut, null, null]);
  assert.equal(isStale(reopened), false);
  const plain = toSavedPlan(calculate(build()), 'Brez imen', 'copy', new Date('2026-11-24T10:00:00Z'), () => 'plan-2')!;
  assert.equal('waypointLabels' in plain, false, 'no labels, no field');
  assert.equal(SavedPlanSchema.safeParse(plain).success, true);
  assert.equal(SavedPlanSchema.safeParse({...saved, waypointLabels: [hut]}).success, false, 'one entry per waypoint');
  assert.equal(SavedPlanSchema.safeParse({...saved, waypointLabels: [{name: '', kind: 'peak', source: 'gazetteer'}, null, null]}).success, false);
  assert.deepEqual(draftFromSaved(plain, index => `q${index}`).points.map(entry => entry.label), [undefined, undefined, undefined]);
});
