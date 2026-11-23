import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SavedPlanSchema, type HikePlanResponse } from '@walkie/shared';
import { PlanCancelledError, PlanClientError, requestPlan } from '../src/api';
import { addPoint, clearPoints, currentResult, draftFingerprint, draftFromSaved, draftRequest, emptyDraft, isStale,
  movePoint, pointRole, removePoint, revertToCalculated, toSavedPlan, MAX_ROUTE_POINTS, type RouteDraft } from '../src/route-draft';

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
  return {...draft, calculated: {fingerprint: draftFingerprint(draft.points, draft.date), points: draft.points, request: draftRequest(draft)!, plan}};
}

test('F3 AC4: taps add start, finish, then via points before the finish; roles follow position', () => {
  const draft = build(A, C, B);
  assert.deepEqual(coords(draft), [A, B, C]);
  assert.deepEqual(draft.points.map((_, index) => pointRole(index, 3)), ['start', 'via', 'end']);
  assert.equal(pointRole(0, 1), 'start');
  assert.deepEqual(draftRequest(draft), {start: A, via: [B], end: C, date: '2026-11-24'});
  assert.deepEqual(draftRequest(build(A, C)), {start: A, end: C, date: '2026-11-24'});
  assert.equal(draftRequest(build(A)), null);
});

test('F3 AC4: max 10 points; move, remove and clear keep a consistent order', () => {
  const many = Array.from({length: 12}, (_, index) => ({latitude: 46 + index / 100, longitude: 14}));
  assert.equal(build(...many).points.length, MAX_ROUTE_POINTS);
  const draft = build(A, C, B);
  assert.deepEqual(coords(movePoint(draft, 1, 1)), [A, C, B]);
  assert.deepEqual(coords(movePoint(draft, 0, 1)), [B, A, C]);
  assert.equal(movePoint(draft, 0, -1), draft);
  assert.equal(movePoint(draft, 2, 1), draft);
  assert.deepEqual(coords(removePoint(draft, 1)), [A, C]);
  assert.deepEqual(coords(removePoint(draft, 0)), [B, C]);
  assert.deepEqual(clearPoints(draft).points, []);
});

test('F3 AC4: fingerprint changes on any order/coordinate change and returns after revert', () => {
  const done = calculated(build(A, C, B));
  assert.ok(currentResult(done));
  assert.equal(isStale(done), false);
  const moved = movePoint(done, 1, 1);
  assert.notEqual(draftFingerprint(moved.points, moved.date), done.calculated!.fingerprint);
  assert.equal(currentResult(moved), null);
  assert.equal(isStale(moved), true);
  // Moving back manually or reverting restores the same identity: no recalculation needed.
  assert.ok(currentResult(movePoint(moved, 2, -1)));
  const reverted = revertToCalculated(removePoint(moved, 0));
  assert.deepEqual(coords(reverted), [A, B, C]);
  assert.ok(currentResult(reverted));
  assert.equal(isStale(emptyDraft('2026-11-24')), false);
});

test('F3: consecutive identical points give no request', () => {
  assert.equal(draftRequest(build(A, A)), null);
});

test('F3 AC6: save → revision 1, edit + save keeps ID with revision + 1, copy → new ID revision 1', () => {
  const now = new Date('2026-11-24T10:00:00.000Z');
  const first = toSavedPlan(calculated(build(A, C, B)), 'Moja pot', 'save', now, () => 'plan-new')!;
  assert.equal(first.id, 'plan-new'); assert.equal(first.revision, 1); assert.equal(first.editor, 'create');
  assert.deepEqual(first.orderedWaypoints, [A, B, C]);
  assert.ok(SavedPlanSchema.safeParse(JSON.parse(JSON.stringify(first))).success);
  const reopened = draftFromSaved(first, index => `r${index}`);
  assert.ok(currentResult(reopened), 'reopened plan is current without a routing call');
  assert.deepEqual(coords(reopened), [A, B, C]);
  const edited = calculated(movePoint(reopened, 1, 1));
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
  assert.deepEqual(body, input);
  const controller = new AbortController();
  const pending = requestPlan('https://host', input, (_url, options) => new Promise((_resolve, reject) => {
    options!.signal!.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')));
  }), 35000, controller.signal);
  controller.abort();
  await assert.rejects(pending, PlanCancelledError);
  await assert.rejects(requestPlan('https://host', input, async () => Response.json(plan), 35000, controller.signal), PlanCancelledError);
  await assert.rejects(requestPlan('https://host', {...input, via: [A]}, async () => Response.json(plan)), PlanClientError);
});
