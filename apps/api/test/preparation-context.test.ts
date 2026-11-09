import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createPreparationContext, MAX_CONTEXT_BYTES, PreparationSizeError, serializeBoundedJson } from '../src/preparation/context';
import { MAX_PROMPT_BYTES } from '../src/preparation/prompt';
import { deepFreeze, forecast, now, planningResult, poi, preparationRequest } from './preparation-fixtures';

test('T1 copies exact facts, explicit nulls and unavailable states without mutating the plan', () => {
  const request = preparationRequest(), plan = planningResult();
  const original = structuredClone(plan);
  deepFreeze(request); deepFreeze(plan);
  const context = createPreparationContext(request, plan, now);
  assert.deepEqual(context, {
    hike: {start: {latitude: 46.53, longitude: 15.60}, end: {latitude: 46.52, longitude: 15.59}, date: '2026-11-12'},
    route: {distanceMeters: 5200, durationSeconds: 7200, elevationGainMeters: null},
    weather: {status: 'unavailable', samples: []},
    pointsOfInterest: {status: 'unavailable', items: [], omittedCount: 0},
    preferences: {experience: null, availableMinutes: null},
  });
  context.hike.start.latitude = 45;
  assert.equal(request.hike.start.latitude, 46.53);
  assert.deepEqual(plan, original);
});

test('T1 preserves fractional/zero statistics and available elevation without deriving metadata', () => {
  const plan = planningResult();
  plan.route = {...plan.route, distanceMeters: 5200.25, durationSeconds: 0, elevationGainMeters: 312.75};
  assert.deepEqual(createPreparationContext(preparationRequest(), plan, now).route,
    {distanceMeters: 5200.25, durationSeconds: 0, elevationGainMeters: 312.75});
});

test('T1 retains one through three daily samples with exact coordinates, units and values', () => {
  for (const count of [1, 2, 3]) {
    const plan = planningResult();
    const samples = Array.from({length: count}, (_, i) => ({...forecast(), longitude: 15.60 + i * 0.01}));
    plan.weather = {status: 'available', samples};
    deepFreeze(plan);
    assert.deepEqual(createPreparationContext(preparationRequest(), plan, now).weather, {status: 'available', samples});
  }
});

test('T1 rejects malformed or inconsistent weather instead of fabricating unavailable data', () => {
  const badWeather = [
    {status: 'available', samples: []},
    {status: 'available', samples: Array.from({length: 4}, (_, i) => ({...forecast(), longitude: 15 + i}))},
    {status: 'available', samples: [forecast(), forecast()]},
    {status: 'available', samples: [{...forecast(), date: '2026-11-13'}]},
    {status: 'unavailable', samples: [forecast()]},
    ...[{temperatureC: null}, {windSpeedKmh: -1}, {precipitationProbability: -1}, {precipitationProbability: 101}]
      .map(change => ({status: 'available', samples: [{...forecast(), ...change}]})),
  ];
  for (const weather of badWeather) {
    assert.throws(() => createPreparationContext(preparationRequest(), {...planningResult(), weather}, now));
  }
});

test('T1 enforces Ljubljana forecast horizon including midnight; unsupported unavailable dates remain valid', () => {
  for (const [date, clock, available] of [
    ['2026-11-09', now, true], ['2026-11-15', now, true], ['2026-11-16', now, false],
    ['2026-11-09', new Date('2026-11-09T23:30:00Z'), false],
    ['2026-11-16', new Date('2026-11-09T23:30:00Z'), true],
  ] as const) {
    const request = preparationRequest(); request.hike.date = date;
    const plan = planningResult(); plan.weather = {status: 'available', samples: [{...forecast(), date}]};
    if (available) assert.equal(createPreparationContext(request, plan, clock).weather.status, 'available');
    else assert.throws(() => createPreparationContext(request, plan, clock), /horizon/);
    plan.weather = {status: 'unavailable', samples: []};
    assert.deepEqual(createPreparationContext(request, plan, clock).weather, {status: 'unavailable', samples: []});
  }
  assert.throws(() => createPreparationContext(preparationRequest(), planningResult(), new Date('invalid')));
});

test('T1 sorts a copy by ASCII ID, bounds 0/10/11/1000 POIs and reports exact omissions', () => {
  for (const count of [0, 10, 11, 1000]) {
    const plan = planningResult();
    plan.pointsOfInterest = {status: 'available', items: Array.from({length: count}, (_, i) => poi(count - i))};
    const original = structuredClone(plan); deepFreeze(plan);
    const projected = createPreparationContext(preparationRequest(), plan, now).pointsOfInterest;
    const expectedIds = count === 0 ? [] : count === 10 ? [1, 10, 2, 3, 4, 5, 6, 7, 8, 9]
      : count === 11 ? [1, 10, 11, 2, 3, 4, 5, 6, 7, 8] : [1, 10, 100, 1000, 101, 102, 103, 104, 105, 106];
    assert.deepEqual(projected, {status: 'available',
      items: expectedIds.map(id => ({id: `osm-node-${id}`, name: 'Koča', type: 'mountain_hut'})),
      omittedCount: Math.max(0, count - 10)});
    assert.deepEqual(plan, original);
  }
});

