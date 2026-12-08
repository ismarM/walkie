# F7-0 — GPS feasibility spike

Status: **tool built, NOT yet run on a physical iPhone (2026-12-08). Not merged; the merge needs the user's iPhone approval.** Spec: [F7](../product/F7_LIVE_GPS_NAVIGATION.md) (approved rev. 2, D1: verify background requirements on a device first, do not assume "While Using" suffices).

## 1. Purpose and scope

Answer, with measurements on the user's iPhone, the questions that decide F7-4 (background tracking) and the constants of F7-2/F7-3:

1. Does a **While Using** grant keep delivering fixes with the screen locked and while another app is open, or is **Always** required?
2. What does the **user-visible permission flow** look like (dialogs, Settings entries, system indicator)?
3. Does tracking survive **app switching, calls, a user kill, a system kill**; does iOS relaunch the app?
4. What happens when permission is **revoked mid-hike**, when **Precise Location is off**, when GPS is **lost**?
5. **Battery** per hour for the candidate configurations.
6. Fix rate and accuracy per configuration (informs `accuracy`, `distanceInterval`, `pausesUpdatesAutomatically`).

Not in scope: any navigation UI, map matching, off-route logic, persistence of hikes, Firestore, F7-1…F7-3 code.

## 2. What was built (minimum)

| Piece | File |
|---|---|
| Spike screen (dev only): status and permissions, configuration, start/stop for both mechanisms, marks, report | `apps/mobile/src/spike/GpsSpikeScreen.tsx` |
| Background task (defined at launch) and fix → log mapping | `apps/mobile/src/spike/spike-task.ts` |
| Append-only JSON-lines log in the app's document directory; written by both the UI and the headless task | `apps/mobile/src/spike/log.ts` |
| Report builder (counts, intervals, gaps, accuracy; **no coordinates**) with unit tests | `apps/mobile/src/spike/analyze.ts`, `apps/mobile/test/spike-analyze.test.ts` |
| Entry: `EXPO_PUBLIC_F7_SPIKE=1` makes `index.ts` start the spike instead of the app (no sign-in, no network); unset → the app is unchanged | `apps/mobile/index.ts` |
| Native: `expo-task-manager ~58.0.15` (explanation: runs the background location task; needed by F7-4) and the `expo-location` plugin option `isIosBackgroundLocationEnabled` (adds `UIBackgroundModes: location`), plus truthful F7-0 permission strings | `apps/mobile/package.json`, `apps/mobile/app.json`, `package-lock.json` |

The two mechanisms under test are deliberately separate: **A) `watchPositionAsync`** (the foreground API; JS-driven) and **B) `startLocationUpdatesAsync` + task** (iOS location manager with background updates, `activityType: Fitness`, `showsBackgroundLocationIndicator: true`, `pausesUpdatesAutomatically` selectable). Nothing is uploaded; the log stays on the device until the tester shares or deletes it. Raw sharing asks for confirmation because it contains coordinates; the summary contains none.

## 3. Findings from reading the code (before any device run)

Source: `expo-location 58.0.24` as installed. These are **facts about the library**, not yet device results.

1. `startLocationUpdatesAsync` on iOS checks only: location services enabled, **foreground** permission granted, `UIBackgroundModes` containing `location`, and that significant-change monitoring is available. The library comment says the call also serves "a user-initiated foreground service" that does **not** require the background (Always) permission. So Expo itself does **not** demand Always. Whether iOS keeps delivering fixes is the device question.
2. The background consumer sets `allowsBackgroundLocationUpdates = YES`, `showsBackgroundLocationIndicator`, `pausesLocationUpdatesAutomatically` and `activityType` from the options, then calls `startUpdatingLocation` **and `startMonitoringSignificantLocationChanges`**. The latter is the iOS mechanism that can relaunch a terminated app, and relaunch normally needs **Always**. To test (S5).
3. `watchPositionAsync` uses a provider with `allowsBackgroundLocationUpdates = false`: it is expected to stop when the screen locks. To test (S2) so the spec's "foreground fallback" is evidence-based.
4. The config plugin adds `NSLocationAlwaysAndWhenInUseUsageDescription` (default text unless set) even if Always is never requested; this spike sets an honest text. Info.plist also lists `fetch` among `UIBackgroundModes` (not from this change); F7-4 should not rely on or extend it.
5. `requestBackgroundPermissionsAsync` is the "Always" request; the spike exposes it as **"Request Always (test only)"** so the tester can see the exact system flow without the app depending on it.
6. Android options (`isAndroidBackgroundLocationEnabled`, foreground service, notification permission) exist but are **not exercised** here: iPhone only, as requested.
7. There is no battery or keep-awake dependency in the project. Battery is measured by marks (`battery 87 %`) and **Settings → Battery** (per-app share). `expo-battery` is not added for a one-off measurement.

## 4. Build and run (EAS development build)

The Info.plist and the new native module require a **new development build**; the Walkie build currently on the iPhone cannot run this. EAS builds use the user's Expo account, so **the user runs them** (not run by the agent).

```sh
git fetch && git switch spike/f7-0-gps-feasibility
npm install --include=dev
cd apps/mobile
npx eas-cli build --platform ios --profile development      # profile exists in apps/mobile/eas.json (developmentClient, internal)
```

When the build finishes, open its page (link or QR in the terminal) **on the iPhone** and install; it replaces the current Walkie development build (same bundle id `si.walkie.app`; the normal app keeps working with it, only the location permission texts differ). Then start Metro for the spike (no API server, tunnel or `.env` needed):

```sh
cd apps/mobile
EXPO_PUBLIC_F7_SPIKE=1 EXPO_NO_DOTENV=1 npx expo start --dev-client --tunnel --clear
```

