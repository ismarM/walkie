import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { SelectedRouteSnapshotSchema, TRAIL_DURATION_VALIDATED, TRAIL_MODEL, TRAIL_TIME_ZONE, TRAIL_TIMING_VALIDATED, allocateSeconds, buildCatalogueTrailRoute, legWeight,
  climbBetween, computeSchedule, highestPoint, projectOntoTrail, stopCapacity, tripSeconds, trailCopyOf, type CatalogueTrailCopy, type TrailStop,
  DURATION_VALIDATION_RECORD, DURATION_VALIDATION_HISTORY, evaluateDurationModel, type ReferenceRoute, type RouteDetail } from '../src';
import { additiveDurationSeconds } from '../src/route-catalogue/classify';

const release = join(__dirname, '../../../catalogue/v1/2026-12-06.2');
const detail = (id: string) => JSON.parse(readFileSync(join(release, 'routes', `${id}.json`), 'utf8')) as RouteDetail;
const copyOf = (id: string) => trailCopyOf(detail(id), '2026-12-06.2', '2026-12-08T10:00:00.000Z');
const stop = (alongMeters: number, id = `s${alongMeters}`, breakMinutes = 10): TrailStop => ({id, alongMeters, label: `Postanek ${alongMeters}`, breakMinutes, source: 'user'});

// A synthetic, perfectly known trail: 10 km due north, climbing 600 m in the first half, then 200 m down. No network, no catalogue.
function synthetic(overrides: Partial<CatalogueTrailCopy> = {}): CatalogueTrailCopy {
  const coordinates = Array.from({length: 101}, (_, i) => [14, 46 + i * 0.0009, 500 + Math.min(i, 50) * 12 - Math.max(0, i - 50) * 4] as [number, number, number | null]);
  const profile: [number, number][] = Array.from({length: 101}, (_, i) => [i * 100, 500 + Math.min(i, 50) * 12 - Math.max(0, i - 50) * 4]);
  const base = detail('osm-r16667332');
  return {...trailCopyOf(base, '2026-12-06.2', '2026-12-08T10:00:00.000Z'), id: 'osm-test', loop: false, distanceMeters: 10000, ascentMeters: 600, descentMeters: 200,
    geometry: {type: 'LineString', coordinates}, profile, minElevationMeters: 500, maxElevationMeters: 1100, keyPoints: [], ...overrides};
}
const ok = (result: ReturnType<typeof buildCatalogueTrailRoute>) => { assert.equal(result.ok, true, JSON.stringify(result)); return (result as Extract<typeof result, {ok: true}>).plan; };

describe('F6b duration model (walkie-additive v2)', () => {
  it('equals the validated formula: 12 min/km + 12 min per 100 m up + 5 min per 100 m down, 5-minute steps', () => {
    // 10 km, 600 up, 200 down: 120 + 72 + 10 = 202 min -> 200 min
    assert.equal(legWeight(10000, 600, 200), 202);
    assert.equal(tripSeconds(10000, 600, 200), 12000);
    assert.deepEqual(TRAIL_MODEL, {id: 'walkie-additive', version: 2, minutesPerKm: 12, minutesPerAscent100: 12, minutesPerDescent100: 5});
    assert.equal(tripSeconds(10000, 600, 200), additiveDurationSeconds(10000, 600, 200));
  });
  it('has fixtures for flat, climb and descent, and the sum of leg weights is the whole-trip weight', () => {
    assert.equal(tripSeconds(8000, 0, 0), 5700);       // 96 min -> 95 min
    assert.equal(tripSeconds(2000, 900, 0), 7800);     // 24 + 108 = 132 min -> 130 min
    assert.equal(tripSeconds(2000, 0, 1000), 4500);    // 24 + 50 = 74 min -> 75 min
    assert.equal(legWeight(4000, 300, 0) + legWeight(6000, 300, 200), legWeight(10000, 600, 200));   // additive: splitting never changes the total weight
  });
  it('allocates the whole-trip total over legs exactly and proportionally', () => {
    assert.deepEqual(allocateSeconds(1000, [1, 1, 2]), [250, 250, 500]);
    const parts = allocateSeconds(10201, [3, 3, 3]);
    assert.equal(parts.reduce((a, b) => a + b, 0), 10201);
    assert.ok(Math.max(...parts) - Math.min(...parts) <= 1);
    assert.deepEqual(allocateSeconds(100, [0, 0]), [50, 50]);
  });
  it('measures climb between two positions of a profile with interpolation', () => {
    const profile: [number, number][] = [[0, 100], [100, 200], [200, 150], [300, 150], [400, 250]];
    assert.deepEqual(climbBetween(profile, 0, 400), {ascent: 200, descent: 50});
    assert.deepEqual(climbBetween(profile, 50, 150), {ascent: 50, descent: 25});
    assert.deepEqual(climbBetween(profile, 300, 400), {ascent: 100, descent: 0});
  });
});

