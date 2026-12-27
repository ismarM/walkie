import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SavedPlanSchema, type HikePlanResponse } from '@walkie/shared';
import { PlanCancelledError, PlanClientError, requestPlan } from '../src/api';
import { addPoint, currentResult, draftFingerprint, draftFromSaved, draftRequest, emptyDraft, equalNeighbours, insertPoint, isStale,
  movePoint, pointRole, removePoint, replacePoint, restorePoints, toSavedPlan, MAX_ROUTE_POINTS, type RouteDraft } from '../src/route-draft';

// F3 AC4/AC6: pure draft domain (spec docs/product/F3_PLANNER.md).
const A = {latitude: 46.30, longitude: 14.00}, B = {latitude: 46.31, longitude: 14.02}, C = {latitude: 46.33, longitude: 14.05};
const plan: HikePlanResponse = {route: {distanceMeters: 4000, durationSeconds: 3200, elevationGainMeters: 300,
  geometry: {type: 'LineString', coordinates: [[14.00, 46.30], [14.02, 46.31], [14.05, 46.33]]},
  legs: [{distanceMeters: 1500, durationSeconds: 1200, startIndex: 0, endIndex: 1}, {distanceMeters: 2500, durationSeconds: 2000, startIndex: 1, endIndex: 2}]},
  weather: {status: 'unavailable', samples: []}, pointsOfInterest: {status: 'unavailable', items: []}, warnings: []};
const ids = (prefix: string) => { let n = 0; return () => `${prefix}${n++}`; };
function build(...points: typeof A[]): RouteDraft {
  const id = ids('p');
  return points.reduce((draft, point) => addPoint(draft, point, id()), emptyDraft('2026-11-24'));
}
const coords = (draft: RouteDraft) => draft.points.map(entry => entry.point);
function calculated(draft: RouteDraft): RouteDraft {
  return {...draft, calculated: {fingerprint: draftFingerprint(draft.points, draft.date), request: draftRequest(draft)!, plan}};
}

test('F3 AC4, UI6 AC5: taps add start, finish and then a new finish; roles follow position', () => {
  const draft = build(A, B, C);
  assert.deepEqual(coords(draft), [A, B, C]);
  assert.deepEqual(draft.points.map((_, index) => pointRole(index, 3)), ['start', 'via', 'end']);
  assert.equal(pointRole(0, 1), 'start');
  assert.deepEqual(draftRequest(draft), {start: A, via: [B], end: C, date: '2026-11-24'});
  assert.deepEqual(draftRequest(build(A, C)), {start: A, end: C, date: '2026-11-24'});
  assert.equal(draftRequest(build(A)), null);
});

test('F3 AC4: max 10 points; insert, move and remove keep a consistent order', () => {
  const many = Array.from({length: 12}, (_, index) => ({latitude: 46 + index / 100, longitude: 14}));
  assert.equal(build(...many).points.length, MAX_ROUTE_POINTS);
  assert.equal(insertPoint(build(...many), 1, A, 'x').points.length, MAX_ROUTE_POINTS);
  const draft = build(A, B, C);
  assert.deepEqual(coords(insertPoint(build(A, C), 1, B, 'x')), [A, B, C]);
  assert.equal(insertPoint(draft, 4, B, 'x'), draft);
  assert.deepEqual(coords(movePoint(draft, 1, 2)), [A, C, B]);
  assert.deepEqual(coords(movePoint(draft, 0, 1)), [B, A, C]);
  assert.deepEqual(coords(movePoint(draft, 0, 2)), [B, C, A]);
  assert.deepEqual(coords(movePoint(draft, 2, 0)), [C, A, B]);
  assert.equal(movePoint(draft, 0, -1), draft);
  assert.equal(movePoint(draft, 2, 3), draft);
  assert.deepEqual(coords(removePoint(draft, 1)), [A, C]);
  assert.deepEqual(coords(removePoint(draft, 0)), [B, C]);
});

test('F3 AC4: fingerprint changes on any order/coordinate change and returns with the earlier points', () => {
  const done = calculated(build(A, B, C));
  assert.ok(currentResult(done));
  assert.equal(isStale(done), false);
  const moved = movePoint(done, 1, 2);
  assert.notEqual(draftFingerprint(moved.points, moved.date), done.calculated!.fingerprint);
  assert.equal(currentResult(moved), null);
  assert.equal(isStale(moved), true);
  // Moving back manually or undoing restores the same identity: no recalculation needed.
  assert.ok(currentResult(movePoint(moved, 2, 1)));
  const reverted = restorePoints(removePoint(moved, 0), done);
  assert.deepEqual(coords(reverted), [A, B, C]);
  assert.ok(currentResult(reverted));
  assert.equal(isStale(emptyDraft('2026-11-24')), false);
});

