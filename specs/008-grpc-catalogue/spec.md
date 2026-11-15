# TEH Assignment 5 — Walkie catalogue RPC integration

Status: M3A–M3C implemented; user confirms the real catalogue works on a physical
iPhone with Expo Go and the Cloudflare tunnel (load, search, details, streaming).
M3D final results and audit are recorded in [verification.md](verification.md).
Specification 008 is the UI Milestone 3 / TEH Assignment 5, separate from the
historical weather/POI product milestone M3.

## Purpose and architecture

Walkie uses RPC to retrieve its sourced hiking-route catalogue. Users explicitly
load routes, submit a search, open an online route's details, or receive routes as
server-streamed messages. Local bundled routes remain the default/offline experience.
Catalogue calls never generate ORS routes, weather, waypoints or AI recommendations.

The phone sends **binary gRPC-Web through Connect-ES and expo/fetch** to the existing
HTTPS API origin. Cloudflare forwards to the Node/Express API. Connect's Express
middleware dispatches protobuf calls to the transport-independent catalogue service,
which reads the shared canonical catalogue. Responses return over the same connection
and pass through a validating mobile adapter before rendering existing cards/Details.
The Expo/ngrok tunnel serves the development bundle separately from the API tunnel.

- Connect-ES provides the generated-service client API, gRPC-Web protocol framing,
  errors, deadlines and streaming iteration. The client explicitly selects
  `createGrpcWebTransport` with `useBinaryFormat: true`; it does not use the distinct
  Connect protocol or a REST-to-gRPC bridge.
- Protobuf-ES encodes/decodes structured binary messages. Buf and protoc-gen-es
  generate the TypeScript descriptors from the active proto using pinned versions.
- `expo/fetch` supplies the Expo Go-compatible streaming fetch implementation.
  No Node gRPC client or custom native module is installed in the mobile app.
- Express serves RPC routes alongside existing REST planning/preparation endpoints.
  No new service port, proxy container, database, auth or public credentials are needed.

This is **not native HTTP/2 gRPC between iPhone and server**. gRPC-Web has different
wire framing/trailers and works over the existing HTTPS/HTTP API infrastructure.
Academic acceptance of gRPC-Web has **not been confirmed with the instructor** and
remains an explicit clarification. User architecture approval and successful device
communication do not independently establish grading acceptance.

## Protocol and four methods

The sole active contract is
[packages/shared/proto/walkie/spike/v1/catalogue.proto](../../packages/shared/proto/walkie/spike/v1/catalogue.proto).
The historical service name `walkie.spike.v1.CatalogueSpikeService` is retained for
compatibility; it now implements the complete four-method catalogue:

1. `ListRoutes(ListRoutesRequest) -> ListRoutesResponse`: all four sourced routes
   in canonical order. UI: **Naloži poti**.
2. `GetRouteDetails(GetRouteDetailsRequest) -> GetRouteDetailsResponse`: one route
   by stable `route_id`, plus explicit `not-sourced` geometry/waypoint markers.
   UI: select a card in **Poti s spleta**.
3. `SearchRoutes(SearchRoutesRequest) -> SearchRoutesResponse`: accent/case-insensitive
   AND-term matching over name, region and itinerary. Empty query matches all;
   unmatched query returns an empty list. UI: **Išči** or keyboard search submission.
4. `StreamRoutes(StreamRoutesRequest) -> stream StreamRoutesResponse`: identical
   search semantics, one genuine protobuf response per match with sequence 1..N,
   then successful terminal status. UI: **Prikazuj sproti**.

Messages define requests, responses, PublishedRoute, Source, PhotoCredit, Difficulty,
Point, PlanningPreset and Unavailable. Optional numeric fields preserve absence;
missing preset maps to null, unknown difficulty stays explicit. Source URLs, checked
dates and photo licences are retained. No GPS geometry or waypoint data is invented.
Generated descriptors live in packages/shared/src/gen/walkie/spike/v1/catalogue_pb.ts.

## Streaming and lifecycle

The server generator yields each matching record separately, without sleeps or
synthetic records. The mobile adapter decodes and validates each message/sequence;
the view appends records as they arrive and separately tracks receiving/completed
status. EOF without successful trailers is an error. Zero matches is a successful
empty stream. Partial results remain visibly incomplete after cancellation/failure.

AbortController cancels network work on explicit cancel, superseding query/request,
backgrounding, hidden catalogue or unmount. Request identity checks reject stale
successes/errors. Repeated identical in-flight actions are ignored. Editing a query
does not automatically send a request; retry is explicit. Server handlers check
cancellation; shutdown stops accepting connections, drains for at most five seconds,
then closes remaining sockets. Deterministic tests block a test-only producer to
prove cancellation/pre-completion delivery; production has no artificial delays.

## Validation, data ownership and offline behavior

One source, [shared catalogue.ts](../../packages/shared/src/catalogue.ts), feeds both
backend RPC and immediate bundled Home. Its sourced facts/IDs/search were moved
unchanged from the completed M2 catalogue. Wire mapping constructs results from
received data and strictly checks compatibility with the current catalogue version.
It rejects malformed/duplicate records and details with mismatched IDs or fabricated
availability markers. Future catalogue version evolution needs an explicit contract.

