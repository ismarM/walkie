import assert from 'node:assert/strict';
import { test } from 'node:test';
import { z } from 'zod';
import {
  ApiErrorSchema, PreparationContextSchema, PreparationDto, PreparationNoticeCodeSchema,
  PreparationPoiSchema, PreparationPreferencesSchema, PreparationRequestSchema,
  PreparationResponseSchema, PreparationSuggestionsJsonSchema, PreparationSuggestionsSchema,
  type PreparationContext, type PreparationRequest, type PreparationResponse,
  type PreparationSuggestions,
} from '../src';

// Synthetic fixtures only: no real route, forecast, POI or model output.
const request: PreparationRequest = {
  schemaVersion: 1, requestId: 'preparation_1',
  hike: {start: {latitude: 46.53, longitude: 15.6}, end: {latitude: 46.52, longitude: 15.59}, date: '2026-11-12'},
  preferences: {experience: null, availableMinutes: null},
};
const suggestions: PreparationSuggestions = {
  summary: 'Pripravite se na predvideni čas hoje.',
  equipment: [{item: 'Oblačila', reason: 'Preverite uradno vremensko napoved.'}],
  tips: ['Dodajte čas za odmore.'], weatherConsiderations: [], poiSuggestions: [], warnings: [],
  limitations: ['Ta odgovor ne ocenjuje trenutnega stanja poti.'],
};
const context: PreparationContext = {
  hike: request.hike, preferences: request.preferences,
  route: {distanceMeters: 5200, durationSeconds: 7200, elevationGainMeters: null},
  weather: {status: 'unavailable', samples: []},
  pointsOfInterest: {status: 'unavailable', items: [], omittedCount: 0},
};
const response: PreparationResponse = {
  schemaVersion: 1, requestId: request.requestId, source: 'mock', context, suggestions,
  noticeCodes: ['WEATHER_UNAVAILABLE', 'POIS_UNAVAILABLE', 'ELEVATION_UNAVAILABLE'],
};
const sample = {latitude: 46.53, longitude: 15.6, date: '2026-11-12', temperatureC: 8, precipitationProbability: 30, windSpeedKmh: 12};
const poi = {id: 'osm-node-123', name: 'Sintetična razgledna točka', type: 'viewpoint' as const};
const availableContext: PreparationContext = {
  ...context, route: {...context.route, elevationGainMeters: 0},
  weather: {status: 'available', samples: [sample]},
  pointsOfInterest: {status: 'available', items: [poi], omittedCount: 0},
};
const availableResponse: PreparationResponse = {
  ...response, context: availableContext, noticeCodes: [],
  suggestions: {...suggestions, weatherConsiderations: ['Preverite napoved.'],
    poiSuggestions: [{poiId: poi.id, suggestion: 'Razmislite o odmoru, če razmere to dopuščajo.'}]},
};
function rejects(schema: z.ZodType, values: unknown[]) {
  for (const value of values) assert.equal(schema.safeParse(value).success, false, JSON.stringify(value));
}
function without(value: object, key: string) {
  return Object.fromEntries(Object.entries(value).filter(([name]) => name !== key));
}

test('T1 required nullable preferences accept all approved enums and minute boundaries without defaults', () => {
  for (const experience of [null, 'beginner', 'regular', 'experienced']) {
    for (const availableMinutes of [null, 1, 1440]) {
      assert.deepEqual(PreparationPreferencesSchema.parse({experience, availableMinutes}), {experience, availableMinutes});
    }
  }
  rejects(PreparationPreferencesSchema, [undefined, {}, {experience: null}, {availableMinutes: null},
    {...request.preferences, experience: 'expert'}, {...request.preferences, extra: true},
    ...[0, 1441, 1.5, '180', NaN, Infinity].map(availableMinutes => ({experience: null, availableMinutes}))]);
});