test('F3, UI6 AC12: consecutive identical points give no request and are named; a round route is fine', () => {
  assert.equal(draftRequest(build(A, A)), null);
  assert.deepEqual(equalNeighbours(build(B, A, A)), [1, 2]);
  assert.equal(equalNeighbours(build(A, B, A)), null); assert.ok(draftRequest(build(A, B, A)));
});

test('F3 AC6: save → revision 1, edit + save keeps ID with revision + 1, copy → new ID revision 1', () => {
  const now = new Date('2026-11-24T10:00:00.000Z');
  const first = toSavedPlan(calculated(build(A, B, C)), 'Moja pot', 'save', now, () => 'plan-new')!;
  assert.equal(first.id, 'plan-new'); assert.equal(first.revision, 1); assert.equal(first.editor, 'create');
  assert.deepEqual(first.orderedWaypoints, [A, B, C]);
  assert.ok(SavedPlanSchema.safeParse(JSON.parse(JSON.stringify(first))).success);
  const reopened = draftFromSaved(first, index => `r${index}`);
  assert.ok(currentResult(reopened), 'reopened plan is current without a routing call');
  assert.deepEqual(coords(reopened), [A, B, C]);
  const edited = calculated(movePoint(reopened, 1, 2));
  const second = toSavedPlan(edited, 'Moja pot', 'save', now, () => 'unused')!;
  assert.equal(second.id, 'plan-new'); assert.equal(second.revision, 2);
  assert.deepEqual(second.orderedWaypoints, [A, C, B]);
  const copy = toSavedPlan(edited, 'Kopija', 'copy', now, () => 'plan-copy')!;
  assert.equal(copy.id, 'plan-copy'); assert.equal(copy.revision, 1);
});

test('F3 AC6: no saved plan from a stale or missing result, or with an empty name', () => {
  const now = new Date();
  assert.equal(toSavedPlan(build(A, C), 'X', 'save', now, () => 'id'), null);
  assert.equal(toSavedPlan(movePoint(calculated(build(A, C, B)), 0, 1), 'X', 'save', now, () => 'id'), null);
  assert.equal(toSavedPlan(calculated(build(A, C, B)), '', 'save', now, () => 'id'), null);
});

test('F3: API client sends via and a cancellation is not reported as an error', async () => {
  const input = {start: A, via: [B], end: C, date: '2026-11-24'};
  let body: unknown;
  assert.deepEqual(await requestPlan('https://host', input, async (_url, options) => {
    body = JSON.parse(options!.body as string); return Response.json(plan);
  }), plan);
  assert.deepEqual(body, {...input, routeOnly: true});
  const controller = new AbortController();
  const pending = requestPlan('https://host', input, (_url, options) => new Promise((_resolve, reject) => {
    options!.signal!.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')));
  }), 35000, controller.signal);
  controller.abort();
  await assert.rejects(pending, PlanCancelledError);
  await assert.rejects(requestPlan('https://host', input, async () => Response.json(plan), 35000, controller.signal), PlanCancelledError);
  await assert.rejects(requestPlan('https://host', {...input, via: [A]}, async () => Response.json(plan)), PlanClientError);
});

test('UI6 AC5/AC6: undo restores the points with their breaks and keeps a break that was changed since', () => {
  const draft: RouteDraft = {...build(A, B, C), stops: [{pointId: 'p1', breakMinutes: 20, source: 'user'}], routeId: 'storzic'};
  const removed = {...removePoint(draft, 1), routeId: null};
  assert.deepEqual(removed.stops, []);
  assert.deepEqual(restorePoints(removed, draft), draft);
  const replaced = replacePoint(draft, 1, A, 'new');
  assert.deepEqual(restorePoints(replaced, draft).stops, draft.stops);
  const later = {...movePoint(draft, 1, 2), stops: [{pointId: 'p1', breakMinutes: 45, source: 'user' as const}]};
  assert.deepEqual(restorePoints(later, draft).stops, later.stops, 'the break set after the move stays');
});

test('UI6 AC8: a plan of the old Planner opens as a draft and is saved under the same ID as a "Nova pot" plan', () => {
  const now = new Date('2026-12-27T10:00:00.000Z');
  const straight = calculated({...build(A, C), routeId: 'storzic'});
  straight.calculated!.plan = {...plan, route: {...plan.route, legs: undefined}};
  const saved = toSavedPlan(straight, 'Stari načrt', 'save', now, () => 'plan-old')!;
  const {editor: _editor, ...old} = saved;
  const draft = draftFromSaved(SavedPlanSchema.parse(JSON.parse(JSON.stringify(old))), index => `r${index}`);
  assert.ok(currentResult(draft)); assert.equal(draft.routeId, 'storzic');
  const again = toSavedPlan(draft, 'Stari načrt', 'save', now, () => 'unused')!;
  assert.deepEqual([again.id, again.revision, again.editor, again.routeId], ['plan-old', 2, 'create', 'storzic']);
});