Queries are limited to 200 Unicode code points after trimming. IDs match
`[a-z0-9-]{1,64}` without normalization. Invalid decoded inputs return INVALID_ARGUMENT,
unknown well-formed IDs NOT_FOUND. Connect rejects oversized messages with
RESOURCE_EXHAUSTED and malformed protobuf bytes with INTERNAL before domain handling.
Unexpected domain/server failures return generic INTERNAL messages. Request/response
message limits are 2/64 KiB; mobile deadline is ten seconds. No automatic retries.

A remote error never silently becomes bundled success. Users can return to local
Home, or explicitly choose a labelled stored description from remote Details.
Favorites remain one shared local store. Planning/map and revision-keyed Preparation
retain their existing ownership; browsing never triggers ORS/Mistral or replaces a plan.

## Start and demonstrate on iPhone

Use Node from .nvmrc, cloudflared and the existing Expo/ngrok development setup.
Follow [ROUTE_PLANNING.md](../../docs/ROUTE_PLANNING.md) for local prerequisites and
private environment setup. The current dev launcher requires a privately configured
ORS key for the overall app even though catalogue methods do not call ORS. Never
put keys in mobile code or commit .env files; no key is needed in the RPC contract.

```sh
npm ci --include=dev
npm run dev -- --tunnel
```

Open the printed QR in compatible Expo Go on the iPhone. No development build or
feature flag is needed. Cloudflare API URL is passed to Expo automatically.

1. Home -> **Prikaži vse** by Predlogi zate -> **Poti s spleta**. Entry does not fetch.
2. Tap **Naloži poti** (ListRoutes); show four cards and **Viri in fotografije**.
3. Submit **Storžič** using **Išči** (SearchRoutes); show the filtered result.
4. Select its card (GetRouteDetails); show source-backed Details, missing published
   geometry/waypoints and the shared favorite. Back retains catalogue/query state.
5. Clear the query and tap **Prikazuj sproti** (StreamRoutes). Show receiving/completion
   state and results. Cancel while pending if possible, then retry. These small
   records can arrive in one network chunk/frame; do not claim intermediate painted
   frames unless independently observed. Multiple protobuf messages are a separate
   fact proven by adapter/wire tests and the probe below.
6. Disconnect/retry; demonstrate explicit bundled access and retained Planner inputs
   or an already completed Preparation checklist. Do not invoke paid AI for the demo.

Optional terminal probe while the API is running:

```sh
npm run grpc:probe -- http://127.0.0.1:3000
# Or pass the printed current HTTPS API tunnel origin.
```

It invokes all four methods and reports decoded stream messages plus terminal status.
It uses the same mobile adapter with Node fetch; this is not proof of physical UI
frame timing. Stop the development session with Ctrl+C. The temporary feasibility
panel/feature flag were removed after real-interface acceptance; regression coverage
was migrated to the ordinary catalogue.

## Tests and assignment audit

```sh
npm run verify
npm run typecheck
npm run grpc:check
# After editing the active proto: npm run grpc:generate, then grpc:check.
cd apps/mobile
npx expo install --check
CI=1 npx expo export --platform android --platform ios --output-dir /tmp/walkie-m3d-export
```

`verify` runs protobuf compilation/drift checking, strict typechecks, all workspace
unit/transport/UI tests and backend build. Automated tests do not call external
providers. Native maps/network are controlled boundaries; local HTTP RPC tests use
actual protobuf transport. Existing CI runs these gates on push; local success does
not assert remote CI status.

Assignment requirements map to code/evidence:

- One service + four RPCs + streaming: active proto and
  apps/api/src/catalogue/transport.ts registration; catalogue-spike.test.ts invokes
  all methods over real binary HTTP, including four separate stream responses.
- Structured protobuf serialization: active messages, generated descriptors,
  packages/shared/src/catalogue-wire.ts, codegen drift check and binary-content tests.
- User-triggered retrieval/presentation: CatalogueScreen.tsx and RemoteRouteDetails.tsx
  call client.ts adapters; Catalogue.ui.test.tsx checks all actions and rendered data.
- Working client/server: real HTTP mobile-adapter tests, recorded Cloudflare probe
  and user-confirmed physical-iPhone four-method demonstration.
- Lifecycle/error/offline regressions: catalogue-service.test.ts,
  catalogue-spike.test.ts, Catalogue.ui.test.tsx, CatalogueRegression.ui.test.tsx,
  navigation.test.ts and App.ui.test.tsx (retained complete plan/map/Preparation).

Known limits: instructor acceptance of gRPC-Web is outstanding; Android device and
full accessibility/platform review are unverified; intermediate physical frame timing
is not independently established; catalogue response compatibility is version-bound.
Only unary and server streaming are in scope. This does not implement offline
interactive navigation or certify published itinerary/GPS accuracy.
