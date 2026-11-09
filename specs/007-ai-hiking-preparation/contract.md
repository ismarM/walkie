# 007 preparation contract

Status: **Approved — functional contract approved on 2026-11-09.**
Exact Mistral schema compatibility is pending live preflight; offline contract/DTO
implementation does not depend on that check. Examples and code
blocks are design artifacts, not application implementation. This document
defines the approved 007 fields;
the existing planning endpoint and contracts remain unchanged.

## Approved revision R2 — Mistral with offline development, 2026-11-09

The user approved R2 on 2026-11-09, withdrawing the uncommitted R1 migration.
R2 restores the committed Mistral direction and replaces the all-implementation
live-preflight gate with separate offline and live gates. Specification 007 and
R2 are Approved; application implementation and real-provider acceptance remain
pending. Approval authorizes finalization and one documentation-only commit of
these six files on main, preserving unrelated changes; no push is authorized.
No live LLM calls, credentials, billing setup or application changes are authorized
in this task. Offline development needs no LLM account or API key.

## Request — POST /api/hikes/preparation

Content-Type: application/json. Maximum 2 KiB UTF-8 (existing parser 16 KiB).
Apply the 2 KiB raw-body limit before consuming preparation JSON; keep the
existing 16 KiB planning parser behavior unchanged.
Client sends only selections/preferences/version/requestId; route, weather and
POI fields are rejected as unknown client input. Backend retrieves authoritative
context again. No route geometry is sent to the LLM or returned in this envelope;
existing routing adapters retain their tested GeoJSON coordinate conversions.

Illustrative synthetic request (not real hike data):

```json
{
  "schemaVersion": 1,
  "requestId": "preparation_1",
  "hike": {
    "start": {"latitude": 46.53, "longitude": 15.60},
    "end": {"latitude": 46.52, "longitude": 15.59},
    "date": "2026-11-12"
  },
  "preferences": {"experience": "beginner", "availableMinutes": 180}
}
```

```ts
// Planned packages/shared preparation schemas; z is the existing Zod 4.
const Text = (max: number) => z.string().min(1).max(max)
  .refine(s => s.trim().length > 0, 'Nonblank text required');
const Point = z.strictObject({
  latitude: z.number().finite().min(-90).max(90),
  longitude: z.number().finite().min(-180).max(180),
});
const RouteStatisticsSchema = z.strictObject({
  distanceMeters: z.number().finite().nonnegative(),
  durationSeconds: z.number().finite().nonnegative(),
  elevationGainMeters: z.number().finite().nonnegative().nullable(),
});
const ForecastSampleSchema = Point.extend({
  date: CalendarDateSchema,
  temperatureC: z.number().finite(),
  precipitationProbability: z.number().finite().min(0).max(100),
  windSpeedKmh: z.number().finite().nonnegative(),
});
const PreparationWeatherSchema = z.discriminatedUnion('status', [
  z.strictObject({status: z.literal('available'),
    samples: z.array(ForecastSampleSchema).min(1).max(3)}),
  z.strictObject({status: z.literal('unavailable'),
    samples: z.array(ForecastSampleSchema).max(0)}),
]);
const PreparationPoiSchema = z.strictObject({
  id: z.string().regex(/^osm-(node|way|relation)-[1-9]\d*$/).max(80),
  name: Text(120),
  type: z.enum(['mountain_hut', 'drinking_water', 'shelter', 'viewpoint']),
});
const PreparationPoisSchema = z.discriminatedUnion('status', [
  z.strictObject({status: z.literal('available'),
    items: z.array(PreparationPoiSchema).max(10),
    omittedCount: z.number().int().min(0).max(1000)}),
  z.strictObject({status: z.literal('unavailable'),
    items: z.array(PreparationPoiSchema).max(0), omittedCount: z.literal(0)}),
]);
const PreparationPreferencesSchema = z.strictObject({
  experience: z.enum(['beginner', 'regular', 'experienced']).nullable(),
  availableMinutes: z.number().int().min(1).max(1440).nullable(),
});
const PreparationRequestSchema = z.strictObject({
  schemaVersion: z.literal(1),
  requestId: z.string().regex(/^[A-Za-z0-9_-]{1,64}$/),
  hike: z.strictObject({start: Point, end: Point, date: CalendarDateSchema}),
  preferences: PreparationPreferencesSchema,
});
type PreparationRequest = z.infer<typeof PreparationRequestSchema>;

// Server-created projection of freshly retrieved normalized provider data.
const PreparationContextSchema = z.strictObject({
  hike: z.strictObject({start: Point, end: Point, date: CalendarDateSchema}),
  route: RouteStatisticsSchema,
  weather: PreparationWeatherSchema,
  pointsOfInterest: PreparationPoisSchema,
  preferences: PreparationPreferencesSchema,
});
type PreparationContext = z.infer<typeof PreparationContextSchema>;
```

