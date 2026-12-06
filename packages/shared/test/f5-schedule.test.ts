import {test} from 'node:test';
import assert from 'node:assert/strict';
import {computeSchedule, scheduleFingerprint, buildSelectedRoute, routeFingerprint, routeFigures, resolvePace, paceFactor,
  resolveLocalDeparture, toIsoInZone, zoneOffsetMinutes, offsetMatchesZone, parseOffsetIso, calendarDateInZone, isValidTimeZone,
  SelectedRouteSnapshotSchema, ROUTE_FIGURE_LABELS, type SelectedRouteSnapshot, type ScheduleInputs} from '../src';

const LJ = 'Europe/Ljubljana';
const wp = (latitude: number, longitude: number, timeZone: string | null = LJ) => ({latitude, longitude, timeZone});
function route(over: Partial<SelectedRouteSnapshot> = {}): SelectedRouteSnapshot {
  return SelectedRouteSnapshotSchema.parse({
    fingerprint: 'a'.repeat(28), geometryOrigin: 'ors', publishedRouteId: null, matchStatus: 'not_applicable',
    waypoints: [wp(46.3, 14.3), wp(46.35, 14.35), wp(46.4, 14.4)],
    legs: [{distanceMeters: 3000, durationSeconds: 3600}, {distanceMeters: 2000, durationSeconds: 2700}],
    stats: {distanceMeters: 5000, elevationGainMeters: 400, providerDurationSeconds: 6300, statsSource: 'ors'},
    stops: [{waypointIndex: 1, label: 'Koča', breakMinutes: 20, source: 'user'}], ...over});
}
const at = (iso: string, pace: ScheduleInputs['pace'] = null): ScheduleInputs => ({departureDateTime: iso, pace});

