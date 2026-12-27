import {test} from 'node:test';
import assert from 'node:assert/strict';
import {HikerProfileSchema, buildProfile, readProfile, emptyAnswers, answersOf, newPlanDefaults,
  AREA_VIEWS, offeredAreas, startingArea, lengthBand, listedPhotoRoute, rankReasons, rankRoutes,
  homeRoutes, HOME_REGIONS, HIKING_AREAS, HOME_REGION_LABELS, HIKING_AREA_LABELS,
  computeSchedule, scheduleFingerprint, ROUTE_PROFILE_TAGS, SelectedRouteSnapshotSchema, type HikerAnswers, type RankedRoute} from '../src';

const NOW = new Date('2026-12-06T10:00:00.000Z');
const answers = (over: Partial<HikerAnswers> = {}): HikerAnswers => ({...emptyAnswers(), ...over});
const ids = (list: RankedRoute[]) => list.map(item => item.route.id);
const photos = homeRoutes.map(listedPhotoRoute);

test('profile schema: strict write shape, enums, unique max-3 areas', () => {
  const profile = buildProfile(answers({preferredAreas: ['julijske-alpe'], experience: 'regular', pace: 'brisk', hikeLength: 'half-day'}), 'completed', NOW);
  assert.deepEqual(profile, {schemaVersion: 1, onboarding: {status: 'completed', version: 1, at: NOW.toISOString()},
    homeRegion: null, preferredAreas: ['julijske-alpe'], experience: 'regular', pace: 'brisk', hikeLength: 'half-day', updatedAt: NOW.toISOString()});
  assert.throws(() => buildProfile(answers({preferredAreas: ['karavanke', 'karavanke']}), 'completed', NOW));
  assert.throws(() => buildProfile(answers({preferredAreas: ['karavanke', 'julijske-alpe', 'pohorje-kozjak', 'severovzhod']}), 'completed', NOW));
  assert.equal(HikerProfileSchema.safeParse({...profile, extra: 1}).success, false);
  assert.equal(HikerProfileSchema.safeParse({...profile, homeRegion: 'ljubljana'}).success, false);
  assert.equal(HikerProfileSchema.safeParse({...profile, pace: 'fast'}).success, false);
});

test('onboarding status never regresses from completed, and keeps its original timestamp', () => {
  const done = buildProfile(emptyAnswers(), 'completed', NOW);
  const later = buildProfile(answers({pace: 'relaxed'}), 'skipped', new Date('2026-12-07T10:00:00Z'), done);
  assert.equal(later.onboarding.status, 'completed');
  assert.equal(later.onboarding.at, NOW.toISOString());
  assert.equal(later.updatedAt, '2026-12-07T10:00:00.000Z');
  const skipped = buildProfile(emptyAnswers(), 'skipped', NOW);
  assert.equal(buildProfile(emptyAnswers(), 'completed', new Date('2026-12-08T00:00:00Z'), skipped).onboarding.status, 'completed');
});

test('tolerant read: unknown values become "not told", broken onboarding counts as skipped, never throws', () => {
  assert.equal(readProfile(null), null);
  assert.equal(readProfile('x'), null);
  assert.equal(readProfile([]), null);
  const odd = readProfile({homeRegion: 'mars', preferredAreas: ['karavanke', 'unknown', 'karavanke', 'julijske-alpe', 'severovzhod', 'pohorje-kozjak'],
    experience: 'guru', pace: 'brisk', hikeLength: 7, onboarding: {status: 'future'}, updatedAt: 'nope'});
  assert.ok(odd);
  assert.equal(odd.homeRegion, null);
  assert.deepEqual(odd.preferredAreas, ['karavanke', 'julijske-alpe', 'severovzhod']);
  assert.equal(odd.experience, null);
  assert.equal(odd.pace, 'brisk');
  assert.equal(odd.hikeLength, null);
  assert.equal(odd.onboarding.status, 'skipped');
  assert.equal(HikerProfileSchema.safeParse(odd).success, true, 'the tolerant result is itself a valid profile');
  const good = buildProfile(answers({experience: 'beginner'}), 'completed', NOW);
  assert.deepEqual(readProfile(good), good);
});

test('answers helpers and labels', () => {
  assert.deepEqual(answersOf(null), emptyAnswers());
  assert.equal(HOME_REGIONS.length, 12);
  for (const region of HOME_REGIONS) assert.ok(HOME_REGION_LABELS[region]);
  for (const area of HIKING_AREAS) assert.ok(HIKING_AREA_LABELS[area].name);
});

test('UI7 AC5: a profile with a home region is still read, and the region is neither used nor written again', () => {
  for (const homeRegion of ['gorenjska', 'outside-slovenia']) {
    const old = {...buildProfile(answers({pace: 'brisk', preferredAreas: ['karavanke']}), 'completed', NOW), homeRegion};
    assert.equal(HikerProfileSchema.safeParse(old).success, true, 'a copy on the phone from an earlier version is valid');
    const read = readProfile(old)!;
    assert.deepEqual([read.homeRegion, read.pace, read.preferredAreas], [null, 'brisk', ['karavanke']]);
    assert.equal('homeRegion' in answersOf(read), false);
    assert.equal(buildProfile(answersOf(read), 'completed', NOW, read).homeRegion, null);
  }
});

test('UI7 AC6/AC8: areas with routes are offered, an area answered earlier stays, and one area sets the first view of a map', () => {
  assert.deepEqual(offeredAreas([]), ['julijske-alpe', 'kamnisko-savinjske-alpe', 'pohorje-kozjak']);
  assert.deepEqual(offeredAreas(['severovzhod']), ['julijske-alpe', 'kamnisko-savinjske-alpe', 'pohorje-kozjak', 'severovzhod']);
  assert.equal(startingArea(['pohorje-kozjak']), AREA_VIEWS['pohorje-kozjak']);
  for (const chosen of [[], ['severovzhod'], ['pohorje-kozjak', 'julijske-alpe']] as const) assert.equal(startingArea(chosen), null);
});