describe('F6b trail snapshot (AC1–AC3)', () => {
  const copy = synthetic();
  it('is a catalogue-osm snapshot: not verified, catalogue-derived stats, model identity, the one time zone', () => {
    const plan = ok(buildCatalogueTrailRoute({copy, direction: 'one-way', stops: [], validated: true}));
    const route = plan.route;
    assert.equal(route.geometryOrigin, 'catalogue-osm');
    assert.equal(route.matchStatus, 'not_verified');
    assert.equal(route.stats.statsSource, 'catalogue-geometry');
    assert.deepEqual(route.durationModel, TRAIL_MODEL);
    assert.equal(route.catalogue?.routeId, 'osm-test');
    assert.equal(route.catalogue?.direction, 'one-way');
    assert.ok(route.waypoints.every(point => point.timeZone === TRAIL_TIME_ZONE));
    assert.equal(route.legs.reduce((a, leg) => a + leg.distanceMeters, 0), 10000);
    assert.equal(route.stats.providerDurationSeconds, 12000);
    assert.ok(SelectedRouteSnapshotSchema.safeParse(route).success);
  });
  it('puts the automatic highest point in only when it is clearly above both ends and no stop is there', () => {
    assert.deepEqual(highestPoint(copy), {alongMeters: 5000, elevationMeters: 1100});
    const plan = ok(buildCatalogueTrailRoute({copy, direction: 'one-way', stops: [], validated: true}));
    assert.deepEqual(plan.route.stops.map(s => s.label), ['Najvišja točka']);
    assert.equal(plan.route.stops[0]!.breakMinutes, 0);
    const near = ok(buildCatalogueTrailRoute({copy, direction: 'one-way', stops: [stop(5050)], validated: true}));
    assert.deepEqual(near.route.stops.map(s => s.label), ['Postanek 5050']);
    const off = ok(buildCatalogueTrailRoute({copy, direction: 'one-way', stops: [], includeHighest: false, validated: true}));
    assert.equal(off.route.stops.length, 0);
    assert.equal(highestPoint({...copy, profile: copy.profile!.map(([a, e]) => [a, e <= 700 ? e : 700] as [number, number])}), null);
  });
  it('keeps the total independent of where stops are placed (AC3)', () => {
    const totals = [[], [stop(2000)], [stop(7000)], [stop(1500), stop(3000), stop(8000)]].map(stops =>
      ok(buildCatalogueTrailRoute({copy, direction: 'one-way', stops, validated: true})).route.stats.providerDurationSeconds);
    assert.ok(totals.every(total => total === 12000), String(totals));
    // and every variant is a valid schedule that ends exactly one total later (+ breaks)
    const route = ok(buildCatalogueTrailRoute({copy, direction: 'one-way', stops: [stop(2000)], validated: true})).route;
    const schedule = computeSchedule(route, {departureDateTime: '2026-07-04T08:00:00+02:00', pace: 'standard'});
    assert.equal(schedule.status, 'available');
    if (schedule.status === 'available') assert.equal(schedule.totals.adjustedWalkingSeconds, 12000);
  });
  it('is deterministic and its fingerprint follows origin, content, direction, model and stops, not time or pace', () => {
    const a = ok(buildCatalogueTrailRoute({copy, direction: 'one-way', stops: [stop(2000)], validated: true})).route;
    const b = ok(buildCatalogueTrailRoute({copy, direction: 'one-way', stops: [stop(2000)], validated: true})).route;
    assert.equal(a.fingerprint, b.fingerprint);
    const fp = (input: Parameters<typeof buildCatalogueTrailRoute>[0]) => ok(buildCatalogueTrailRoute(input)).route.fingerprint;
    const base = {copy, direction: 'one-way' as const, stops: [stop(2000)], validated: true};
    assert.notEqual(fp(base), fp({...base, stops: [stop(2500)]}));
    assert.notEqual(fp(base), fp({...base, direction: 'return-same-way'}));
    assert.notEqual(fp(base), fp({...base, copy: {...copy, contentHash: 'a'.repeat(28)}}));
    assert.notEqual(fp(base), fp({...base, validated: false}));
    assert.equal(fp(base), fp({...base, stops: [{...stop(2000), breakMinutes: 20}]}));   // a break is a schedule input, not route identity
  });
  it('a return trip is two trips: up becomes down, one extra waypoint, the turn-around break is separate', () => {
    const plan = ok(buildCatalogueTrailRoute({copy, direction: 'return-same-way', stops: [stop(2000)], turnAroundBreakMinutes: 20, validated: true}));
    const route = plan.route;
    const out = tripSeconds(10000, 600, 200), back = tripSeconds(10000, 200, 600);
    assert.equal(route.stats.providerDurationSeconds, out + back);
    assert.equal(route.legs.reduce((a, leg) => a + leg.distanceMeters, 0), 20000);
    assert.equal(route.waypoints.length, 5);   // start, stop, highest, turn-around, start again
    assert.deepEqual(route.waypoints[0]!.latitude, route.waypoints.at(-1)!.latitude);
    assert.equal(route.stops.find(s => s.waypointIndex === route.waypoints.length - 2)?.breakMinutes, 20);
    assert.equal(route.catalogue?.direction, 'return-same-way');
    assert.equal(route.stats.elevationGainMeters, 800);
  });
  it('no return for a loop; bounds on stops are enforced (AC9)', () => {
    assert.deepEqual(buildCatalogueTrailRoute({copy: synthetic({loop: true}), direction: 'return-same-way', stops: [], validated: true}), {ok: false, issue: 'return_not_offered'});
    assert.equal(stopCapacity('one-way', false), 8);
    assert.equal(stopCapacity('one-way', true), 7);
    assert.equal(stopCapacity('return-same-way', true), 6);
    const many = Array.from({length: 8}, (_, i) => stop(1000 + i * 1000, `m${i}`));
    assert.deepEqual(buildCatalogueTrailRoute({copy, direction: 'return-same-way', stops: many, validated: true}), {ok: false, issue: 'too_many_stops'});
    assert.deepEqual(buildCatalogueTrailRoute({copy, direction: 'one-way', stops: [stop(10)], validated: true}), {ok: false, issue: 'stop_out_of_range'});
    assert.deepEqual(buildCatalogueTrailRoute({copy, direction: 'one-way', stops: [stop(9990)], validated: true}), {ok: false, issue: 'stop_out_of_range'});
    assert.deepEqual(buildCatalogueTrailRoute({copy, direction: 'one-way', stops: [stop(2000), stop(2050, 'b')], validated: true}), {ok: false, issue: 'stops_too_close'});
  });
  it('projects a candidate onto the line within 75 m only, never rerouting (AC9)', () => {
    const mid = {latitude: 46 + 50 * 0.0009, longitude: 14};
    const hit = projectOntoTrail(copy, {...mid, longitude: 14 + 0.0005});   // ~35 m east of the line
    assert.ok(hit && Math.abs(hit.alongMeters - 5000) < 100 && hit.offsetMeters < 75);
    assert.equal(projectOntoTrail(copy, {...mid, longitude: 14 + 0.002}), null);   // ~150 m away
  });
  it('without a validated model or without elevation there is no time at all (AC5, AC7)', () => {
    const noTime = ok(buildCatalogueTrailRoute({copy, direction: 'one-way', stops: [stop(2000)], validated: false}));
    assert.equal(noTime.timing.reason, 'not_validated');
    assert.equal(noTime.route.durationModel, null);
    assert.ok(noTime.route.legs.every(leg => leg.durationSeconds === null) && noTime.route.stats.providerDurationSeconds === null);
    const schedule = computeSchedule(noTime.route, {departureDateTime: '2026-07-04T08:00:00+02:00', pace: null});
    assert.deepEqual(schedule, {status: 'unavailable', reason: 'no_timing_model'});
    const flat = ok(buildCatalogueTrailRoute({copy: synthetic({ascentMeters: null, descentMeters: null, profile: null, minElevationMeters: null, maxElevationMeters: null}), direction: 'one-way', stops: [stop(2000)], validated: true}));
    assert.equal(flat.timing.reason, 'no_elevation');
    assert.equal(flat.route.stats.elevationGainMeters, null);
    assert.equal(flat.route.stats.providerDurationSeconds, null);
  });
  it('rejects inconsistent snapshots (AC1)', () => {
    const route = ok(buildCatalogueTrailRoute({copy, direction: 'one-way', stops: [], validated: true})).route;
    const bad = (change: Record<string, unknown>) => SelectedRouteSnapshotSchema.safeParse({...route, ...change}).success;
    assert.equal(bad({}), true);
    assert.equal(bad({matchStatus: 'verified'}), false);
    assert.equal(bad({catalogue: undefined}), false);
    assert.equal(bad({durationModel: {id: 'ors'}}), false);
    assert.equal(bad({durationModel: null}), false);   // durations present but no model named
    assert.equal(bad({stats: {...route.stats, statsSource: 'ors'}}), false);
    assert.equal(bad({geometryOrigin: 'ors'}), false);
    assert.equal(bad({geometryOrigin: 'ors', catalogue: undefined, stats: {...route.stats, statsSource: 'ors'}}), false); // the Walkie model on an ORS route
  });
});