`CalendarDateSchema` is the existing real YYYY-MM-DD calendar validator. Reject
identical endpoints and unknown fields. No type coercion: numeric strings and
unknown enum values fail. Required nullable preferences contain null when not
specified; mobile constructs these values, not permissive schema defaults.

## Authoritative context retrieval and projection

After request validation, configuration checks and atomic usage reservation,
call existing ORS routing (10s deadline). If it succeeds, start weather and POIs
independently in parallel (8s each). Preserve their existing normalized schemas,
forecast horizon and partial-availability behavior. Reuse backend adapters/service
functions, not a loopback HTTP call to `/api/hikes/plan`. Missing routing credentials,
route-not-found or routing failure fails preparation before the LLM; never fall
back to client statistics, fixtures or invented facts. Original mobile plan stays
untouched. Failed enrichment remains unavailable and does not prevent the LLM.

Project retrieved data outside Express/UI: copy actual statistics exactly, absent
elevation to null; preserve daily maximum units/date and availability; sort a copy
of POIs by ASCII ID and select first ten. Shorten names to 120 UTF-16 code units
without splitting surrogate pairs, using a category label when blank. Keep source
proper names unchanged otherwise. Exclude geometry and POI coordinates from the
bounded context; report omittedCount = full count minus selected count. Do not
mutate retrieved data or silently convert valid available sections to unavailable.
Unrepresentable normalized data fails AI preparation safely.

Validate `PreparationContextSchema` and additional invariants: finite statistics,
distinct endpoints, 1…3 unique available forecast coordinates with dates equal to
hike.date, unique POI IDs, items + omittedCount <=1000; positive omittedCount
requires ten items. Available forecast follows existing today…today+6 Ljubljana
policy at retrieval time; other valid dates get unavailable weather, not a 400.
Available empty POIs and unavailable POIs remain distinct. Maximum serialized
context 12 KiB, measured in UTF-8 bytes; exceeding it prevents the LLM call.

Return this exact validated context with the suggestions, not the full refreshed
plan. It is server-generated factual context, never LLM-authored content. Mobile
renders a compact AI-context subsection (date, route km/min/elevation and available
forecast values/locations with daily-maximum labels) and resolves POI names from
this context only. Always show “Podatki za pripravo z UI so bili pridobljeni znova
in se lahko razlikujejo od prikazanega načrta.” Do not alter the map, add markers
or replace original plan facts. The response's hike/preferences must match the
captured request; reject mismatches and apply revision checks before rendering.
Extra retrieval increases latency and ORS/enrichment usage and may yield different
facts; it removes reliance on client-supplied provider data without adding state.

requestId is an opaque correlation value generated locally from a session-local
monotonic generation sequence; never a user/device identifier. Echo it on success,
but do not send it to the LLM or include it in prompt-comparison assertions.

## Model content schema, inferred types and DTO deserialization

All properties are required. Optional information is represented by an empty
array. Every nested object rejects unknown properties. Validate all output on
backend and mobile; a TypeScript cast is not validation. All generated strings
(summary, equipment item/reason, tips, weather considerations, POI suggestion,
warnings and limitations) must be Slovenian. Property names and identifiers stay
English; source POI names remain as retrieved. Zod validates structure/bounds,
not language; prompt tests and live Slovenian review verify the language requirement.

```ts
const PreparationSuggestionsSchema = z.strictObject({
  summary: Text(480),
  equipment: z.array(z.strictObject({
    item: Text(80), reason: Text(200),
  })).min(1).max(8),
  tips: z.array(Text(240)).min(1).max(5),
  weatherConsiderations: z.array(Text(240)).max(3),
  poiSuggestions: z.array(z.strictObject({
    poiId: z.string().regex(/^osm-(node|way|relation)-[1-9]\d*$/).max(80),
    suggestion: Text(240),
  })).max(3),
  warnings: z.array(Text(240)).max(3),
  limitations: z.array(Text(240)).min(1).max(4),
});
type PreparationSuggestions = z.infer<typeof PreparationSuggestionsSchema>;

const PreparationNoticeCodeSchema = z.enum([
  'WEATHER_UNAVAILABLE', 'POIS_UNAVAILABLE', 'NO_POIS_FOUND',
  'POIS_TRUNCATED', 'ELEVATION_UNAVAILABLE',
]);
const PreparationResponseSchema = z.strictObject({
  schemaVersion: z.literal(1),
  requestId: z.string().regex(/^[A-Za-z0-9_-]{1,64}$/),
  source: z.enum(['mock', 'mistral']),
  context: PreparationContextSchema,
  suggestions: PreparationSuggestionsSchema,
  noticeCodes: z.array(PreparationNoticeCodeSchema).max(5),
});
type PreparationResponse = z.infer<typeof PreparationResponseSchema>;
```