test('T1 distinguishes available empty and unavailable POIs across all enrichment availability pairs', () => {
  for (const weatherAvailable of [false, true]) for (const poisAvailable of [false, true]) {
    const plan = planningResult();
    if (weatherAvailable) plan.weather = {status: 'available', samples: [forecast()]};
    if (poisAvailable) plan.pointsOfInterest = {status: 'available', items: []};
    const context = createPreparationContext(preparationRequest(), plan, now);
    assert.equal(context.weather.status, weatherAvailable ? 'available' : 'unavailable');
    assert.deepEqual(context.pointsOfInterest, {status: poisAvailable ? 'available' : 'unavailable', items: [], omittedCount: 0});
  }
});

test('T1 preserves source names and shortens to 120 UTF-16 units without splitting pairs; blank category fallback', () => {
  const plan = planningResult();
  plan.pointsOfInterest = {status: 'available', items: [
    poi(1, '  Črna koča  '), poi(2, 'ž'.repeat(121)), poi(3, 'a'.repeat(119) + '🥾x'),
    poi(4, 'a'.repeat(118) + '🥾x'), {...poi(5, ' \t\n'), type: 'drinking_water'},
  ]};
  assert.deepEqual(createPreparationContext(preparationRequest(), plan, now).pointsOfInterest.items.map(item => item.name),
    ['  Črna koča  ', 'ž'.repeat(120), 'a'.repeat(119), 'a'.repeat(118) + '🥾', 'drinking water']);
});

test('T1 rejects duplicate/invalid IDs even outside subset, >1000 POIs and inconsistent unavailable POIs', () => {
  const valid = Array.from({length: 11}, (_, i) => poi(i + 1));
  for (const items of [[...valid, poi(11)], [...valid, {...poi(99), id: 'bad'}],
    [...valid, {...poi(99), id: `osm-node-${'1'.repeat(80)}`}], Array.from({length: 1001}, (_, i) => poi(i + 1))]) {
    assert.throws(() => createPreparationContext(preparationRequest(), {...planningResult(), pointsOfInterest: {status: 'available', items}}, now));
  }
  assert.throws(() => createPreparationContext(preparationRequest(), {...planningResult(), pointsOfInterest: {status: 'unavailable', items: [poi(1)]}}, now));
});

test('T1 rejects invalid requests and normalized planning results', () => {
  const request = preparationRequest(), plan = planningResult();
  for (const input of [null, {}, {...request, route: plan.route}, {...request, apiKey: 'synthetic-secret'},
    {...request, hike: {...request.hike, date: '2026-02-30'}},
    {...request, hike: {...request.hike, end: request.hike.start}},
    {...request, hike: {...request.hike, start: {latitude: 91, longitude: 15}}},
    ...[0, 1441, 1.5, '180'].map(availableMinutes => ({...request, preferences: {experience: null, availableMinutes}})),
    {...request, preferences: {experience: 'expert', availableMinutes: null}},
  ]) assert.throws(() => createPreparationContext(input, plan, now));
  for (const result of [null, {}, {...plan, route: {...plan.route, distanceMeters: -1}},
    {...plan, route: {...plan.route, durationSeconds: Infinity}},
    {...plan, route: {...plan.route, elevationGainMeters: NaN}},
    {...plan, route: {...plan.route, geometry: null}},
  ]) assert.throws(() => createPreparationContext(request, result, now));
});

test('T1 required nullable preferences retain all approved values and minute boundaries', () => {
  for (const experience of [null, 'beginner', 'regular', 'experienced']) for (const availableMinutes of [null, 1, 1440]) {
    const request = {...preparationRequest(), preferences: {experience, availableMinutes}};
    assert.deepEqual(createPreparationContext(request, planningResult(), now).preferences, {experience, availableMinutes});
  }
});

test('T1 byte guards accept exact 12/24 KiB boundaries, reject +1 and count UTF-8 diacritics', () => {
  for (const limit of [MAX_CONTEXT_BYTES, MAX_PROMPT_BYTES]) {
    // JSON quotes use two bytes; ž is two UTF-8 bytes, one UTF-16 code unit.
    const exact = 'ž'.repeat((limit - 2) / 2);
    assert.equal(Buffer.byteLength(serializeBoundedJson(exact, limit)), limit);
    assert.throws(() => serializeBoundedJson(exact + 'a', limit), PreparationSizeError);
  }
});

test('T1 maximal escaped POI names and three forecasts remain within the context byte budget', () => {
  const plan = planningResult();
  plan.pointsOfInterest = {status: 'available', items: Array.from({length: 10}, (_, i) => poi(i + 1, '\u0001'.repeat(120)))};
  // A control character is one UTF-16 unit but serializes to six UTF-8 bytes.
  // Two-byte characters alone also remain bounded in a normal maximal subset.
  const context = createPreparationContext(preparationRequest(), plan, now);
  assert.ok(Buffer.byteLength(JSON.stringify(context)) < MAX_CONTEXT_BYTES);
  plan.weather = {status: 'available', samples: Array.from({length: 3}, (_, i) => ({...forecast(), longitude: 15 + i}))};
  // The shared field bounds make 12 KiB unreachable for ordinary context strings;
  // the generic byte guard above exercises exact limits independently.
  assert.ok(Buffer.byteLength(JSON.stringify(createPreparationContext(preparationRequest(), plan, now))) <= MAX_CONTEXT_BYTES);
});
