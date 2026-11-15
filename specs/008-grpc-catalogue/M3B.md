# M3B — complete server catalogue service

Historical checkpoint. Current final guide: [spec.md](spec.md).

Approved scope: four server RPC methods on the verified binary gRPC-Web / Connect-ES
transport. User reports successful physical-iPhone Expo Go unary, server streaming,
cancellation and error handling through Cloudflare and approves continued use.
Device model/OS/version and intermediate render evidence were not supplied; do not
infer those details or Android acceptance. No M3C UI redesign, commit or push.

## Contract and acceptance mapping (before implementation)

Retain walkie.spike.v1.CatalogueSpikeService and existing ListRoutes / StreamRoutes
paths for compatibility with the tested panel. The historical service name does
not restrict its functionality. Add GetRouteDetails and SearchRoutes to this single
service; no second catalogue or parallel service. Source is shared catalogue.ts.
The M3A proposed walkie.catalogue.v1 name is superseded by this compatibility choice.

- ListRoutes: empty request, all four sourced records in canonical order. Test all
  values/attribution and optional fields over actual binary HTTP; malformed protobuf
  and oversized bodies must fail, without changing existing REST responses.
- GetRouteDetails: route_id is 1–64 lowercase ASCII letters/digits/hyphens; no trim
  or case conversion. Empty/malformed -> INVALID_ARGUMENT; valid unknown -> NOT_FOUND.
  Return PublishedRoute and geometry/waypoints with reason not-sourced. Test each ID,
  unknown ID, invalid forms and default/missing field via binary transport.
- SearchRoutes: trim query, maximum 200 Unicode code points after trimming. Empty
  query returns all; search matches all normalized terms over name/region/itinerary,
  accent/case-insensitively, in canonical order. Test whitespace, Unicode, matching,
  no matches and >200 after trim. No paging for this bounded catalogue.
- StreamRoutes: same validation/search semantics; one genuine response per route,
  sequence 1..N, then OK trailers; zero matches is successful empty stream. No
  delays or repeated messages. Retain real transport pre-EOF receipt, cancellation,
  deadline and partial-error tests; add parity with SearchRoutes.
- Domain logic: no Connect/Express/protobuf imports; tests validate lookup/search,
  invalid runtime types, pre-aborted signal and iteration cancellation.
- Errors: domain validation/not-found errors map to RPC codes; unexpected internal
  errors use a generic message (no keys/internal cause). Wire tests cover sanitized
  unary and partial-stream errors. Protobuf framing handles malformed requests.
- Shutdown: stop accepting requests, drain active calls for at most five seconds,
  then force-close connections so handler cancellation occurs. Real HTTP test uses
  a shorter configurable grace period with a blocked test-only producer.
- Regression: full verify, strict typechecks, Expo install check, both platform
  exports and whitespace checks; no environment-file edits or provider calls.

PublishedRoute field numbers/presence, sources/photos/presets and unavailable data
semantics are unchanged. Raw TypeScript or malformed request objects are not trusted;
protobuf defaults are validated for required route IDs. Empty ListRoutes has no
semantic fields to validate. Decoder handling of unknown protobuf fields remains
forward-compatible; unknown fields are not interpreted as domain inputs.

## M3C handoff

The unchanged opt-in panel still exposes only ListRoutes and StreamRoutes. All four
methods can be exercised with generated clients and automated transport tests. M3C
must add user-triggered search/details presentation behind mobile adapters; no claim
that the full assignment's four-method mobile presentation is complete at M3B.
Strict current-catalogue response validation remains version-bound; general remote
catalogue evolution and Android device acceptance remain follow-up work.

## Protocol test specification correction

Initial test expectation: malformed protobuf bytes return INVALID_ARGUMENT.
Corrected expectation: malformed protobuf bytes return INTERNAL from Connect 2.3.0's
binary deserializer (before unary handlers/interceptors). Decoded invalid fields
still return INVALID_ARGUMENT; oversized declared messages return RESOURCE_EXHAUSTED.
This correction reflects the protocol implementation boundary, not a relaxation of
request validation: tests assert exact codes and every malformed call must reject.
Connect's installed protocol/serialization.js createBinarySerialization explicitly
wraps decoding failures with Code.Internal; no custom byte parser or patched library
is introduced to reclassify it. Decode diagnostics contain byte-format information,
not domain/service internals. Domain INTERNAL errors remain generic/sanitized.