test('T1 request reuses planning rules, requires every field and rejects client facts/mode/source', () => {
  assert.deepEqual(PreparationRequestSchema.parse(request), request);
  for (const key of Object.keys(request)) rejects(PreparationRequestSchema, [without(request, key)]);
  rejects(PreparationRequestSchema, [null, [], {...request, schemaVersion: 2}, {...request, preferences: null},
    ...['route', 'weather', 'pointsOfInterest', 'source', 'mode', 'model'].map(key => ({...request, [key]: {}})),
    {...request, hike: {...request.hike, end: request.hike.start}},
    {...request, hike: {...request.hike, geometry: {}}}]);
  for (const requestId of ['', 'x'.repeat(65), 'a b', 'č', 'a\n', 1]) rejects(PreparationRequestSchema, [{...request, requestId}]);
  for (const requestId of ['a', 'AZaz09_-', 'a'.repeat(64)]) assert.ok(PreparationRequestSchema.safeParse({...request, requestId}).success);
  for (const date of ['2026-02-29', '2100-02-29', '2026-04-31', '2026-1-01']) rejects(PreparationRequestSchema, [{...request, hike: {...request.hike, date}}]);
  assert.ok(PreparationRequestSchema.safeParse({...request, hike: {...request.hike, date: '2028-02-29'}}).success);
  for (const field of ['start', 'end'] as const) {
    for (const key of ['latitude', 'longitude'] as const) {
      const limit = key === 'latitude' ? 90 : 180;
      for (const value of [-limit, limit]) assert.ok(PreparationRequestSchema.safeParse({...request, hike: {...request.hike, [field]: {...request.hike[field], [key]: value}}}).success);
      for (const value of [-limit - 1, limit + 1, NaN, Infinity, '46', null]) rejects(PreparationRequestSchema, [{...request, hike: {...request.hike, [field]: {...request.hike[field], [key]: value}}}]);
    }
    rejects(PreparationRequestSchema, [{...request, hike: {...request.hike, [field]: {...request.hike[field], extra: true}}}]);
  }
});

test('T1 context requires finite nonnegative statistics and explicit nullable elevation', () => {
  assert.deepEqual(PreparationContextSchema.parse(context), context);
  for (const key of Object.keys(context)) rejects(PreparationContextSchema, [without(context, key)]);
  for (const key of ['distanceMeters', 'durationSeconds', 'elevationGainMeters'] as const) {
    for (const value of [-1, NaN, Infinity, '1']) rejects(PreparationContextSchema, [{...context, route: {...context.route, [key]: value}}]);
    rejects(PreparationContextSchema, [{...context, route: without(context.route, key)}]);
    assert.ok(PreparationContextSchema.safeParse({...context, route: {...context.route, [key]: 0}}).success);
  }
  rejects(PreparationContextSchema, [{...context, route: {...context.route, geometry: {}}}]);
});

test('T1 forecasts enforce count, dates, unique coordinates, values and strict nested fields', () => {
  const check = (weather: unknown) => ({...context, weather});
  const three = [sample, {...sample, latitude: 46}, {...sample, latitude: 47}];
  for (const samples of [[sample], three]) assert.ok(PreparationContextSchema.safeParse(check({status: 'available', samples})).success);
  rejects(PreparationContextSchema, [check({status: 'available', samples: []}), check({status: 'available', samples: [...three, {...sample, latitude: 48}]}),
    check({status: 'available', samples: [sample, sample]}), check({status: 'unavailable', samples: [sample]}), check({status: 'unknown', samples: []}),
    check({status: 'unavailable', samples: [], extra: true})]);
  for (const patch of [{date: '2026-11-13'}, {temperatureC: null}, {temperatureC: Infinity}, {precipitationProbability: -1}, {precipitationProbability: 101}, {windSpeedKmh: -1}, {extra: true}, {latitude: 91}, {longitude: 181}]) {
    rejects(PreparationContextSchema, [check({status: 'available', samples: [{...sample, ...patch}]})]);
  }
  for (const key of Object.keys(sample)) rejects(PreparationContextSchema, [check({status: 'available', samples: [without(sample, key)]})]);
  for (const precipitationProbability of [0, 100]) assert.ok(PreparationContextSchema.safeParse(check({status: 'available', samples: [{...sample, precipitationProbability, temperatureC: -20, windSpeedKmh: 0}]})).success);
});