Open the installed Walkie development build, choose this Metro session (scan its QR). The screen titled **"F7-0 GPS spike"** appears. For the normal app, run `npm run device` as usual (without the variable). The spike makes no sign-in and no request to Walkie services.

The first launch cannot be tested before installing: both `expo-task-manager` and `UIBackgroundModes` are compiled into the build. The JS side hot-reloads.

## 5. Physical-device checklist

Preconditions: outdoors with open sky for S2–S5/S9, Low Power Mode **off**, fixed screen brightness, note battery % at the start of each run (use the **mark** field: `battery 87 %`). Delete the log between runs (**Delete log**) so each report is clean. After each scenario press **Build summary**.

| # | Scenario | Steps | Record / expected hypothesis |
|---|---|---|---|
| S1 | Permission flow | Fresh install, open spike, **Refresh**. Tap **Request While Using**, choose *Allow While Using*. Do **not** request Always yet. | The dialog text, the options offered, resulting `foreground` status and `scope` (expect `whenInUse`). Screenshot the dialog. |
| S2 | JS watch baseline | **Start JS watch** (High, 5 m). Walk 3 min screen on, then lock the screen (mark *screen locked*) for 3 min, unlock. | Fix rate on; whether fixes continue locked (hypothesis: **stop**, gap ≈ 3 min). |
| S3 | Background task, While Using only | **Stop everything**, **Start background task**. Note the system indicator (blue status bar pill / arrow). Walk 5 min with the screen on, lock for 5 min while walking, unlock, then use another app (Maps) for 3 min. | Does the `task` source keep logging fixes while locked and while another app is in front? App state at each fix. Indicator visible? |
| S4 | Request Always (comparison) | Tap **Request Always (test only)** and record the dialog and result. Repeat S3 for 5 min if S3 failed or to compare rate. | Whether Always changes anything. If S3 worked with While Using only, Always is **not needed**. |
| S5 | Kill and relaunch | With the task running, swipe the app away in the app switcher. Walk ~300 m (5 min). Reopen the app. | Marks `launch: task was ALREADY registered`; **NEW PROCESS** gaps; whether any task fixes appear with a different launch id during the walk (OS relaunch). Expected: none with While Using. |
| S6 | Interruptions | Task running: receive or place a call, use the camera, switch apps, trigger a notification, return. | Gaps > 30 s and the app state around them. |
| S7 | Permission and precision changes | Task running: Settings → Walkie → Location → *Never* (wait 30 s), then back to *While Using*; later turn **Precise Location** off. Return and **Refresh**. | What the task and status do (stop, error mark, keep going); `ios.accuracy` on status; accuracy values with reduced precision (expect ≫ 500 m). |
| S8 | GPS loss | Task running: stand 2 min indoors or in a stairwell/garage. | Fix gaps vs accuracy growth: does iOS keep delivering degraded fixes or stop? |
| S9 | Auto-pause | Run twice for ≥ 12 min each: `auto-pause off`, then `on`. Rest 5 min stationary mid-run, then walk again. | Fix rate while resting and delay of the first fix after resuming. |
| S10 | Battery | Two 45–60 min runs screen **locked** in a pocket, walking: (a) **High, 5 m, auto-pause off**, (b) **Balanced, 10 m**. Marks with battery % at start and end; Settings → Battery → Walkie afterwards. | %/hour per configuration (spec target ≤ 10 %/h locked), accuracy median/p90 and fix interval for each. |

Send back: for each scenario the **Share summary** text (no coordinates), your battery marks, screenshots of permission dialogs/indicator, and anything surprising. **Share raw log** is optional and only for a specific question.

## 6. Results (to be filled after the device run)

| Question | Result | Evidence |
|---|---|---|
| While Using enough for locked/other-app tracking? | _pending_ | S3 |
| Always needed for anything we want? | _pending_ | S4, S5 |
| Survives user kill / OS relaunch? | _pending_ | S5 |
| Interruptions (calls, app switch) | _pending_ | S6 |
| Permission revoke / reduced precision | _pending_ | S7 |
| GPS loss behaviour | _pending_ | S8 |
| Auto-pause effect | _pending_ | S9 |
| Battery %/h, High vs Balanced | _pending_ | S10 |
| Recommended configuration and constants | _pending_ | S2–S10 |

## 7. Limitations of this spike

- The tool measures **delivery of fixes and app state**; it does not judge matching, off-route logic or UI.
- iPhone only, one device and one iOS version; results are valid for that setup and must be restated with them.
- No simulator test: the iOS Simulator's location playback does not reproduce device background behaviour, battery or the system indicator.
- Battery readings are coarse (1 % steps, system estimates); use full 45–60 min runs, never conclude from short ones.
- A system kill under memory pressure cannot be forced on demand; only user kill is testable deterministically.
- Fixes can be written by the task only while the OS runs JS for it; a task that is delivered fixes but cannot run JS would show as a gap even though tracking happened. The report states the app state and process id per fix so this is visible.

## 8. Decisions that the results will force (before F7-4)

1. Final permission model: **While Using** only (spec default), or request Always (conflicts with the spec's "no Always"; only if the evidence shows While Using cannot track locked).
2. Relaunch after a user kill: accept "no continuation, restore card" (spec default) or consider significant-change relaunch (needs Always).
3. Pause semantics: stop the task on pause (spec default) vs keep it running.
4. Chosen `accuracy`, `distanceInterval`, `pausesUpdatesAutomatically` and whether keep-awake stays the default when background tracking works.
5. Honest user-facing copy for the limitations that are found.
