# F7-4 — Background hike tracking (experimental, development-gated)

Status: **merged (PR #36, `f58e6d5`), still behind the development gate. Automated tests plus the user's overall iPhone approval on 2026-12-10 (background GPS tracking tested, everything tested works as expected; individual checklist items, battery figures and relaunch behaviour were not itemised and are not claimed). Not enabled in production: see the production-readiness PR.** Spec: [F7 §8.2, §11, D1](../product/F7_LIVE_GPS_NAVIGATION.md). Evidence base: the F7-0 spike (F7-0 spike notes (on the preserved PR #32 branch `spike/f7-0-gps-feasibility`, docs/testing/F7_0_SPIKE.md), PR #32), which has **not** been run on a device. Everything below that says "expected" is a hypothesis the iPhone checklist must confirm or refute.

## 1. Permission model (investigated, not assumed)

| Question | Source | Answer |
|---|---|---|
| Does `startLocationUpdatesAsync` demand "Always"? | `expo-location 58.0.24` read (spike doc §3.1) | No. On iOS it checks: location services on, **foreground** permission granted, `UIBackgroundModes` contains `location`. |
| Does iOS keep delivering fixes to a **While Using** app after it is backgrounded? | Apple Core Location documentation: with the `location` background mode and `allowsBackgroundLocationUpdates`, updates started while the app is in use continue in the background and iOS shows the blue indicator | **Expected yes; unverified on this device and Expo version.** This is S3 in the F7-0 spike and checklist item 3 below. |
| Can the app be relaunched after a user kill or after the system ends it? | Apple: relaunch through significant-location-change monitoring needs "Always" | Expected **no** with While Using. Expo's background consumer also starts significant-change monitoring; whether that ever relaunches a While Using app is F7-0 S5. We therefore do not rely on relaunch. |
| Does Walkie ask for "Always"? | this change | **Never.** Only `requestForegroundPermissionsAsync` (existing helper). The Info.plist keeps the "Always" description keys the expo plugin adds, but with an honest text ("Walkie ne zahteva dovoljenja »Vedno«") and no code path requests it. |

Consequences designed in: tracking is started **in the foreground by the user**, shows the system blue indicator, stops on pause/finish, and **ends when the user kills the app** (stated in the UI). Whatever happens beyond that is detected from the data, not assumed.

## 2. The development gate (three independent locks)

Background tracking exists only when **all** hold:

1. **Native**: the build was made with `WALKIE_F7_BACKGROUND=1` (EAS profile `development-background`). `app.config.js` then adds `isIosBackgroundLocationEnabled` (`UIBackgroundModes: location`) and a truthful permission text. Default, preview and production builds contain no background mode, and the flag is **ignored in any EAS build whose profile is not `development-background`** (a leaked variable cannot ship the mode). The `expo-task-manager` dependency is autolinked into every native build but is inert: it is only imported when the gate is open. Tested in `test/app-config-background.test.ts`.
2. **JS**: `EXPO_PUBLIC_F7_BACKGROUND=1` (`background-gate.ts`; F7-4 also required `__DEV__`, removed in F7-6 where the native allowlist became the barrier, see F7_PRODUCTION_READINESS.md). Only the `development-background` EAS profile sets it. `index.ts` loads the task module only then, inside `try/catch`, so a build without the native `expo-task-manager` module still starts.
3. **Runtime truth**: `Location.isBackgroundLocationAvailableAsync()` must be true (the native mode is really compiled in).

Even then it is **never silent**: the start sheet shows an "experimental, not verified" switch, **off by default**; the hike remembers the user's choice; the active screen says "Sledenje v ozadju je vklopljeno (poskusno)" or, when the OS refused, that the hike tracks in the foreground only.

## 3. Design

| Piece | File | Role |
|---|---|---|
| Hub | `src/hike/background/background-hub.ts` | Session marker (`hike-bgsession.json`) = "a user-started hike owns the OS task". Every OS fix is appended to a journal (`hike-bgfixes-<hikeId>.jsonl`) **first**, then handed to the live controller. **No marker → the task is an orphan: it records nothing and stops the OS tracking.** Tolerant journal reader (torn / foreign / out-of-range lines skipped, de-duplicated, capped). |
| Tracking lifecycle | `background-tracking.ts` | start = marker durable → listener → OS start (a failure removes the marker again). stop = marker closed **first**, then the OS stopped (a late delivery becomes a no-op). `reconcile` stops anything no active hike owns. Tested with the real hub and a fake OS. |
| OS adapter | `device-background.ts`, `background-task.ts`, `task-name.ts` | expo-location options (`High`, 5 m, `Fitness`, blue indicator, `pausesUpdatesAutomatically: false` as a proposal for the F7-0 battery runs); `TaskManager.defineTask` at module load. Only forwards fixes to the hub. |
| Controller | `hike-controller.ts` | Per-hike `background` choice persisted in the record (optional fields, F7-3 records still load); mode, fallback, journal replay on restore, data-driven lifecycle (below). |
| UI | `HikeScreen.tsx`, `hike-strings.ts` | Start-sheet switch, status line, honest limitation text, restore-card note. |
| Files | `hike-files.ts` | New `append` (not atomic; the reader tolerates a torn last line). |

## 4. Behaviour

| Situation | Behaviour |
|---|---|
| Start with the switch on | access check → record saved → marker → OS updates → fixes via the task; screen keep-awake defaults **off** (D2) |
| OS refuses / capability missing | foreground watch, keep-awake **on**, line "Sledenje v ozadju ni na voljo …"; no marker left behind |
| Pause | marker closed, OS stopped, a fix still in flight is ignored; resume restarts and relocates |
| Finish / discard | OS stopped, marker and journal removed, only after the track is safely written (a failed finish leaves a paused hike and **no** running OS task) |
| Return to the app | OS task still registered → nothing is torn down and no gap is invented (a resting hiker gets no fixes through the 5 m filter, so silence alone is ambiguous). The engine's own rules still show "GPS signal je slab" after 60 s and record the gap in the track. OS task gone → gap marked, global re-match, tracking restarted. **If iOS stops delivering while the task stays registered, the data shows it (GPS lost, gap); the iPhone checklist must look for exactly that.** |
| GPS loss | same engine rules (15 s searching, 60 s lost); the clock tick runs every 15 s while backgrounded (battery) and every 1 s in the foreground |
| Permission revoked | detected on return (and iOS ends the app when permission changes while it runs): hike → interruption banner, OS stopped, resume after granting |
| App killed (user swipe) | OS tracking is expected to end; next launch offers the restore card; the journal fixes recorded beyond the last save are replayed (counted off-route warnings, **no vibration**) |
| App ended by the system while the OS task survived | the journal keeps recording; next launch replays it, and again on "Nadaljuj" (fixes recorded while only the restore card showed); the hike is only offered, never resumed silently. A restorable hike older than 12 h stops its OS task at startup (can only be finished) |
| Another account signs in / sign-out | the old controller is disposed: OS stopped, marker removed; no other account inherits a session |
| Orphans (record gone, marker or OS task left, stray journals) | stopped and removed at the next start; every journal except the active hike's is deleted |
| Stale stop racing a new start | each start owns the session; a late `remove()` of an older one is a no-op, and the controller also waits for pending stops before starting |

## 5. Verification (automated)

`npm run verify` and the jest suite. New tests: `hike-background-hub.test.ts`, `hike-background-controller.test.ts` (lifecycle, recovery, orphans, permission, GPS loss, accounts, races), `HikeBackground.ui.test.tsx`, `HikeBackgroundTask.ui.test.tsx` (task entry, gate-closed/open entry point), `app-config-background.test.ts` (native gate, leaked flag). Several tests were mutation-checked (removing the generation guard, the replay on continue, the cursor ordering, the gates makes them fail).

**Independent review** (fresh read-only agent): 4 important findings (stale async stop could kill a newer OS task; false gap/restart after a stationary rest; fixes recorded while the restore card showed were dropped; stray journals never swept), cursor one fix behind the saved engine, a leaked-flag hole in the native gate, over-firm copy, and several tests that passed for the wrong reason. All fixed with regression tests. **None of this proves iOS behaviour.**

## 6. Known limits and risks

- Everything about iOS delivery, the blue indicator, battery and relaunch is unverified (F7-0).
- The off-route vibration while the phone is locked is **not** claimed: `Vibration` from a backgrounded app is unverified, and local notifications are out of scope (no `expo-notifications`).
- Android is untouched (secondary platform; the foreground-service options are passed but no Android build flag is set).
- `pausesUpdatesAutomatically: false` and `High` / 5 m are proposals for the F7-0 battery measurements (target ≤ 10 %/h locked).
- The journal can reach a few MB on very long hikes (capped at 30 000 fixes on read); it is deleted with the hike.
- `expo-task-manager ~58.0.15` is a new direct dependency (runs the OS location task). It is only loaded when the gate is open.

## 7. Shortest iPhone checklist (after the F7-0 questions; one 20–30 minute outdoor walk)

Build once: `npx eas-cli build --platform ios --profile development-background` (user's Expo account), install, then `EXPO_PUBLIC_F7_BACKGROUND=1 npm run device` (same Metro session as normal development).

1. Start a hike from a saved plan: the sheet shows **"Sledenje v ozadju (poskusno)"**, off. Switch it on, start. Allow **While Using** (no "Always" prompt must appear). Blue status-bar pill appears.
2. Walk 2 min screen on; lock the phone, walk 5 min in your pocket; unlock. **Expected hypothesis:** the track continued, no gap note. **If a gap note appears, background delivery failed: record it, that is the key result.**
3. Open Maps (or another app) for 3 min while walking; return: same check.
4. Pause: the pill disappears; Nadaljuj: it returns.
5. Swipe Walkie away while tracking, walk ~300 m, reopen: does the blue pill remain, does Home offer "Pohod v teku", is the distance walked while away included (journal replay) or a gap?
6. Settings → Walkie → Location → Never, return: interruption banner; back to While Using, Nadaljuj.
7. Finish: pill gone; summary; Moji pohodi shows the hike. Check Settings → Battery for Walkie after a 30 min locked walk (spec target ≤ 10 %/h).
8. Build **without** the flag (normal `development` profile): no switch on the start sheet, no blue pill, behaviour exactly as F7-3.
