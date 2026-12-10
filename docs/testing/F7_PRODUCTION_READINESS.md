# F7-6 — Production readiness of hike tracking (background stays OFF in production)

Status: **draft PR. Background tracking is NOT enabled for production builds by this change and must not be until the checklist in §4 is done and the user approves.** Evidence: the user's overall iPhone approval of F7 on 2026-12-10, as stated by the user in the conversation (tested F7 including background tracking, everything tested works as expected; individual cases, battery figures and relaunch behaviour were not itemised). That is development-build evidence; it is not a store-build or App Review result.

## 1. Findings of the audit (and what this PR changes)

| # | Finding | Evidence | Change |
|---|---|---|---|
| 1 | **Every build, including production, got `UIBackgroundModes: ["fetch"]`.** `expo-task-manager`'s own config plugin adds it unconditionally (it became a dependency in F7-4). Walkie uses no background fetch; an unexplained background mode is an App Review risk and contradicts the F7-4 claim that other builds are unchanged. | `expo config --type introspect` on main before this PR | `app.config.js` removes `fetch`. Normal and production builds now have **no** `UIBackgroundModes`; the background build has exactly `["location"]`. Pinned by tests that read the real Info.plist after all plugins. |
| 2 | `NSLocationAlwaysUsageDescription` was the plugin's English default "Allow $(PRODUCT_NAME) to access your location": untruthful (Walkie never asks for Always) and not Slovenian. | introspect | Replaced by the honest Slovenian text. (`NSLocationAlwaysAndWhenInUseUsageDescription` is the modern key; the legacy `NSLocationAlwaysUsageDescription` is kept only as a precaution for upload validation, which is unverified; the code never requests Always.) |
| 3 | `NSMotionUsageDescription` was the plugin's English default ("detect your current motion activity") although Walkie uses no motion data. | introspect | **Kept, with a truthful Slovenian text** ("Walkie ne uporablja podatkov o gibanju telefona."). `expo-location` links CoreMotion, and Apple's upload validation (ITMS-90683) checks purpose strings of linked APIs, so removing the key could block an upload; independent-review finding, **unverified until a TestFlight upload**. |
| 4 | `NSLocationTemporaryUsageDescriptionDictionary` (temporary full accuracy) although Walkie never requests it (reduced accuracy only shows a Settings hint). | introspect, `grep` of `src` | Removed (`locationFullAccuracyPermission: false`); no code requests temporary full accuracy. |
| 5 | The gate required `__DEV__`, so an approved build could never enable background tracking in a release bundle, and the native barrier was one environment variable. | code | The native mode now needs **two reviewed switches** (profile allowlist in `app.config.js` and the profile env in `eas.json`); the JS flag alone only opens a UI whose runtime check (`isBackgroundLocationAvailableAsync`) fails without the native mode. A local non-EAS build additionally needs `WALKIE_F7_BACKGROUND_LOCAL=1`, so a stray `.env` value cannot reach a local Release build. |
| 6 | No privacy policy exists in the repository. | `grep` | Listed in §4 (required before any store release that collects location, background or not). |
| 6b | The `fetch` removal is unconditional. | review | Commented in `app.config.js`: remove it deliberately if a future feature needs background fetch. |
| 7 | No remote kill switch (no `expo-updates`, no remote config). Disabling background tracking in the field means shipping a new binary. | package.json | Listed in §4: stage through TestFlight first; decide whether a kill switch is wanted. |

## 2. How the gate works now (nothing is enabled in production)

Background tracking is offered only when all hold:

1. JS: the bundle was built with `EXPO_PUBLIC_F7_BACKGROUND=1`. Today only the EAS profile `development-background` sets it.
2. Native: `WALKIE_F7_BACKGROUND=1` **and** the EAS profile is in `BACKGROUND_PROFILES` in `app.config.js` (currently `['development-background']`), which adds `UIBackgroundModes: location`.
3. Runtime: `Location.isBackgroundLocationAvailableAsync()` is true.
4. Per hike: the user turns the switch on (off by default); the hike says which mode it uses; "Always" is never requested.

**To enable it for the store build later** (only after §4 and the user's approval) two reviewed edits are needed: add `production` to `BACKGROUND_PROFILES` and set both variables in the `production` profile of `eas.json` (the local opt-in only matters for non-EAS builds); plus finalising the user-facing copy (§4.3). Tests pin that production lacks both today, so the change cannot happen by accident or by a single leaked variable.

## 3. Lifecycle handling (what the code already does; see [F7_4_BACKGROUND.md](F7_4_BACKGROUND.md))

Start, pause, resume, finish and discard stop the OS task and marker first; stale stops cannot kill a newer session; permission revocation interrupts the hike without losing it; GPS silence is shown honestly; a killed app is offered a restore (never resumed silently) with recorded fixes replayed; an orphaned task stops itself; another account never inherits a session. Fuzz and chaos tests cover these ([F7_5_HARDENING.md](F7_5_HARDENING.md)).

## 4. Required before background tracking may be enabled for production

1. **Measurements on at least two iPhones / iOS versions** (the user's overall approval gave none): battery %/h for a 45–60 min locked walk (spec target ≤ 10 %/h), fix rate and accuracy, behaviour after a user kill, after a system kill and in Low Power Mode, permission revoke while running. Record numbers in a verification document.
2. **App Store review package**: review notes that justify the `location` background mode for "an active, user-started hike with a visible indicator, stops on pause/finish, no Always permission, location stays on the device" (App Review Guideline 2.5.4 and 5.1.1 are the relevant pointers; approval is not assured and must not be assumed); a demo path and a short screen recording of start, lock, finish.
3. **Copy finalisation** (currently development wording in `hike-strings.ts` → `background`): remove "poskusno" / "Razvojna možnost" / "še ni preverjeno" only once §4.1 is done; keep the battery note, the blue-indicator note and "če aplikacijo zaprete, se sledenje po pričakovanju ustavi" (state what was measured).
4. **Privacy**: a privacy policy covering precise location, used only on the device for the hike and never uploaded (F7 stores tracks locally; F9 would change this and need new consent); App Store privacy label accordingly (location collected = no, if nothing leaves the device; confirm Firebase, ORS and Open-Meteo requests carry no track; ORS routing and weather requests do send user-chosen coordinates, which the policy must describe); in-app disclosure before the system prompt already exists on the start sheet.
5. **Staged release**: TestFlight build with the gate open for the user and testers first; decide whether to add a remote kill switch (none exists today).
6. **Android**: not part of this decision (no Android background flag exists); its own review if ever needed.
7. **User approval** after 1–5.

## 5. Verification of this PR

Automated only: `npm run verify` and CI; the new Info.plist tests run `expo config --type introspect` for a normal, a production-with-leaked-flag and the `development-background` configuration. No EAS build was made and nothing was run on a device.