test('AC-S1 08:00 + 60 min leg + 20 min break + 45 min leg → 09:00 / leaves 09:20 / completes 10:05', () => {
  const s = computeSchedule(route(), at('2027-07-10T08:00:00+02:00'));
  assert.equal(s.status, 'available'); if (s.status !== 'available') return;
  assert.equal(s.points[1]!.arrival, '2027-07-10T09:00:00+02:00');
  assert.equal(s.points[1]!.departure, '2027-07-10T09:20:00+02:00');
  assert.equal(s.completion, '2027-07-10T10:05:00+02:00');
  assert.deepEqual(s.totals, {providerWalkingSeconds: 6300, adjustedWalkingSeconds: 6300, breakSeconds: 1200, elapsedSeconds: 7500});
  assert.equal(s.crossesMidnight, false);
});
test('AC-S2 a longer break shifts later arrivals only; schedule fingerprint changes, route fingerprint inputs do not', () => {
  const a = computeSchedule(route(), at('2027-07-10T08:00:00+02:00'));
  const longer = route({stops: [{waypointIndex: 1, label: 'Koča', breakMinutes: 30, source: 'user'}]});
  const b = computeSchedule(longer, at('2027-07-10T08:00:00+02:00'));
  assert.equal(a.status === 'available' && b.status === 'available' && b.points[1]!.arrival, '2027-07-10T09:00:00+02:00');
  assert.equal(b.status === 'available' && b.completion, '2027-07-10T10:15:00+02:00');
  assert.notEqual(scheduleFingerprint(route(), at('2027-07-10T08:00:00+02:00')), scheduleFingerprint(longer, at('2027-07-10T08:00:00+02:00')));
});
test('AC-P1 pace multiplies every leg by the approved factor; standard equals the provider estimate', () => {
  assert.deepEqual([paceFactor('relaxed'), paceFactor('standard'), paceFactor('brisk')], [1.25, 1, 0.85]);
  const relaxed = computeSchedule(route(), at('2027-07-10T08:00:00+02:00', 'relaxed'));
  assert.equal(relaxed.status === 'available' && relaxed.totals.adjustedWalkingSeconds, 6300 * 1.25);
  assert.equal(relaxed.status === 'available' && relaxed.points[1]!.arrival, '2027-07-10T09:15:00+02:00');
  assert.equal(resolvePace({perHike: 'brisk', profileDefault: 'relaxed'}), 'brisk');
  assert.equal(resolvePace({profileDefault: 'relaxed'}), 'relaxed');
  assert.equal(resolvePace({}), 'standard');
  assert.equal(routeFigures({distanceMeters: 1, durationSeconds: 100}, 'relaxed').walkingSeconds, 125);
  assert.equal(routeFigures({distanceMeters: 1, durationSeconds: 100}).walkingSeconds, 100);
});
test('AC-S3 unavailable reasons never produce numbers', () => {
  const ok = at('2027-07-10T08:00:00+02:00');
  assert.deepEqual(computeSchedule(route(), {departureDateTime: null, pace: null}), {status: 'unavailable', reason: 'no_departure'});
  assert.equal((computeSchedule(route({waypoints: [wp(46.3, 14.3, null), wp(46.35, 14.35), wp(46.4, 14.4)]}), ok) as {reason: string}).reason, 'time_zone_unknown');
  assert.equal((computeSchedule(route(), at('2027-07-10T08:00:00+05:00')) as {reason: string}).reason, 'invalid_departure');
  const gpx = route({geometryOrigin: 'verified-gpx', matchStatus: 'verified', stats: {distanceMeters: 5000, elevationGainMeters: null, providerDurationSeconds: null, statsSource: 'gpx-geometry'},
    legs: [{distanceMeters: 3000, durationSeconds: null}, {distanceMeters: 2000, durationSeconds: null}]});
  const noTiming = computeSchedule(gpx, ok);
  assert.equal(noTiming.status === 'unavailable' && noTiming.reason, 'no_timing_model');
  const zero = route({legs: [{distanceMeters: 3000, durationSeconds: 0}, {distanceMeters: 2000, durationSeconds: 0}], stats: {distanceMeters: 5000, elevationGainMeters: null, providerDurationSeconds: 0, statsSource: 'ors'}});
  assert.equal((computeSchedule(zero, ok) as {reason: string}).reason, 'zero_duration');
  const long = route({stops: [{waypointIndex: 1, label: 'x', breakMinutes: 240, source: 'user'}],
    legs: [{distanceMeters: 3000, durationSeconds: 80000}, {distanceMeters: 2000, durationSeconds: 10000}], stats: {distanceMeters: 5000, elevationGainMeters: null, providerDurationSeconds: 90000, statsSource: 'ors'}});
  assert.equal((computeSchedule(long, ok) as {reason: string}).reason, 'exceeds_one_day');
});
test('midnight crossing is flagged and dates roll over', () => {
  const s = computeSchedule(route(), at('2027-07-10T23:00:00+02:00'));
  assert.equal(s.status === 'available' && s.crossesMidnight, true);
  assert.equal(s.status === 'available' && s.completion, '2027-07-11T01:05:00+02:00');
});
test('AC-T3 DST: gap rejected, fold resolves to the earlier occurrence, elapsed time stays absolute', () => {
  assert.equal(resolveLocalDeparture(LJ, '2027-03-28', '02:30').status, 'gap');
  const fold = resolveLocalDeparture(LJ, '2027-10-31', '02:30');
  assert.deepEqual(fold.status === 'ok' && [fold.iso, fold.ambiguous, fold.offsetMinutes], ['2027-10-31T02:30:00+02:00', true, 120]);
  assert.equal(resolveLocalDeparture('America/Denver', '2027-03-14', '02:30').status, 'gap');
  const normal = resolveLocalDeparture(LJ, '2027-07-10', '08:00');
  assert.deepEqual(normal.status === 'ok' && [normal.iso, normal.ambiguous], ['2027-07-10T08:00:00+02:00', false]);
  // 01:00 departure, 3 h walking across the 2027-03-28 gap: wall clock jumps, elapsed is exactly 3 h.
  const gapRoute = route({legs: [{distanceMeters: 3000, durationSeconds: 5400}, {distanceMeters: 2000, durationSeconds: 5400}],
    stats: {distanceMeters: 5000, elevationGainMeters: null, providerDurationSeconds: 10800, statsSource: 'ors'}, stops: []});
  const s = computeSchedule(gapRoute, at('2027-03-28T01:00:00+01:00'));
  assert.equal(s.status === 'available' && s.completion, '2027-03-28T05:00:00+02:00');
  assert.equal(s.status === 'available' && s.totals.elapsedSeconds, 10800);
  const fall = computeSchedule(gapRoute, at('2027-10-31T01:00:00+02:00'));
  assert.equal(fall.status === 'available' && fall.completion, '2027-10-31T03:00:00+01:00');
});
test('AC-T1 zones come from the hike, never the device: summer +02:00 (06:00Z), winter +01:00 (07:00Z)', () => {
  const summer = resolveLocalDeparture(LJ, '2027-07-10', '08:00'), winter = resolveLocalDeparture(LJ, '2027-01-15', '08:00');
  assert.equal(summer.status === 'ok' && new Date(summer.epochMs).toISOString(), '2027-07-10T06:00:00.000Z');
  assert.equal(winter.status === 'ok' && new Date(winter.epochMs).toISOString(), '2027-01-15T07:00:00.000Z');
  assert.equal(zoneOffsetMinutes('Atlantic/Canary', Date.UTC(2027, 0, 15)), 0);
  assert.equal(calendarDateInZone(Date.UTC(2027, 0, 15, 23, 30), LJ), '2027-01-16');
  assert.equal(isValidTimeZone('Not/AZone'), false);
  assert.equal(offsetMatchesZone('2027-07-10T08:00:00+01:00', LJ), false);
  assert.equal(parseOffsetIso('2027-02-30T08:00:00+01:00'), null);
});
test('cross-timezone routes are supported: each waypoint is shown in its own zone and the instant stays absolute', () => {
  const crossing = route({waypoints: [wp(46.3, 14.3, 'Europe/Ljubljana'), wp(46.35, 14.35, 'Atlantic/Canary'), wp(46.4, 14.4, 'Atlantic/Canary')]});
  const s = computeSchedule(crossing, at('2027-01-15T08:00:00+01:00'));
  assert.equal(s.status, 'available'); if (s.status !== 'available') return;
  assert.equal(s.points[1]!.arrival, '2027-01-15T08:00:00+00:00'); // 09:00 CET == 08:00 WET
  assert.equal(s.points[1]!.timeZone, 'Atlantic/Canary');
  assert.deepEqual(s.timeZones, ['Europe/Ljubljana', 'Atlantic/Canary']);
  assert.equal(s.totals.elapsedSeconds, 7500);
});
test('AC-R4 route fingerprint changes with the line, not with date/time/pace/breaks', () => {
  const coords = [[14, 46], [14.5, 46.5], [15, 47]];
  const legs = [{startIndex: 0, endIndex: 2, distanceMeters: 10, durationSeconds: 5}];
  const points = [{latitude: 46, longitude: 14}, {latitude: 47, longitude: 15}];
  const base = routeFingerprint(coords, legs, points);
  assert.equal(base, routeFingerprint(coords.map(c => [...c]), legs, points));
  assert.notEqual(base, routeFingerprint([[14, 46], [14.5, 46.6], [15, 47]], legs, points));
  assert.notEqual(base, routeFingerprint(coords, [{...legs[0]!, durationSeconds: 6}], points));
  assert.notEqual(base, routeFingerprint(coords, legs, [points[1]!, points[0]!]));
});
test('snapshot builder: one leg for two-point routes, null for via routes without legs, published routes are not_verified', () => {
  const request = {start: {latitude: 46, longitude: 14}, end: {latitude: 47, longitude: 15}, date: '2027-07-10'};
  const plan = {route: {distanceMeters: 1000, durationSeconds: 600, elevationGainMeters: null, geometry: {type: 'LineString' as const, coordinates: [[14, 46], [15, 47]] as [number, number][]}},
    weather: {status: 'unavailable' as const, samples: []}, pointsOfInterest: {status: 'unavailable' as const, items: []}, warnings: [], waypointTimeZones: [LJ, LJ]};
  const snapshot = buildSelectedRoute({request, plan, publishedRouteId: 'storzic'});
  assert.equal(snapshot?.legs.length, 1); assert.equal(snapshot?.matchStatus, 'not_verified'); assert.equal(snapshot?.waypoints[0]!.timeZone, LJ);
  assert.equal(buildSelectedRoute({request: {...request, via: [{latitude: 46.5, longitude: 14.5}]}, plan}), null);
  assert.equal(buildSelectedRoute({request, plan: {...plan, waypointTimeZones: undefined}})?.waypoints[0]!.timeZone, null);
});
test('snapshot rejects tampered leg sums, wrong leg count, bad stops and unknown fields', () => {
  const good = route();
  const bad = (change: object) => SelectedRouteSnapshotSchema.safeParse({...good, ...change}).success;
  assert.equal(bad({}), true);
  assert.equal(bad({legs: [good.legs[0]]}), false);
  assert.equal(bad({legs: [{distanceMeters: 1, durationSeconds: 3600}, good.legs[1]]}), false);
  assert.equal(bad({stops: [{waypointIndex: 2, label: 'x', breakMinutes: 5, source: 'user'}]}), false);
  assert.equal(bad({stops: [{waypointIndex: 1, label: 'x', breakMinutes: 7, source: 'user'}]}), false);
  assert.equal(bad({extra: 1}), false);
  assert.equal(bad({matchStatus: 'verified'}), false);
});
test('R3 label vocabulary is fixed', () => {
  assert.deepEqual(Object.values(ROUTE_FIGURE_LABELS), ['Predviden čas hoje', 'Ocena poti (ORS)', 'Po viru', 'približno']);
});