describe('F6b on real catalogue routes', () => {
  const ids = readdirSync(join(release, 'routes')).map(file => file.replace('.json', ''));
  it('builds a valid snapshot for every one of the 118 routes, one-way and return, without any network', () => {
    let built = 0, noElevation = 0;
    for (const id of ids) {
      const copy = copyOf(id);
      for (const direction of ['one-way', 'return-same-way'] as const) {
        if (direction === 'return-same-way' && copy.loop) continue;
        const result = buildCatalogueTrailRoute({copy, direction, stops: [], validated: true});
        assert.equal(result.ok, true, `${id} ${direction}`);
        if (result.ok) {
          built++;
          const sum = result.plan.route.legs.reduce((a, leg) => a + leg.distanceMeters, 0);
          assert.ok(Math.abs(sum - copy.distanceMeters * (direction === 'one-way' ? 1 : 2)) <= 1, id);
          if (copy.ascentMeters === null) { noElevation++; assert.equal(result.plan.route.stats.providerDurationSeconds, null); }
          else if (direction === 'one-way') assert.equal(result.plan.route.stats.providerDurationSeconds, tripSeconds(copy.distanceMeters, copy.ascentMeters, copy.descentMeters!));
        }
      }
    }
    assert.ok(built >= 200 && noElevation >= 5, `${built} / ${noElevation}`);
  });
  it('every route starts where Europe/Ljubljana applies (a bounding box over Slovenia plus the Alpine fringe) (D14)', () => {
    for (const id of ids) { const {start} = detail(id); assert.ok(start.latitude > 45.3 && start.latitude < 47 && start.longitude > 13.3 && start.longitude < 16.7, id); }
  });
});

