import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { VERIFIED_TRAILS, VerifiedTrailSchema, homeRoutes, verifiedTrail, type LngLat } from '../src';
import { buildTrail, TrailBuildError, type ElevationFile, type OverpassFile, type TrailConfig } from '../src/trail/build';
import { chainWays, densify, lineMeters, smoothAlong, thresholdClimb, trimStartAt } from '../src/trail/pipeline';

const SOURCES = join(__dirname, '../../../data/trails');
const read = <T>(file: string): T => JSON.parse(readFileSync(file, 'utf8')) as T;
function sources(id: string) {
  const elevationPath = join(SOURCES, id, 'elevation.json');
  return {config: read<TrailConfig>(join(SOURCES, id, 'config.json')), overpass: read<OverpassFile>(join(SOURCES, id, 'overpass.json')),
    elevation: existsSync(elevationPath) ? read<ElevationFile>(elevationPath) : null};
}
const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;
// ~111 m per 0.001° latitude; small synthetic lines near Ljubljana.
const north = (meters: number): LngLat => [14.5, 46 + meters / 111_195];

test('F6 V2: members are joined in order, reversed when needed, and a gap is never bridged', () => {
  const joined = chainWays([{id: 1, coordinates: [north(0), north(100)]}, {id: 2, coordinates: [north(200), north(100)]}]);
  assert.equal(joined.segments.length, 1);
  assert.deepEqual(joined.segments[0], [north(0), north(100), north(200)]);
  const gap = chainWays([{id: 1, coordinates: [north(0), north(100)]}, {id: 2, coordinates: [north(160), north(300)]}]);
  assert.equal(gap.segments.length, 2);
  assert.equal(gap.gaps[0]!.afterWay, 1);
  assert.ok(Math.abs(gap.gaps[0]!.meters - 60) < 1);
});

test('F6 V3: trimming removes only the part before the trailhead and never extends the line', () => {
  const line = [north(0), north(500), north(1000)];
  const cut = trimStartAt(line, {latitude: north(300)[1], longitude: 14.5001});
  assert.ok(Math.abs(cut.removedMeters - 300) < 1);
  assert.ok(Math.abs(lineMeters(cut.line) - 700) < 1);
  assert.ok(cut.offsetMeters > 5 && cut.offsetMeters < 10);
  const before = trimStartAt(line, {latitude: north(-200)[1], longitude: 14.5});
  assert.equal(before.removedMeters, 0);
  assert.ok(Math.abs(lineMeters(before.line) - 1000) < 1);
});

test('F6 §5.3: densify keeps every vertex; threshold ascent ignores sub-10 m noise that raw sums would count', () => {
  const dense = densify([north(0), north(60), north(61)]);
  assert.ok(dense.some(p => p[1] === Math.round(north(60)[1] * 1e6) / 1e6));
  assert.ok(dense.slice(1).every((p, i) => lineMeters([dense[i]!, p]) <= 25.01));
  const noisy = [500, 504, 499, 505, 500, 506, 501];
  assert.deepEqual(thresholdClimb(noisy), {ascent: 0, descent: 0});
  assert.deepEqual(thresholdClimb([500, 520, 540, 530, 515]), {ascent: 40, descent: 25});
  assert.deepEqual(smoothAlong([0, 10, 20], [0, 25, 50], 60), [5, 10, 15]);
});

test('F6: committed trail modules are exactly the deterministic build of the committed sources', () => {
  for (const id of ['lovrenska-jezera', 'storzic']) {
    const {config, overpass, elevation} = sources(id);
    assert.deepEqual(buildTrail(config, overpass, elevation).trail, VERIFIED_TRAILS[id]);
  }
});

