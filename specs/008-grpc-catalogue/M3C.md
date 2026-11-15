# M3C — explicit mobile catalogue

Historical M3C scope: meaningful mobile integration of all four RPCs.
The user has since confirmed iPhone functionality and approved M3D/commit/push.
Current submission instructions and final status are in spec.md and verification.md.
Home's expanded list gains Poti s spleta, opening a retained catalogue destination.
No network request on entry or bundled browsing. Naloži poti -> ListRoutes;
submitted Išči -> SearchRoutes; Prikazuj sproti -> StreamRoutes; selecting a result
navigates by routeId + source=server and retrieves GetRouteDetails. Existing cards,
photos/favorites and Details presentation are reused. No published/generated mixing.

Acceptance/test mapping before implementation:
- Mobile adapter HTTP tests: all four paths, response record validation, details ID
  matching/not-sourced reasons, invalid/unknown IDs and malformed responses.
- Catalogue UI tests: no initial request, list/search/stream actions, Slovenian
  loading/success/empty/error/partial/cancel states, retries and bundled exit.
- Request lifecycle tests: synchronous duplicate guard, query-edit abort/stale
  protection, superseding operations, navigation/background/unmount cleanup.
- Remote Details tests: loading/error/retry and explicit local description choice,
  invalid/unknown IDs, response identity, no stale data after selection changes.
- App regression: Home -> remote catalogue -> remote Details/back preserves catalogue
  and favorites, Planner inputs/revision/Preparation; no ORS/Mistral request on browsing.
- Full verify/typecheck/codegen check, Expo compatibility, Android/iOS exports,
  whitespace/environment-template check. Retain spike panel/tests until device review.

Bundled cards remain the default/offline experience. Errors never masquerade as a
successful remote response. Search is explicitly submitted (including keyboard
submit), so query edits cancel/clear obsolete work without automatic requests.
Repeated in-flight requests with the same operation/input are ignored. Switching
operations cancels the old one. Local details are only substituted by an explicit
user action, with a local-data label. Remote results remain version-bound to the
shared sourced catalogue; general server catalogue evolution remains out of scope.

Device acceptance pending: through npm run dev -- --tunnel in Expo Go, expand Home,
open Poti s spleta, load, search Storžič, open details/favorite/back, stream all, cancel,
interrupt network/retry, and return to bundled routes. Record device/OS/Expo version.
Check a previously edited Planner and completed Preparation session remain intact.
Multiple decoded protobuf messages are proven separately from visibly intermediate
UI frames; tiny real records may arrive together. No device visual pass is inferred
from automated tests or exports. Keep optional developer panel available.

## Implementation and exact changed files for this step

- apps/mobile/src/catalogue/client.ts: four-method adapter, strict response/identity
  checks, duplicate-list rejection, original spike adapter compatibility surface.
- apps/mobile/src/catalogue/remote.ts (new): expo/fetch factory and safe Slovenian
  error mapping; opt-in development-only decoded-message events.
- apps/mobile/src/catalogue/use-remote-request.ts (new): synchronous in-flight key
  guard, abort/generation ownership, stale result rejection, background/unmount cleanup.
- apps/mobile/src/catalogue/CatalogueScreen.tsx (new): retained remote catalogue,
  explicit actions, partial/empty/error/cancel/retry states and source/photo credits.
- apps/mobile/src/catalogue/RemoteRouteDetails.tsx (new): remote loading/retry shell,
  validated details passed into existing design, explicitly labelled bundled fallback.
- apps/mobile/src/screens/HomeScreen.tsx: one action in expanded lists only.
- apps/mobile/src/screens/RouteDetailsScreen.tsx: accepts validated supplied details;
  original local resolver/presentation remains the default.
- apps/mobile/App.tsx: retained catalogue host and remote/local Details selection.
- apps/mobile/src/navigation.ts, WalkieNavigator.tsx, components/HomeNavigation.tsx:
  catalogue history, accessibility announcement and Home tab grouping; ID/source only
  in params. No responses/controllers moved into navigation or planning sessions.
- apps/mobile/test/Catalogue.ui.test.tsx (new): all actions and lifecycle/failure cases.
- apps/mobile/test/App.ui.test.tsx: added complete plan/Preparation regression case.
- apps/mobile/test/navigation.test.ts: added catalogue/source history validation.
- apps/api/test/catalogue-spike.test.ts: real HTTP mobile adapter tests for four RPC
  paths, invalid/unknown IDs, message events and malformed/duplicate/mismatched data.
- docs/ARCHITECTURE.md, docs/TESTING.md, docs/ROUTE_PLANNING.md,
  docs/DEVELOPMENT_PLAN.md and specs/008-grpc-catalogue/{spec.md,M3C.md,verification.md}:
  implementation status, acceptance mapping, device steps and results.

No server implementation, protobuf definitions/generated sources, dependencies,
image assets, provider configuration or environment files changed in M3C.
The feasibility panel and its tests remain available unchanged. Full four-method
integration is ready for device review; M3D/submission remains unapproved.

## Physical iPhone acceptance checklist

From this worktree with the existing configured development environment:

```sh
cd /home/ismarm/.t3/worktrees/walkie/t3-67115de6
npm run dev -- --tunnel
```

Open the new QR in Expo Go. Record iPhone model, iOS and Expo Go versions/date.

1. Home is immediately available without any remote request. Tap Prikaži vse by
   Predlogi zate, then Poti s spleta. Entry alone must not fetch.
2. Tap Naloži poti: loading then four sourced cards (ListRoutes). Expand Viri in
   fotografije and verify source/credits. Hearts share the normal favorites store.
3. Enter `Storžič`: no automatic request. Tap Išči or keyboard search (SearchRoutes):
   Storžič only. Start a search and immediately edit/submit another query; obsolete
   results must not reappear. An unmatched query shows the empty state.
4. Tap the online Storžič card (GetRouteDetails): loading then the unchanged Details
   presentation. Verify sources, missing published geometry/waypoints and favorite.
   Back returns to the same catalogue/query/results without another catalogue fetch.
   Opening a bundled card still works without network and never calls remote details.
5. Clear the online query, tap Prikazuj sproti (StreamRoutes). Observe counts/cards,
   receiving status and completion. If a pending call lasts long enough, tap Prekliči
   nalaganje: keep partial results marked incomplete; Poskusi znova restarts cleanly.
   Do not count Cancel after completion as proof of in-flight cancellation.
6. Interrupt connectivity or stop the backend, then try list/search/details/stream.
   Show a Slovenian error and explicit retry; do not label local cards as remote
   success. For details, Odpri shranjeni opis is an explicit labelled local choice.
   Nazaj na shranjene poti always returns to the normal bundled catalogue.
7. While a request is pending, switch tabs, go Back or background the phone. No
   late data should overwrite a newer view. Restore the development session/new QR
   when tunnels change; explicit retry succeeds. Ordinary navigation never generates.
8. Before browsing, edit the Planner date/inputs and (if already available) retain a
   completed plan/Preparation checklist. Browse online and return: map, inputs,
   original plan and checklist remain. Do not make a paid Mistral request for testing.

The temporary panel/feature flag were removed in M3D after user device acceptance.
Use `npm run grpc:probe -- <API origin>` for all-four-method message evidence;
see [the current guide](spec.md). It proves decoded messages, not painted frames.
Android device, full responsiveness/accessibility and independent intermediate-frame
observations remain unverified. User confirms main iPhone functionality only.
