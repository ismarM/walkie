# F2 — saved plans and account favorites

> **UI1 (2026-12-24):** the list is now the "Načrti" tab of [Moje poti](UI1_MOJE_POTI.md), and saving is in the Planner.
> The storage, sync and conflict rules below are unchanged.

Scope: user-authorized F2, blueprint V3 sections 4/4A/7. Mandatory F1 login
supersedes all guest-mode references. No new native dependencies, API endpoints,
GPS, POI discovery, Planner 2.0 or automatic AI generation.

Implementation: Profile → Moje poti → save the current valid calculation, list,
open/edit in the existing Planner, save changes or copy, confirm deletion. Opening
asks before replacing a working selection and restores the full calculated result
without routing/AI calls. A new calculation invalidates old preparation normally.
Stored weather is historical and labeled; it is never silently refreshed.

Shared SavedPlan includes nullable published route ID, explicit ORS provenance,
ordered endpoints, date in request, nullable departure time (not yet selected by
the existing Planner), empty planned stops (F4 is excluded), revision, modified
instant and validated route/weather/POI results. No GPX provenance is invented.
The F2 schema intentionally accepts only current two-endpoint plans.

Each Firestore record lives under users/{uid}/plans/{id} or favorites/{routeId}.
The bounded JSON payload preserves GeoJSON nested arrays without Firestore nested
array restrictions. Payloads >=350,000 characters are rejected locally; no geometry
is truncated. Large-geometry chunking is future work. Rules restrict all access to
the owning UID and validate the document envelope. Payload semantics are validated
by the mobile shared schema. Do not use unvalidated payloads on a future backend.

AsyncStorage holds a separate durable records/outbox file per UID and collection.
Local writes complete before UI acknowledgement; pending writes survive restarts.
Transactions compare the last known remote version, retry the same operation
idempotently and reject conflicts without replacing either version. Conflict copies
have independent IDs and can sync even while the original conflict remains pending.
Deletes are tombstones to prevent offline resurrection. Ordinary writes reuse the
same document ID. Sync runs at startup, foreground, explicit retry, after writes,
and every 30 seconds while mounted, with a 12-second application deadline per call.
The underlying SDK may finish a timed-out operation later; the version token makes
that retry safe. Background navigation/tracking is not added.

Legacy device and F1 account favorites are copied only after explicit consent.
Declining records the decision for that UID on this device and leaves originals
untouched. Accepting uses deterministic route document IDs; originals remain intact.
No account data is copied into another UID's storage. Concurrent conflicting
changes remain pending and visible; this is conservative conflict detection, not
an automatic conflict-resolution policy. Plan copies are the provided recovery UI.

## Firebase setup and repeatable provisioning

1. Open Firebase Console and select the same project used by F1's public config.
2. Build → Firestore Database → Create database → Standard edition → select
   Frankfurt (`europe-west3`), as chosen by the user (database location cannot be changed).
3. Choose Production mode. Do not enable open test rules.
4. Open Firestore → Rules, replace the editor contents with repository
   `firestore.rules`, then Publish. Confirm the published rules match the file.
   Alternatively explicitly provision the selected region first: `npx firebase
   firestore:databases:create '(default)' --location europe-west3 --edition standard
   --project <actual-project-id>`. Verify the database location with
   `npx firebase firestore:databases:list --project <actual-project-id>`.
   Then publish rules: `npx firebase deploy
   --only firestore:rules --project <actual-project-id>` from root.
5. Repository `firebase.json` also pins creation to `europe-west3` / `standard`,
   preventing the CLI from defaulting a missing database to nam5. This setting
   does not relocate an existing database. No composite indexes, service-account
   keys or new .env values are needed.
   Use the existing F1 authenticated account. Permission errors remain visible
   until Firestore exists and rules have been published.

The development dependencies firebase-tools and @firebase/rules-unit-testing are
only for the real Firestore emulator/rules assertions. Java 21 is required.
`npm run test:rules` uses demo-walkie-f2 and never deploys production rules.

## Acceptance and verification

Automated mapping:
- saved-store.test.ts: durable outbox, idempotent acknowledgement, preserving
  edits during remote merge, compare-and-set base, tombstones and payload bounds.
- SavedRecords.ui.test.tsx: actual persistence hook, offline remount/retry and UID
  isolation with mocked cloud/native storage boundaries.
- CloudFavorites.ui.test.tsx: no upload without consent, declined migration keeps
  legacy data untouched; acceptance deduplicates device and account favorites.
- SavedPlans.ui.test.tsx: real save/list/version update/open/delete with restored
  session results and replacement confirmation.
- shared saved-plan.test.ts: lossless serialization and invalid input rejection.
- test/firestore.test.mjs: actual emulator owner CRUD/list and rejection of other
  accounts, anonymous requests, malformed envelopes and unrelated collections.
- Existing App UI failure/retry assertions now inject failure at AsyncStorage,
  replacing the F1 file boundary. Four storage calls correspond to failure,
  retry, acknowledgement and remote merge; all prior behavioral assertions remain.