test('F6 V2/V3/V4/V9: a broken source fails the build instead of producing a trail', () => {
  const {config: committed, overpass, elevation} = sources('storzic');
  const config: TrailConfig = {...committed, elevation: {status: 'pending', reason: 'only the line is tested here'}};
  const gap = clone(overpass);
  const relation = gap.elements.find(e => e.type === 'relation' && e.id === config.relationId)!;
  relation.members!.splice(5, 1);
  assert.throws(() => buildTrail(config, gap, null), (error: unknown) => error instanceof TrailBuildError && error.checks.some(c => c.id === 'V2' && !c.passed));
  assert.throws(() => buildTrail({...config, relationVersion: config.relationVersion + 1}, overpass, null), /re-review/);
  assert.throws(() => buildTrail({...config, avoid: [{...config.avoid[0]!, minMeters: 1000}]}, overpass, null),
    (error: unknown) => error instanceof TrailBuildError && error.checks.some(c => c.id === 'V4' && !c.passed));
  assert.throws(() => buildTrail({...config, destination: {kind: 'point', label: 'x', latitude: 46.3, longitude: 14.3, maxMeters: 75}}, overpass, null),
    (error: unknown) => error instanceof TrailBuildError && error.checks.some(c => c.id === 'V3' && !c.passed));
  assert.throws(() => buildTrail(committed, overpass, null), /refetch elevation/);
  assert.ok(elevation);
  const lov = sources('lovrenska-jezera');
  const shifted = {...lov.elevation!, coordinates: lov.elevation!.coordinates.slice(1)};
  assert.throws(() => buildTrail(lov.config, lov.overpass, shifted), /refetch elevation/);
  const spiky = clone(lov.elevation!); spiky.elevations[100] = spiky.elevations[100]! + 80;
  assert.throws(() => buildTrail(lov.config, lov.overpass, spiky), (error: unknown) => error instanceof TrailBuildError && error.checks.some(c => c.id === 'V9' && !c.passed));
});

test('F6: registry covers only routes with confirmed trails; Ojstrica and Piramida stay unverified', () => {
  assert.deepEqual(Object.keys(VERIFIED_TRAILS).sort(), ['lovrenska-jezera', 'storzic']);
  assert.equal(verifiedTrail('ojstrica'), null);
  assert.equal(verifiedTrail('piramida'), null);
  assert.equal(verifiedTrail(undefined), null);
  for (const trail of Object.values(VERIFIED_TRAILS)) {
    assert.ok(VerifiedTrailSchema.safeParse(trail).success);
    assert.ok(homeRoutes.some(route => route.id === trail.routeId));
    assert.equal(trail.provenance.attribution, '© OpenStreetMap contributors');
    assert.ok(trail.checks.every(c => c.passed));
  }
});

test('UI5 AC6: Storžič has verified heights from GURS: the summit within 15 m and the ascent within 20 % of the published figures', () => {
  const trail = verifiedTrail('storzic')!, published = homeRoutes.find(route => route.id === 'storzic')!;
  assert.ok(trail.elevation.status === 'verified' && trail.elevation.dataset.startsWith('GURS') && trail.elevation.licence.name === 'CC BY 4.0');
  assert.deepEqual(trail.stats, {distanceMeters: 3539, ascentMeters: 1010, descentMeters: 0, minElevationMeters: 1115, maxElevationMeters: 2130});
  assert.ok(Math.abs(trail.stats.maxElevationMeters! - published.summitMeters!) <= 15);
  assert.ok(Math.abs(trail.stats.ascentMeters! - published.ascentMeters!) / published.ascentMeters! <= 0.2);
  assert.deepEqual(trail.checks.map(check => check.id).sort(), ['V1', 'V2', 'V3', 'V4', 'V5', 'V6', 'V8', 'V9']);
  // No duration is stored with a trail.
  assert.equal(VerifiedTrailSchema.safeParse({...trail, stats: {...trail.stats, durationSeconds: 1}}).success, false);
});

test('F6 D14: a trail whose heights are pending carries no elevation, ascent or profile', () => {
  const {config, overpass} = sources('storzic');
  const {trail} = buildTrail({...config, elevation: {status: 'pending', reason: 'test'}}, overpass, null);
  assert.ok(trail.geometry.coordinates.every(c => c[2] === null));
  assert.deepEqual([trail.stats.ascentMeters, trail.stats.descentMeters, trail.stats.maxElevationMeters, trail.profile], [null, null, null, null]);
  assert.equal(VerifiedTrailSchema.safeParse({...trail, stats: {...trail.stats, ascentMeters: 1015}}).success, false);
});

test('F6: Lovrenška is trimmed to the published trailhead and has verified elevation within the approved bounds', () => {
  const trail = verifiedTrail('lovrenska-jezera')!;
  const published = homeRoutes.find(route => route.id === 'lovrenska-jezera')!;
  assert.equal(trail.trimmedStartMeters, 504);
  assert.ok(Math.abs(trail.stats.distanceMeters - published.distanceMeters!) / published.distanceMeters! <= 0.15);
  assert.ok(Math.abs(trail.stats.ascentMeters! - published.ascentMeters!) / published.ascentMeters! <= 0.2);
  assert.equal(trail.elevation.status, 'verified');
  assert.ok(trail.profile!.length <= 200 && trail.profile![0]![0] === 0);
  assert.ok(trail.geometry.coordinates.every(c => typeof c[2] === 'number'));
  assert.deepEqual(trail.keyPoints.map(p => p.label), ['Vrelenk', 'Planinka']);
});