test('T1 POIs enforce IDs, names, categories, counts, unique subset and unavailable/empty distinction', () => {
  for (const type of ['mountain_hut', 'drinking_water', 'shelter', 'viewpoint']) assert.ok(PreparationPoiSchema.safeParse({...poi, type}).success);
  for (const id of ['osm-node-1', 'osm-way-1', 'osm-relation-1', `osm-node-${'1'.repeat(71)}`]) assert.ok(PreparationPoiSchema.safeParse({...poi, id}).success);
  for (const id of ['osm-node-0', 'osm-node-01', 'node-1', 'osm-area-1', 'osm-node--1', `osm-node-${'1'.repeat(72)}`]) rejects(PreparationPoiSchema, [{...poi, id}]);
  for (const name of ['', ' \n\t', 'a'.repeat(121)]) rejects(PreparationPoiSchema, [{...poi, name}]);
  assert.ok(PreparationPoiSchema.safeParse({...poi, name: 'a'.repeat(120)}).success);
  rejects(PreparationPoiSchema, [{...poi, type: 'hut'}, {...poi, latitude: 46}]);
  for (const key of Object.keys(poi)) rejects(PreparationPoiSchema, [without(poi, key)]);
  const items = Array.from({length: 10}, (_, i) => ({...poi, id: `osm-node-${i + 1}`}));
  const check = (pointsOfInterest: unknown) => ({...context, pointsOfInterest});
  for (const omittedCount of [0, 990]) assert.ok(PreparationContextSchema.safeParse(check({status: 'available', items, omittedCount})).success);
  assert.ok(PreparationContextSchema.safeParse(check({status: 'available', items: [], omittedCount: 0})).success);
  rejects(PreparationContextSchema, [check({status: 'available', items: [...items, {...poi, id: 'osm-node-11'}], omittedCount: 0}),
    check({status: 'available', items: [poi, poi], omittedCount: 0}), check({status: 'available', items: [poi], omittedCount: 1}),
    ...[-1, 0.5, 991, 1001, '1'].map(omittedCount => check({status: 'available', items, omittedCount})),
    check({status: 'unavailable', items: [poi], omittedCount: 0}), check({status: 'unavailable', items: [], omittedCount: 1})]);
});

const textCases = [
  ['summary', 480], ['item', 80], ['reason', 200], ['tips', 240],
  ['weatherConsiderations', 240], ['suggestion', 240], ['warnings', 240], ['limitations', 240],
] as const;
function withText(field: typeof textCases[number][0], value: unknown) {
  if (field === 'item' || field === 'reason') return {...suggestions, equipment: [{...suggestions.equipment[0], [field]: value}]};
  if (field === 'suggestion') return {...suggestions, poiSuggestions: [{poiId: poi.id, suggestion: value}]};
  if (field === 'summary') return {...suggestions, summary: value};
  return {...suggestions, [field]: [value]};
}
for (const [field, max] of textCases) {
  test(`T4 ${field} text accepts 1/${max}, preserves text and rejects blank/wrong/oversized values`, () => {
    for (const value of ['a', 'a'.repeat(max), ' ž ']) assert.ok(PreparationSuggestionsSchema.safeParse(withText(field, value)).success);
    for (const value of ['', ' \t\n', 'a'.repeat(max + 1), null, 1, {}, []]) rejects(PreparationSuggestionsSchema, [withText(field, value)]);
  });
}
for (const [field, min, max, item] of [
  ['equipment', 1, 8, suggestions.equipment[0]], ['tips', 1, 5, 'Nasvet.'],
  ['weatherConsiderations', 0, 3, 'Napoved.'], ['poiSuggestions', 0, 3, {poiId: poi.id, suggestion: 'Odmor.'}],
  ['warnings', 0, 3, 'Opozorilo.'], ['limitations', 1, 4, 'Omejitev.'],
] as const) {
  test(`T4 ${field} array accepts ${min}/${max} and rejects wrong counts/types`, () => {
    for (const count of [min, max]) assert.ok(PreparationSuggestionsSchema.safeParse({...suggestions, [field]: Array.from({length: count}, () => item)}).success);
    rejects(PreparationSuggestionsSchema, [{...suggestions, [field]: Array.from({length: max + 1}, () => item)}, {...suggestions, [field]: null}, {...suggestions, [field]: 'list'}]);
    if (min > 0) rejects(PreparationSuggestionsSchema, [{...suggestions, [field]: []}]);
  });
}