test('D4 snapshot: new plans inherit the profile pace and experience; no profile means Standard', () => {
  assert.deepEqual(newPlanDefaults(null), {pace: 'standard', experience: null});
  assert.deepEqual(newPlanDefaults(buildProfile(answers({pace: 'brisk', experience: 'beginner'}), 'completed', NOW)), {pace: 'brisk', experience: 'beginner'});
  assert.deepEqual(newPlanDefaults(buildProfile(answers({pace: null}), 'skipped', NOW)), {pace: 'standard', experience: null});
});

test('a stored plan pace is independent of the profile: schedule and fingerprint use only the plan value', () => {
  const route = SelectedRouteSnapshotSchema.parse({fingerprint: 'a'.repeat(28), geometryOrigin: 'ors', publishedRouteId: null, matchStatus: 'not_applicable',
    waypoints: [{latitude: 46.3, longitude: 14.3, timeZone: 'Europe/Ljubljana'}, {latitude: 46.4, longitude: 14.4, timeZone: 'Europe/Ljubljana'}],
    legs: [{distanceMeters: 1000, durationSeconds: 3600}],
    stats: {distanceMeters: 1000, elevationGainMeters: 10, providerDurationSeconds: 3600, statsSource: 'ors'}, stops: []});
  const legacy = {departureDateTime: '2026-12-10T08:00:00+01:00', pace: null};
  const explicitStandard = {...legacy, pace: 'standard' as const};
  // computeSchedule has no profile input at all; a legacy plan (null) and explicit Standard are identical.
  assert.equal(scheduleFingerprint(route, legacy), scheduleFingerprint(route, explicitStandard));
  const a = computeSchedule(route, legacy), b = computeSchedule(route, explicitStandard);
  assert.equal(a.status, 'available'); assert.deepEqual(a, b);
});

test('length bands use the time on the card, the upper bound of a range, and stay unknown without a time', () => {
  const band = (walkingSeconds: number | null, walkingUpperSeconds: number | null = null) => lengthBand({walkingSeconds, walkingUpperSeconds});
  assert.equal(band(900, 1800), 'short');
  assert.equal(band(7199), 'short');
  assert.equal(band(7200), 'half-day');
  assert.equal(band(5 * 3600), 'half-day', '"nad 5 h" starts above five hours');
  assert.equal(band(5 * 3600 + 1), 'full-day');
  assert.equal(band(3600, 7200), 'half-day');
  assert.equal(band(null), null);
});

test('ranking: an empty profile keeps the editorial order and gives no reasons', () => {
  const ranked = rankRoutes(photos, emptyAnswers());
  assert.deepEqual(ids(ranked), homeRoutes.map(route => route.id));
  assert.ok(ranked.every(item => !item.demoted && item.reasons.length === 0));
});

test('ranking: area and length reasons reorder real routes without hiding any', () => {
  const ranked = rankRoutes(photos, answers({preferredAreas: ['julijske-alpe'], hikeLength: 'short'}));
  assert.deepEqual(ids(ranked), ['ojstrica', 'piramida', 'lovrenska-jezera', 'storzic']);
  assert.deepEqual(ranked[0]!.reasons, [{kind: 'area', label: 'Tvoje območje: Julijske Alpe'}, {kind: 'length', label: 'Krajši pohod, kot želiš'}]);
  assert.deepEqual(ranked[3]!.reasons, []);
});

test('ranking: beginners see sourced-demanding routes last and unknown difficulty is never "easy"', () => {
  const ranked = rankRoutes(photos, answers({experience: 'beginner'}));
  assert.equal(ranked.at(-1)!.route.id, 'storzic');
  assert.equal(ranked.at(-1)!.demoted, true);
  const ojstrica = ranked.find(item => item.route.id === 'ojstrica')!;
  assert.equal(ojstrica.route.level, 'unknown');
  assert.deepEqual(ojstrica.reasons, []);
  assert.equal(ojstrica.demoted, false);
  assert.deepEqual(ranked.find(item => item.route.id === 'lovrenska-jezera')!.reasons.map(reason => reason.kind), ['easy']);
  // Even a strong area match does not lift a demanding route above others for a beginner.
  const area = rankRoutes(photos, answers({experience: 'beginner', preferredAreas: ['kamnisko-savinjske-alpe']}));
  assert.equal(area.at(-1)!.route.id, 'storzic');
  assert.equal(area.at(-1)!.reasons[0]!.kind, 'area');
});

test('ranking: regular hikers only demote very demanding routes; experienced hikers are not adjusted', () => {
  const route = {...photos[1]!, id: 'x', level: 'very-demanding' as const};
  assert.equal(rankReasons(route, answers({experience: 'regular'})).demoted, true);
  assert.equal(rankReasons(photos[1]!, answers({experience: 'regular'})).demoted, false);
  assert.equal(rankReasons(route, answers({experience: 'experienced'})).demoted, false);
});

test('ranking: a route without tags gets no area reason; the published record shape is unchanged', () => {
  const untagged = listedPhotoRoute({...homeRoutes[0]!, id: 'not-tagged'});
  assert.deepEqual(rankReasons(untagged, answers({preferredAreas: ['pohorje-kozjak']})).reasons, []);
  assert.ok(homeRoutes.every(route => ROUTE_PROFILE_TAGS[route.id]), 'every editorial route has a (possibly empty) tag entry');
  assert.ok(homeRoutes.every(route => !('homeRegion' in route) && !('areas' in route)), 'the published record shape is unchanged');
});