Plan a small explicit `PreparationDto` class in `packages/shared`, with a private
constructor and readonly `suggestions: PreparationSuggestions`. Its public
`fromUnknown(value: unknown): PreparationDto` factory parses the model content
using `PreparationSuggestionsSchema` and constructs an actual class instance;
`fromJson(json: string): PreparationDto` performs JSON.parse then delegates to
`fromUnknown`. Factories reject invalid input and never return an unchecked cast.
A `toJSON(): PreparationSuggestions` method returns only the validated wire shape.
This class owns no fetch, configuration, secrets, UI state or provider SDK objects.

Backend flow: bounded provider envelope -> completed content string ->
`PreparationDto.fromJson` -> contextual checks against fresh context -> validated
HTTP response. Mobile flow: parsed `unknown` HTTP JSON ->
`PreparationResponseSchema.parse` -> context/request/notice checks ->
`PreparationDto.fromUnknown(response.suggestions)` -> typed section rendering and
POI resolution. The HTTP envelope remains a shared inferred type, not a second
class. The DTO does not replace boundary validation or duplicate its constraints.
Class instance/factory tests and a real Expo demonstration provide explicit
university deserialization evidence in addition to inferred TypeScript types.

Derive the provider JSON Schema from the output schema using existing Zod 4's
`z.toJSONSchema`. Its root/nested objects must have `additionalProperties:false`
and all property names in `required`. Use string/array/object types and bounds
above. The custom nonblank refinement is a local semantic check, not a provider
JSON Schema keyword: export the structural schema without that refinement and
keep the refined runtime validator; test structural parity. This is a small
validation distinction, not a second hand-maintained contract. Validate Mistral
support of generated keywords before enabling real calls/claiming compatibility;
never silently fall back to unstructured text or remove application bounds for compatibility.

Provider input uses schema-based JSON mode, not only a “return JSON” instruction.
Provider returns only the `suggestions` object. Adapter extracts its content from
the documented chat envelope; checks one completed answer, nonempty string
content, no refusal, no tool calls, successful finish reason, bounded body and
JSON parsing before Zod. Raw SDK/HTTP fields do not enter the mobile contract.

After Zod parsing, require:

- poiSuggestions IDs unique and members of the exact retrieved context subset; reject
  unknown IDs rather than silently filtering them. Empty/unavailable POIs require
  no suggestions. The app obtains names/types from returned authoritative context, never
  from a model-invented name, location, access route or URL.
- Unavailable weather requires weatherConsiderations to be empty. Prompt rules
  also forbid invented forecasts in other prose, but no schema can prove that.
- Notice codes are produced by backend context, unique and in the enum order,
  not trusted from the LLM. Code conditions: unavailable weather; unavailable
  POIs; available POIs with zero items; omittedCount > 0; elevation null.
- Notice strings and the mandatory safety disclaimer belong to application
  copy in Slovenian, independent of model content. Omitted POIs show “Priprava z UI
  upošteva 10 od N razpoložljivih točk.” AI warnings cannot replace factual
  forecasts, deterministic warnings or authoritative route data. Preserve original
  sections; show model warnings under “Opozorila UI” and keep a fixed safety notice.

## Mock provenance and backend mode boundary

`source` is a required R2 envelope addition, assigned by backend configuration,
never trusted from the LLM and never accepted in client input. Suggestions remain
exactly the seven approved fields. Missing/unknown source fails mobile envelope
validation. Runtime mode configuration is defined in spec.md: disabled by default,
explicit mock or Mistral, no automatic fallback. Unset mode stays disabled even
with a key. Mock is accepted only with exact NODE_ENV=development|test; production,
unset/unknown NODE_ENV rejects mock with safe 503 and no provider access. Mistral
requires a nonblank backend-only MISTRAL_API_KEY. PreparationDto owns suggestions
only; mode, source, credentials and HTTP metadata do not enter its wire shape.

Mock generation returns a JSON string passed through the same validating factories
and contextual checks. Test fixtures may exercise malformed output and errors,
but must never masquerade as successful real-provider responses. Production
Mistral output is schema-mode JSON as above; offline mocked fetch proves only
request/parser behavior. A mock result carries source=mock and the mandatory
Slovenian mock notice/heading; source=mistral is used only for actual Mistral
responses, never a fixture replay. Automated fixture envelopes with mistral source
are labelled test fixtures and never served as real development generations.
Missing live configuration/mode disabled returns 503, not mock success.

## Illustrative HTTP 200

Synthetic schema fixture only; not real route, forecast, POI or LLM evidence.
Assumes unavailable weather/POIs and missing elevation in synthetic context;
source=mock prevents this fixture being presented as real LLM evidence.