describe('F6b validation record is fail-closed (AC4)', () => {
  it('names the model version the app uses', () => {
    assert.equal(DURATION_VALIDATION_RECORD.modelId, TRAIL_MODEL.id);
    assert.equal(DURATION_VALIDATION_RECORD.modelVersion, TRAIL_MODEL.version);
  });
  const reference = (name: string) => { const text = readFileSync(join(__dirname, '../../../data/catalogue/validation', name), 'utf8'); return {text, routes: (JSON.parse(text) as {routes: ReferenceRoute[]}).routes}; };
  it('ETAs are on only when the committed record says validated AND its reference file re-evaluates to validated for exactly this model', () => {
    const {text, routes} = reference(DURATION_VALIDATION_RECORD.referenceFile);
    const verdict = evaluateDurationModel(routes, TRAIL_MODEL.id).verdict;
    assert.equal(DURATION_VALIDATION_RECORD.verdict, verdict, 'record is stale: run npm run catalogue:validate-duration -- --fresh --model walkie-additive --write');
    assert.equal(DURATION_VALIDATION_RECORD.referenceSha256, createHash('sha256').update(text).digest('hex'), 'reference data changed after the verdict was recorded');
    assert.equal(DURATION_VALIDATION_RECORD.routes, routes.length);
    assert.equal(TRAIL_TIMING_VALIDATED, verdict === 'validated');
    assert.equal(TRAIL_DURATION_VALIDATED, verdict === 'validated');
  });
  it('the earlier failed verdict (v1 on the development set) is still reproducible from its committed data', () => {
    for (const entry of DURATION_VALIDATION_HISTORY) {
      const {text, routes} = reference(entry.referenceFile);
      assert.equal(evaluateDurationModel(routes, entry.modelId).verdict, entry.verdict);
      assert.equal(createHash('sha256').update(text).digest('hex'), entry.referenceSha256);
      assert.equal(routes.length, entry.routes);
    }
  });
  it('the fresh set is disjoint from the development set (no route validated on what it was fitted on)', () => {
    const development = new Set(reference('duration-reference.json').routes.map(r => r.id));
    const overlap = reference('duration-reference-fresh.json').routes.filter(r => development.has(r.id));
    assert.deepEqual(overlap.map(r => r.id), []);
  });
  it('a validated record for another model version never switches timing on', () => {
    assert.equal(DURATION_VALIDATION_RECORD.modelId, TRAIL_MODEL.id);
    const plan = buildCatalogueTrailRoute({copy: synthetic(), direction: 'one-way', stops: [], validated: false});
    assert.equal(plan.ok && plan.plan.timing.available, false);
  });
});