test('T4 all suggestion fields and nested fields required; no extras or provenance in model content', () => {
  for (const key of Object.keys(suggestions)) rejects(PreparationSuggestionsSchema, [without(suggestions, key)]);
  rejects(PreparationSuggestionsSchema, [null, [], 'text', 1, {...suggestions, source: 'mock'}, {...suggestions, route: {}},
    {...suggestions, equipment: [{item: 'Oblačila'}]}, {...suggestions, equipment: [{reason: 'Razlog.'}]},
    {...suggestions, equipment: [{...suggestions.equipment[0], url: 'https://example.com'}]},
    {...suggestions, poiSuggestions: [{poiId: poi.id}]}, {...suggestions, poiSuggestions: [{suggestion: 'Odmor.'}]},
    {...suggestions, poiSuggestions: [{poiId: 'osm-node-0', suggestion: 'Odmor.'}]},
    {...suggestions, poiSuggestions: [{poiId: poi.id, suggestion: 'Odmor.', name: 'Invented'}]}]);
});

test('T4 DTO factories create equivalent class instances, clone input and serialize only validated suggestions', () => {
  for (const value of [suggestions, availableResponse.suggestions]) {
    const original = structuredClone(value);
    const dto = PreparationDto.fromUnknown(original);
    const jsonDto = PreparationDto.fromJson(JSON.stringify(value));
    assert.ok(dto instanceof PreparationDto);
    assert.ok(jsonDto instanceof PreparationDto);
    assert.deepEqual(dto.suggestions, value);
    assert.deepEqual(jsonDto.suggestions, value);
    assert.deepEqual(dto.toJSON(), value);
    assert.deepEqual(JSON.parse(JSON.stringify(dto)), value);
    original.equipment[0].item = 'Sprememba';
    assert.deepEqual(dto.suggestions, value);
  }
});

test('T4 DTO rejects malformed/fenced JSON, primitives, missing/extra fields and invalid suggestions', () => {
  for (const json of ['', '{', '```json\n{}\n```', `${JSON.stringify(suggestions)} trailing`]) assert.throws(() => PreparationDto.fromJson(json), SyntaxError);
  for (const value of [null, [], 'text', 1, {}, {...suggestions, summary: ' '}, {...suggestions, source: 'mistral'}]) {
    assert.throws(() => PreparationDto.fromUnknown(value), z.ZodError);
    assert.throws(() => PreparationDto.fromJson(JSON.stringify(value)), z.ZodError);
  }
  assert.throws(() => PreparationDto.fromUnknown(response), z.ZodError);
});

test('T4 structural JSON Schema keeps runtime bounds, required properties and strict nested objects', () => {
  // Zod omits custom refinements; compare all structural keywords against runtime export.
  assert.deepEqual(PreparationSuggestionsJsonSchema, z.toJSONSchema(PreparationSuggestionsSchema));
  const schema = PreparationSuggestionsJsonSchema;
  assert.equal(schema.type, 'object');
  assert.equal(schema.additionalProperties, false);
  assert.deepEqual(schema.required, ['summary', 'equipment', 'tips', 'weatherConsiderations', 'poiSuggestions', 'warnings', 'limitations']);
  const summary = schema.properties?.summary;
  const equipment = schema.properties?.equipment;
  assert.ok(summary && typeof summary === 'object');
  assert.ok(equipment && typeof equipment === 'object');
  assert.equal(summary.maxLength, 480);
  assert.equal(equipment.minItems, 1);
  assert.equal(equipment.maxItems, 8);
  for (const key of ['equipment', 'poiSuggestions']) {
    const array = schema.properties?.[key];
    assert.ok(array && typeof array === 'object');
    const item = array.items;
    assert.ok(item && typeof item === 'object' && !Array.isArray(item));
    assert.equal(item.additionalProperties, false);
    assert.deepEqual(item.required, key === 'equipment' ? ['item', 'reason'] : ['poiId', 'suggestion']);
  }
  assert.equal(PreparationSuggestionsSchema.safeParse({...suggestions, summary: ' '}).success, false);
});