```json
{
  "schemaVersion": 1,
  "requestId": "preparation_1",
  "source": "mock",
  "context": {
    "hike": {
      "start": {"latitude": 46.53, "longitude": 15.60},
      "end": {"latitude": 46.52, "longitude": 15.59},
      "date": "2026-11-12"
    },
    "route": {"distanceMeters": 5200, "durationSeconds": 7200, "elevationGainMeters": null},
    "weather": {"status": "unavailable", "samples": []},
    "pointsOfInterest": {"status": "unavailable", "items": [], "omittedCount": 0},
    "preferences": {"experience": "beginner", "availableMinutes": 180}
  },
  "suggestions": {
    "summary": "Pripravite se na predvideni čas hoje in upoštevajte čas za odmore.",
    "equipment": [
      {"item": "Vremenu primerna oblačila", "reason": "Pred izbiro oblačil preverite uradno vremensko napoved."}
    ],
    "tips": ["Predvideni čas hoje primerjajte z razpoložljivim časom in dodajte čas za odmore."],
    "weatherConsiderations": [],
    "poiSuggestions": [],
    "warnings": ["Predvideni čas hoje ne upošteva vaše telesne pripravljenosti."],
    "limitations": ["Ta odgovor ne ocenjuje trenutnega stanja poti."]
  },
  "noticeCodes": ["WEATHER_UNAVAILABLE", "POIS_UNAVAILABLE", "ELEVATION_UNAVAILABLE"]
}
```

For available POIs a suggestion is `{ "poiId": "osm-node-123", "suggestion":
"Razmislite o odmoru tukaj, če dostop in razmere to dopuščajo." }`, valid only if that ID
is in the retrieved context. This illustrative ID is not an actual POI assertion.

## Errors and loading

Reuse `{error:{code,message}}`, adding preparation codes to the shared error enum
during implementation. Existing plan codes and status mappings stay unchanged.
Do not include raw validation issues, provider bodies, keys or stack traces.

| HTTP | Code | Trigger / mobile behavior |
|---|---|---|
| 400 | INVALID_REQUEST | Invalid client JSON/schema/selections/preferences; no external calls |
| 413 | INVALID_REQUEST | Request/prompt too large; plan preserved; no LLM call |
| 429 | PREPARATION_RATE_LIMITED | Local concurrency/minute/day guard or provider 429; manual retry after cooldown |
| 502 | PREPARATION_INVALID_RESPONSE | Bad/truncated/refused/oversized model response, schema or contextual failure; manual retry |
| 503 | PREPARATION_UNAVAILABLE | Missing configuration, route-not-found/routing failure, malformed normalized context, LLM auth/other HTTP/network failure; preserve plan and retry later |
| 504 | PREPARATION_TIMEOUT | LLM 20s or overall endpoint 40s deadline; manual retry |
| 500 | INTERNAL_ERROR | Unexpected application failure; safe existing envelope |

For local concurrency/minute limits, return integer Retry-After seconds until the
next eligible attempt (at least 1; concurrency uses 1). For daily limit, seconds
until next UTC day. For provider 429, accept only positive integer Retry-After,
clamp to 1…86400, otherwise use 60; do not forward arbitrary headers. Apply a
process-wide cooldown for provider 429. All guards precede provider access;
clear the in-flight slot in finally. Cooldown is mobile guidance, not an automatic
retry. Invalid/configuration-rejected requests consume no generation-attempt count.
Reserve the one in-flight slot and generation counters before route retrieval;
failed retrieval consumes a generation attempt but makes zero LLM calls. Apply
existing safe partial-enrichment behavior, never a fabricated successful section.

Mobile uses a dedicated request function, separate loading indicator and error
state. Validate success envelope/requestId before presentation, then the current
revision check before any state update. Double taps while loading make one
request. Button labels: “Priprava z UI” / “Pripravljam predloge…” / “Poskusi znova”.
Empty AI state: “Priprava z UI še ni bila zahtevana.” New preparation labels,
notices and locally mapped error messages use Slovenian; technical error codes
remain English. A 45s mobile deadline covers the 40s endpoint (10s routing + 8s
parallel enrichment + 20s LLM with overhead). Existing plan client stays at 25s.
Reject mismatched response context selections/preferences or derived notices,
then apply captured revisions before any success/error/finally state update.
Blank/invalid available minutes never prevent ordinary route planning; only valid blank becomes null.

Size checks: 2 KiB client request, 12 KiB server context, 24 KiB complete LLM
request, 64 KiB LLM HTTP body, 16 KiB model JSON content, 32 KiB final HTTP success
body. Each is UTF-8 bytes, not character count; check before costly next stages.
Oversized client/context/prompt => 413; oversized model/final output => 502.
All deadlines include body consumption; endpoint expiry prevents later stages
from starting. Every failure leaves the original displayed hiking plan intact.
