import {test} from 'node:test';
import assert from 'node:assert/strict';
import {HikerProfileSchema, buildProfile, readProfile, emptyAnswers, answersOf, hasAnyAnswer, newPlanDefaults,
  placeSearchFocus, rankHomeRoutes, recommendationReasons, publishedLengthBand, anyRecommendationMatch, routesInHomeRegion,
  homeRoutes, homeAnswerLabel, HOME_REGIONS, HOME_REGION_CENTRES, HIKING_AREAS, HOME_REGION_LABELS, HIKING_AREA_LABELS,
  computeSchedule, scheduleFingerprint, ROUTE_PROFILE_TAGS, SelectedRouteSnapshotSchema, type HikerAnswers, type HomeRoute} from '../src';

const NOW = new Date('2026-12-06T10:00:00.000Z');
const answers = (over: Partial<HikerAnswers> = {}): HikerAnswers => ({...emptyAnswers(), ...over});
const ids = (list: {route: HomeRoute}[]) => list.map(item => item.route.id);

test('profile schema: strict write shape, enums, unique max-3 areas, outside-Slovenia home answer', () => {
  const profile = buildProfile(answers({homeRegion: 'gorenjska', preferredAreas: ['julijske-alpe'], experience: 'regular', pace: 'brisk', hikeLength: 'half-day'}), 'completed', NOW);
  assert.deepEqual(profile, {schemaVersion: 1, onboarding: {status: 'completed', version: 1, at: NOW.toISOString()},
    homeRegion: 'gorenjska', preferredAreas: ['julijske-alpe'], experience: 'regular', pace: 'brisk', hikeLength: 'half-day', updatedAt: NOW.toISOString()});
  assert.equal(buildProfile(answers({homeRegion: 'outside-slovenia'}), 'skipped', NOW).homeRegion, 'outside-slovenia');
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

test('answers helpers', () => {
  assert.deepEqual(answersOf(null), emptyAnswers());
  assert.equal(hasAnyAnswer(emptyAnswers()), false);
  assert.equal(hasAnyAnswer(answers({hikeLength: 'short'})), true);
  assert.equal(homeAnswerLabel('outside-slovenia'), 'Zunaj Slovenije');
  assert.equal(homeAnswerLabel(null), null);
  assert.equal(HOME_REGIONS.length, 12);
  for (const region of HOME_REGIONS) { assert.ok(HOME_REGION_LABELS[region]); assert.ok(HOME_REGION_CENTRES[region].latitude > 45.4); }
  for (const area of HIKING_AREAS) assert.ok(HIKING_AREA_LABELS[area].name);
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

test('published length bands use the upper bound of a range', () => {
  assert.equal(publishedLengthBand({durationSeconds: 900, durationUpperSeconds: 1800}), 'short');
  assert.equal(publishedLengthBand({durationSeconds: 7199}), 'short');
  assert.equal(publishedLengthBand({durationSeconds: 7200}), 'half-day');
  assert.equal(publishedLengthBand({durationSeconds: 5 * 3600}), 'full-day');
  assert.equal(publishedLengthBand({durationSeconds: 3600, durationUpperSeconds: 7200}), 'half-day');
});

test('ranking: an empty profile keeps the editorial order and gives no reasons', () => {
  const ranked = rankHomeRoutes(homeRoutes, emptyAnswers());
  assert.deepEqual(ids(ranked), homeRoutes.map(route => route.id));
  assert.equal(anyRecommendationMatch(ranked), false);
  assert.ok(ranked.every(item => !item.demoted));
});

test('ranking: area, home region and length reasons reorder real routes without hiding any', () => {
  const ranked = rankHomeRoutes(homeRoutes, answers({homeRegion: 'gorenjska', preferredAreas: ['julijske-alpe'], hikeLength: 'short'}));
  assert.equal(ranked.length, homeRoutes.length);
  assert.deepEqual(ids(ranked), ['ojstrica', 'storzic', 'piramida', 'lovrenska-jezera']);
  assert.deepEqual(ranked[0]!.reasons.map(reason => reason.kind), ['area', 'home', 'length']);
  assert.match(ranked[0]!.reasons[1]!.label, /Gorenjska/);
  assert.deepEqual(ranked[3]!.reasons, []);
});

test('ranking: beginners see sourced-demanding routes last and unknown difficulty is never "easy"', () => {
  const ranked = rankHomeRoutes(homeRoutes, answers({experience: 'beginner'}));
  assert.equal(ranked.at(-1)!.route.id, 'storzic');
  assert.equal(ranked.at(-1)!.demoted, true);
  const ojstrica = ranked.find(item => item.route.id === 'ojstrica')!;
  assert.equal(ojstrica.route.difficulty.level, 'unknown');
  assert.deepEqual(ojstrica.reasons, []);
  assert.equal(ojstrica.demoted, false);
  assert.deepEqual(ranked.find(item => item.route.id === 'lovrenska-jezera')!.reasons.map(reason => reason.kind), ['easy']);
  // Even a strong area match does not lift a demanding route above others for a beginner.
  const area = rankHomeRoutes(homeRoutes, answers({experience: 'beginner', preferredAreas: ['kamnisko-savinjske-alpe']}));
  assert.equal(area.at(-1)!.route.id, 'storzic');
  assert.equal(area.at(-1)!.reasons[0]!.kind, 'area');
});

test('ranking: regular hikers only demote very demanding routes; experienced hikers are not adjusted', () => {
  const route = {...homeRoutes[1]!, id: 'x', difficulty: {level: 'very-demanding' as const, classification: 'zelo zahtevna', sourceUrl: 'https://example.org'}};
  assert.equal(recommendationReasons(route, answers({experience: 'regular'})).demoted, true);
  assert.equal(recommendationReasons(homeRoutes[1]!, answers({experience: 'regular'})).demoted, false);
  assert.equal(recommendationReasons(route, answers({experience: 'experienced'})).demoted, false);
});

test('ranking: abroad home answer and untagged routes never produce a region reason', () => {
  const ranked = rankHomeRoutes(homeRoutes, answers({homeRegion: 'outside-slovenia'}));
  assert.deepEqual(ids(ranked), homeRoutes.map(route => route.id));
  const untagged = {...homeRoutes[0]!, id: 'not-tagged'};
  assert.deepEqual(recommendationReasons(untagged, answers({homeRegion: 'podravska', preferredAreas: ['pohorje-kozjak']})).reasons, []);
  assert.ok(homeRoutes.every(route => ROUTE_PROFILE_TAGS[route.id]), 'every editorial route has a (possibly empty) tag entry');
  assert.ok(homeRoutes.every(route => !('homeRegion' in route) && !('areas' in route)), 'the published record shape is unchanged');
});

test('home region routes: matches only tagged routes; a region without routes is empty (general fallback is the UI rule)', () => {
  assert.deepEqual(routesInHomeRegion(homeRoutes, 'podravska').map(route => route.id), ['lovrenska-jezera', 'piramida']);
  assert.deepEqual(routesInHomeRegion(homeRoutes, 'pomurska'), []);
});

test('search focus: home region only while nothing more relevant is known', () => {
  const initial = {latitude: 46.15, longitude: 14.8};
  const moved = {latitude: 46.4, longitude: 13.9};
  assert.deepEqual(placeSearchFocus(initial, initial, 'pomurska'), {latitude: HOME_REGION_CENTRES.pomurska.latitude, longitude: HOME_REGION_CENTRES.pomurska.longitude});
  assert.deepEqual(placeSearchFocus(moved, initial, 'pomurska'), moved);
  // A native nudge of the initial region still counts as untouched; a small real pan (≥ 0.02°) does not.
  assert.equal(placeSearchFocus({latitude: 46.151, longitude: 14.799}, initial, 'gorenjska').latitude, HOME_REGION_CENTRES.gorenjska.latitude);
  assert.deepEqual(placeSearchFocus({latitude: 46.2, longitude: 14.8}, initial, 'gorenjska'), {latitude: 46.2, longitude: 14.8});
  assert.deepEqual(placeSearchFocus(initial, initial, null), initial);
  assert.deepEqual(placeSearchFocus(initial, initial, 'outside-slovenia'), initial);
});