test('T4 R2 envelope requires backend provenance and strict metadata/context', () => {
  for (const source of ['mock', 'mistral']) assert.ok(PreparationResponseSchema.safeParse({...response, source}).success);
  assert.deepEqual(PreparationResponseSchema.parse(availableResponse), availableResponse);
  for (const key of Object.keys(response)) rejects(PreparationResponseSchema, [without(response, key)]);
  rejects(PreparationResponseSchema, [{...response, source: 'other'}, {...response, source: null}, {...response, schemaVersion: 2},
    {...response, requestId: 'a b'}, {...response, model: 'test'}, {...response, context: {...context, extra: true}}]);
});

test('T5 envelope rejects unknown/duplicate POIs and unavailable-weather considerations without filtering', () => {
  rejects(PreparationResponseSchema, [
    {...availableResponse, suggestions: {...availableResponse.suggestions, poiSuggestions: [{poiId: 'osm-way-999', suggestion: 'Odmor.'}]}},
    {...availableResponse, suggestions: {...availableResponse.suggestions, poiSuggestions: [...availableResponse.suggestions.poiSuggestions, ...availableResponse.suggestions.poiSuggestions]}},
    {...response, suggestions: {...suggestions, poiSuggestions: availableResponse.suggestions.poiSuggestions}},
    {...response, suggestions: {...suggestions, weatherConsiderations: ['Napoved.']}},
  ]);
  // DTO validates model structure only; membership requires the full envelope/context.
  assert.ok(PreparationDto.fromUnknown(availableResponse.suggestions) instanceof PreparationDto);
});

test('T5 notices must exactly match context in enum order, with no duplicates or invented notices', () => {
  for (const noticeCodes of [[], [...response.noticeCodes].reverse(), [...response.noticeCodes, 'WEATHER_UNAVAILABLE'], ['UNKNOWN'], ['POIS_UNAVAILABLE']]) rejects(PreparationResponseSchema, [{...response, noticeCodes}]);
  const empty = {...availableContext, pointsOfInterest: {status: 'available', items: [], omittedCount: 0}};
  assert.ok(PreparationResponseSchema.safeParse({...response, context: empty, noticeCodes: ['NO_POIS_FOUND']}).success);
  const items = Array.from({length: 10}, (_, i) => ({...poi, id: `osm-node-${i + 1}`}));
  assert.ok(PreparationResponseSchema.safeParse({...response, context: {...availableContext, pointsOfInterest: {status: 'available', items, omittedCount: 990}}, noticeCodes: ['POIS_TRUNCATED']}).success);
  assert.deepEqual(PreparationNoticeCodeSchema.options, ['WEATHER_UNAVAILABLE', 'POIS_UNAVAILABLE', 'NO_POIS_FOUND', 'POIS_TRUNCATED', 'ELEVATION_UNAVAILABLE']);
});

test('T4 preparation error vocabulary extends existing shared error envelope', () => {
  for (const code of ['INVALID_REQUEST', 'ROUTE_NOT_FOUND', 'ROUTING_UNAVAILABLE', 'INTERNAL_ERROR', 'PREPARATION_RATE_LIMITED', 'PREPARATION_INVALID_RESPONSE', 'PREPARATION_UNAVAILABLE', 'PREPARATION_TIMEOUT']) {
    assert.ok(ApiErrorSchema.safeParse({error: {code, message: 'Safe message.'}}).success);
  }
  rejects(ApiErrorSchema, [{error: {code: 'UNKNOWN', message: 'message'}}]);
});