Pending physical iPhone / second-device cases (do not infer from mocked tests):
1. Save a real plan; force quit; reopen; confirm exactly one item and identical
   geometry, endpoints, date, statistics and original forecast labels.
2. Open/edit/recalculate/save, confirm same identity with next revision; delete,
   restart and confirm no resurrection. Copy creates exactly one independent item.
3. Sign in on device B with same UID: restore plan and favorites. On device A,
   airplane mode: save/edit/delete, force quit, reopen, reconnect and retry.
4. Concurrently edit one plan on A/B: conflict is visible, local version remains;
   save a copy and verify both versions remain available.
5. Seed legacy favorites, sign in: decline then verify original file unchanged;
   with a fresh UID accept and verify deduplication. Switch A→B→A; no cross-account
   plans, hearts or late async results appear.
6. Verify loading/empty/error/offline messages, existing map/3D/preparation flows,
   and that no automatic Mistral request occurs.

## iPhone launch

Use the existing EAS development client; this change adds no native code and does
not require a new development build solely for F2. In separate terminals:

```sh
cd apps/api
npm run dev
```

```sh
cloudflared tunnel --url http://localhost:3000
```

```sh
cd apps/mobile
EXPO_PUBLIC_API_URL=<tunnel-url> npx expo start --dev-client --tunnel --clear
```

Do not use root `npm run dev` for this review. Do not merge before iPhone approval.

## Checkpoint — 2026-11-23 (Linux, automated; device acceptance pending)

- `npm ci --include=dev`: passed. Initial typecheck before install failed because
  this fresh worktree had no dependencies; after install strict checks passed.
- `npm run verify`: passed on final code: 34 tooling, 204 API, 72 mobile unit,
  166 UI (14 suites), 43 shared tests; API build passed.
- `npm run test:rules`: passed against the real local Firestore emulator (one
  matrix test covering both collections, owners, other accounts and guests).
- `npx expo install --check` from apps/mobile: passed, dependencies up to date.
- `CI=1 npx expo export --platform android --platform ios --output-dir
  /tmp/walkie-f2-export`: passed; output stayed outside the repository.
- `git diff --check`: passed.
- Earlier UI runs failed on the missing native storage mock, an expected storage
  call count after the persistence migration, and reset cloud-mock defaults.
  Harness fixes preserve all behavioral assertions; final full run is green.
- Firestore Console/rule publication, real cross-device sync, airplane-mode
  lifecycle, and physical iPhone acceptance are pending. No production deployment,
  paid Mistral calls, environment-file edits or merge were performed.

## Setup follow-up — 2026-11-23

At the user's subsequent request, `firebase deploy --only firestore:rules
--project walkie-9094e --non-interactive` enabled Firestore, automatically created
`(default)` as STANDARD in **nam5 (US)**, compiled and published the repository
rules. The CLI created the database during deployment rather than requiring a
separate explicit location selection. A read-only `firestore:databases:list`
confirmed nam5. No database deletion or recreation was attempted; the user has
been informed and the regional-location decision remains pending. The earlier
Frankfurt setup recommendation does not describe the deployed database.

Backend, Cloudflare and `expo start --dev-client --tunnel --clear` were started
from this F2 worktree using existing F1 environment values supplied only to child
processes. No environment file was modified. Local and tunneled `/api/health`
returned HTTP 200 with `{ "status": "ok" }`; Metro reported development-build mode
and `/status` returned `packager-status:running`. This is startup evidence only,
not authenticated cross-device or physical iPhone acceptance. Temporary tunnel
addresses are intentionally not stored here.

## Frankfurt correction — 2026-11-23 (completed)

The user chose Frankfurt / Standard and explicitly requested Frankfurt before
phone testing. The nam5 default database was verified empty with an authenticated
all-descendants query, then client writes were blocked using temporary deny-all
rules outside the repository. A second all-descendants query after the freeze
again found no documents. Only that empty Firestore database was deleted; Firebase
Authentication accounts and environment files were not modified.

After the documented five-minute ID-reuse interval, the explicit command
`firebase firestore:databases:create '(default)' --location europe-west3 --edition
standard --project walkie-9094e --non-interactive` succeeded. Repository owner-only
rules were re-published. Final read-only database metadata confirmed `(default)`,
`locationId: europe-west3`, `databaseEdition: STANDARD`, `type: FIRESTORE_NATIVE`.
The published Rules API release was fetched and its source compared byte-for-byte
with repository `firestore.rules`: matched. This supersedes the pending regional
decision in the previous setup-follow-up record.

To prevent recurrence, `firebase.json` now explicitly pins `location: europe-west3`
and `edition: standard`. While the database was absent, `firebase deploy --dry-run`
confirmed it would create in europe-west3, not nam5. `npm run test:rules` passed
again with the updated configuration; `git diff --check` passed. No mobile/runtime
code changed in this correction, so the full application suite was not repeated.
One concurrent database-list request during service provisioning returned 403;
the final repeat succeeded and confirmed the expected metadata. Device and actual
cross-device account acceptance remain pending; the PR remains draft.
