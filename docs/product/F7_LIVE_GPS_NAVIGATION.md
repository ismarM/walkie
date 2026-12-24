# F7 — Live GPS Hiking Navigation

> **UI1 (2026-12-24):** finished hikes ("Moji pohodi") are now the "Opravljeni" tab of [Moje poti](UI1_MOJE_POTI.md). D8 is unchanged.

Status: **rev. 2 (2026-12-08): APPROVED by the user with the adjustments below. Not implemented. F7-0 (feasibility spike, separate draft PR) is the only authorized work; F7-1 onward need the spike report and a go-ahead.**
Baseline: `origin/main` @ `653c01c` (F6b merged).

### Rev. 2 — what the user decided
- **D1 approved as part of F7:** Walkie continues tracking an active hike when the iPhone is locked or another app is open. **The iOS/Expo permission requirements and limitations must be verified on a physical device first (F7-0); "While Using" is not assumed to be sufficient.** The permission model in §8.1, §8.2, §11 and R3 is therefore a *hypothesis to confirm*, and F7-0's report replaces it with measured facts.
- **D8 approved (changed):** finished GPS tracks are **kept on the device** for the future F9 history, with a way to delete them (per hike and all). **No cloud upload, no sync**, not in Firestore, not in saved plans.
- **D2–D7, D9–D12 approved as recommended.** The off-route thresholds (§6.3, §6.4) are **initial values to validate outdoors**, not final.
- AGENTS.md and the brief no longer exclude background tracking for F7 (this specification is the approval their text asks for).
Builds on: [F6b catalogue trail planning](F6B_CATALOGUE_TRAIL_PLANNING.md), [F5 schedule and forecast](F5_SMART_PREPARATION.md), [F5R preparation](F5R_DETERMINISTIC_PREPARATION.md), [F4 stops](F4_POI_STOPS.md), [F2 saved plans](F2_SAVED_PLANS.md), [F5P design direction](F5P_ONBOARDING.md), [F5S location](LOCATION_SEARCH.md). Roadmap: [ROADMAP.md](ROADMAP.md).
Constraints (user, 2026-12-08): reuse existing Walkie functionality; preserve ORS planning, catalogue routes, saved plans and preparation; native 2D map only (no 3D) **in F7; F8 amends this: offline interactive 3D with a 2D fallback becomes a map-layer requirement of the hike screen, see [F8 §4.3](F8_OFFLINE_MAPS.md); F7's engine, figures and recovery are unchanged**; no GPS claim of trail safety; F5P visual direction; no unrelated features.

## 0. Summary and the one conflict to resolve first

F7 lets a hiker press **"Začni pohod"** on a saved or planned hike, see their live position and progress along that exact line on a native 2D map, pause, resume and finish, and get honest distance, elevation, ETA and off-route information. It adds **no new routing, no network calls during the hike and no cloud storage of positions**.

**Conflict between documents.** [ROADMAP F7](ROADMAP.md#f7--live-gps-navigation-foreground) and the [project brief §7](../PROJECT_BRIEF.md) scope F7 as *foreground-only* and exclude background tracking "until separately approved". The F7 request asks for screen locking and background tracking to be specified. This document is that specification, and background tracking is isolated in its own phase (F7-4). **D1 is now approved** (rev. 2), subject to the physical-device verification of F7-0. If the device shows that continuous background tracking is not reliably achievable, F7-1…F7-3 still ship a complete foreground navigation with a clearly stated limitation, and the user is asked again.

**Recommendation in one paragraph.** Ship foreground navigation first (F7-1…F7-3, no new native dependency beyond a rebuilt dev client for a truthful permission string). Then add *session-scoped* background tracking: only while a hike is active (not paused), with the system's location indicator, stopping on pause/finish, no silent resume after a kill. Whether "While Using" suffices or another permission is required is **to be established by F7-0 on the iPhone**. Keep everything on the device.

## 1. Goal

1. **Začni pohod** from a saved plan (ORS or catalogue-trail), a planned hike in Planner/Create, or a catalogue-trail plan draft, without re-planning.
2. **Live map:** the user's position (with accuracy), the planned line split into walked and remaining parts, start/stops/end, on a native 2D map.
3. **Tracking:** start, pause, resume, finish. Distance walked, distance remaining, elevation, ETA, next stop.
4. **Off-route awareness** that respects GPS accuracy and does not cry wolf.
5. **Reliability:** screen lock, app switching, calls, GPS loss, permission changes, low battery, app termination, with defined recovery of an interrupted hike.
6. **Safety communication:** state uncertainty plainly; never imply that following the line is safe.

Non-goals (excluded by the brief, unchanged): SOS or emergency features, turn-by-turn voice guidance, automatic rerouting, 3D navigation (F10), offline map tiles (F8), completed-hike history and sync (F9), sharing, social, smartwatch, "Always" location permission, a new backend or database.

## 2. What exists and what F7 reuses (inspected at `653c01c`)

| Area | Today | F7 use |
|---|---|---|
| Location | `apps/mobile/src/device-location.ts`: **one-shot** `getCurrentPositionAsync` on an explicit tap, permission handling for `denied`/`blocked`/`services_off`/`timeout`, `inPlaceBounds`. `expo-location ~58.0.24` is already in the dev build. **No** `watchPositionAsync`, task manager, keep-awake, or background mode anywhere. Copy in `app.json` says *"Sledenja ni"* (no tracking). | Reuse the permission logic (extracted into one shared helper; `currentPoint` behaviour unchanged). The permission string **must change** (§11) → rebuild of the dev client. |
| Map | `react-native-maps` 1.29 (Apple MapKit on iOS) in Planner, Create, Discover, NavigationPreview. `expo-maps` is only a config plugin. Polyline/Marker/Circle patterns and `MapPins.tsx` exist. | Reuse for the 2D map (`mapType="standard"`, never flyover). No new map dependency. |
| Route geometry | **Catalogue trail:** `CatalogueTrailCopy` in the saved plan, 3D vertices `[lon, lat, ele|null]`, `distanceMeters` (authoritative), `profile [along, ele][]`, key points, `keyPoints[].alongMeters`. **ORS plan:** `HikePlanResponse.route.geometry` is **2D** `[lon, lat]`, total `elevationGainMeters`, `legs[]` with `startIndex/endIndex`, **no per-vertex elevation or profile**. | One normalized `NavLine` built from either (§5.1). ORS elevation stays total-only: no invented profile. |
| Geometry maths | `packages/shared/src/geo.ts`: `haversineMeters`, `cumulativeMeters`, `projectOnSegments`, `nearestOnLine`, `passesNear` (handles loops/out-and-back). `trail-plan.ts`: `lineOf`, `pointAlong`, `projectOntoTrail`, `elevationAt`, `climbBetween`, `allocateSeconds`. | Reused directly. New code only adds hint-based matching (§6.2). |
| Schedule / ETA | `computeSchedule` → `HikeSchedule` with per-waypoint `arrival`/`departure`, breaks, totals, `completion`; `plan-schedule.ts`; `walkie-additive` v2 (validated on 91 routes, **thin margin**, F6b) and the ORS×pace factor. Weather and sunrise/sunset with F5/F6b warnings. | The planned schedule is the baseline for the live ETA (§7). No new timing model. |
| Saved plans | `StoredPlan = ors | catalogue-trail`; saved plans are self-contained (reopen never re-routes, works offline). `SavedPlansScreen` has "Odpri pohod" / "Odpri / uredi". Firestore record shapes are **not** changed by F7. | Entry point + the self-containment principle for recovery. |
| Navigation shell | `WalkieNavigator` (retained stack), `ScreenContracts` in `navigation.ts` with validated params, `ScreenHost`. `AppState` is already used for sync/cancel. | One new screen `hike`; the engine lives **above** navigation so leaving the screen never stops or disposes a hike. |
| Storage | `catalogue/file-store.ts` + `native-fs.ts` (expo-file-system, injected, testable), AsyncStorage outbox for plans. | File-based active-hike record with atomic write (§9). |
| Design | `theme.ts` tokens (forest `#193d29`, canvas, rounded cards, `typography.metric`), `components/ui.tsx` (`Button`, `Card`, `Badge`, `InlineStatus`, `Icon`, `Disclosure`), `DifficultyBadge`, `DaylightCard`, `CatalogueProfile`, F5P onboarding/Profile. | All new UI uses these; no new design system. |

Facts that shape the design (verified in code, not assumed):
- **ORS plans carry no elevation profile**, so "remaining ascent" is impossible for them without changing ORS planning. F7 does not change ORS planning (D4).
- Catalogue trails marked `unreviewed` and with `holds` remain what they are: F7 repeats the existing chips/holds and never says "verified".
- A "return-same-way" trail plan repeats the line backwards; a loop starts and ends at the same point. Both make *nearest point on the line* ambiguous. This is the main algorithmic risk (§6.2, R1).

## 3. Principles

- **The route line is a plan, not the truth.** It is OSM- or ORS-derived and may differ from the marked trail on the ground. GPS has metres to tens of metres of error, worse in forest, near cliffs, in fog and in gorges. Every surface that shows a position or a verdict shows its uncertainty.
- **No guarantee words.** The UI never says *varno* (safe), *prava pot* (right way), *zagotovljeno*, *na pravi poti*, "on track" as a promise. It says *blizu načrtovane poti* and *približno*. Enforced by a copy test (AC-S1).
- **Never silent.** Tracking never starts, resumes or restarts without a visible user action; a restored hike asks first. Tracking stops when the hike is paused or finished, the subscription is removed, and the system location indicator disappears.
- **Never fabricate.** No fix → no position, no distance change, no ETA change; the last known value is shown as such. No remaining ascent where there is no profile. No ETA without a planned duration.
- **Private by default.** Positions and tracks stay on the device, are not sent to Walkie's API, Firestore, analytics or any provider, and are not part of saved plans.
- **Quiet UI.** One primary action at a time, three headline figures, one banner at a time. No speed, pace charts, badges, streaks or social.
- **Same figures, same sources.** Distance/ascent/time come from the plan's own snapshot (R3 "one place for figures"). Live values are derived from it, not recomputed from another source.

## 4. User flow

1. **Entry ("Začni pohod").** Buttons, always the same label and style (primary, `Button` component):
   - *Moje poti* (saved plans): on every saved card next to the existing open action, both plan kinds.
   - *Načrt pohoda* (catalogue trail plan, saved or unsaved draft) and *Planner/Create* (calculated ORS route): after the preparation section, as the final step of "plan → prepare → navigate". Unsaved plans may be started; the hike keeps its own copy (§9), and the start sheet offers "Shrani načrt" without requiring it.
   - Catalogue Route Details keeps "Načrtuj pohod" (a hike needs a plan; **D9** asks whether to add a quick-start with default plan settings).
   - Home: a **"Pohod v teku"** card when a hike is active/paused/restorable (§9.3).
2. **Start sheet** (bottom sheet over the hike screen, before any GPS use):
   - What will happen: plan name, distance, planned time/ETA if available, sunset note if the F5/F6b daylight warning applies (existing component, no new logic).
   - **"Pred odhodom"** safety card (§10), one tap "Razumem".
   - Permission step (§8.1) only now, with the Walkie explanation first.
   - If the start is far from the plan's start point (> 500 m) or the plan's departure was on another day: a neutral note ("Začetek poti je 2,3 km stran", "Priprava velja za 12. 12.") and the choice to start anyway. Never blocks.
3. **Active hike** (§12): live map + bottom card. Controls: pause, finish, recenter, overflow (keep screen on, report, plan details).
4. **Pause** stops GPS entirely; **Resume** restarts it and relocates on the line.
5. **Finish** (manual, or after the arrival prompt): confirm if far from the end, then a **summary** (§9.4).
6. **Interruption** (kill, crash, battery, permission): restored through the Home card, always asking first (§9.3).

## 5. Domain and contracts (`packages/shared`, pure and fully testable)

New module group `packages/shared/src/hike/` (names indicative):

### 5.1 `NavLine` (normalized line)

Built from any source; the only input the engine knows.

```
NavLine = {
  kind: 'catalogue-trail' | 'ors',
  coordinates: [lon, lat][]            // 2D is enough for matching
  cumulative: number[]                 // metres, SCALED so the last value == authoritative distance
  lengthMeters: number
  profile: [along, ele][] | null       // catalogue only
  waypoints: {alongMeters, label, role: 'start'|'stop'|'summit'|'turnaround'|'end', breakMinutes}[]
  phases: [{fromAlong, toAlong, reverse}] | null   // return-same-way: outbound + backwards leg
  loop: boolean
  ascentTotalMeters: number | null
}
```

- Catalogue trail: from `SavedTrailPlan`/draft via the existing `buildCatalogueTrailRoute` + `lineOf` (distance scaling is already the convention). A **return-same-way** plan is expanded to one path: outbound line then the reversed line; `waypoints` come from `TrailPlan.alongMeters`.
- ORS: from `HikePlanResponse` + `orderedWaypoints`; waypoint `along` from leg `endIndex`; `profile = null`, `ascentTotalMeters = elevationGainMeters`.
- Built once at start and stored inside the active-hike record, so recovery needs neither network nor catalogue.

### 5.2 Fix pipeline (`track.ts`)

Input `Fix {t, lat, lon, accuracyM|null, altitudeM|null, altitudeAccuracyM|null, speedMps|null, courseDeg|null}` from the location source. Rules (constants in one table, §6.4):
- **Reject** fixes with missing/negative accuracy, accuracy > 100 m for any use, non-finite values, timestamp not after the previous accepted fix, or a speed that implies > 15 m/s (not a hiking speed) or a jump > 3×accuracy+50 m within 2 s (teleport).
- Classify the rest: `good` (≤ 20 m), `fair` (20–50 m), `poor` (50–100 m). `poor` fixes are shown (dashed accuracy circle) but never used for progress, distance or off-route verdicts.
- **Track distance** (recorded track, used only for the summary and F9 later): sum of segment lengths between accepted fixes, counting only movement between smoothed positions (mean of 3 fixes) at least `max(3 m, 2·accuracy)` apart and none while the device reports it is standing (F7-1: the original 0.5× rule let realistic noise add ≈ 3 km in 20 minutes of standing; see F7_1_DOMAIN.md), so standing still with wandering fixes adds nothing. Gaps (pause, GPS loss > 60 s, interruption) are *marked*, never bridged with invented distance.
- **Breadcrumb** kept for persistence: a point at least every 15 m or 30 s, capped (§9.2).

### 5.3 Progress and map matching (`matcher.ts`)

- Matches a fix to the line using **a window around the last matched along-distance** (default −150 m … +400 m), not the global nearest point. This is what keeps out-and-back, loops, switchbacks and self-crossings from jumping between passes. Uses `projectOnSegments` on the window only, which also removes the O(n) scan per fix.
- **Relocation** (first fix, after resume, after GPS loss, after a long off-route period): global search with `passesNear`; if several distinct passes are plausible (e.g. standing at the turn-around of an out-and-back, or at a loop's start), prefer the phase consistent with the last progress and otherwise **ask nothing and show no progress jump** until two consecutive fixes agree.
- **Progress** = `furthestAlong` (never decreases by GPS jitter; allowed to decrease only after ≥ 3 consecutive fixes agree on an earlier position more than 50 m back, which is a real turn-back) and `currentAlong`.
- **Headline distances** (consistent, sums to the plan): *walked* = `currentAlong`, *remaining* = `lengthMeters − currentAlong`. The raw GPS track length is a separate summary figure; the two are never mixed in one sentence.
- Loop/return phases: outbound/return phase advances at the turn-around waypoint (within 40 m and `furthestAlong` ≥ its along − 60 m).

### 5.4 Off-route state machine (`off-route.ts`)

See §6.3 for the rules and constants. Pure reducer `(state, classifiedFix) → state` with states `unknown | near | uncertain | off | recovered`.

### 5.5 Elevation (`elevation-live.ts`)

- **Catalogue:** `elevationAt(profile, along)` for "current height on the route", `climbBetween(profile, along, length)` remaining ascent/descent, `climbBetween(profile, 0, along)` ascent so far. Labelled *po profilu poti* (from the route's elevation data), since it is map-matched and does not depend on GPS altitude.
- **ORS:** only the planned total ascent. No remaining ascent. GPS altitude may be shown as "Višina (GPS): 1 234 m ±15 m" **only** when `altitudeAccuracy ≤ 20 m`, never summed into an ascent figure, never labelled as measured elevation gain.
- Barometric altitude (iPhone) would give a trustworthy relative ascent for ORS plans but needs `expo-sensors`; deferred (**D4**).

### 5.6 ETA (`eta.ts`)

See §7. Pure function from `NavLine`, the plan's schedule, progress, and clock.

### 5.7 Persisted record (`active-hike.ts`)

Versioned zod schema (§9.1). Unknown versions are *refused with an explanation*, never guessed.

## 6. Tracking, accuracy and off-route detection

### 6.1 Location configuration (to be confirmed by the P0 spike, §14)

Proposed starting point via `expo-location`: `Accuracy.High` (not `BestForNavigation`, which costs more battery with little gain on foot), `distanceInterval` 5 m, `timeInterval` 2000 ms (Android), iOS `activityType: Fitness`, `showsBackgroundLocationIndicator: true` (only in F7-4). `pausesUpdatesAutomatically` is decided by the spike (auto-pause saves battery at lunch stops but may delay the first fix after resting). Subscription is created only while a hike is *active*, and removed on pause, finish, permission loss and screen-independent engine teardown (account switch/sign-out).

### 6.2 Matching

As §5.3. Accuracy of the line itself matters: catalogue lines are simplified at ≈ 2.5 m horizontal and OSM relation geometry is typically within several metres of the real path; ORS lines follow the routing graph. The tolerances below absorb this but do not remove it, which is why the UI says "morda" (possibly) and shows the distance with its uncertainty.

### 6.3 Off-route rules (the false-warning budget)

Per accepted `good`/`fair` fix with horizontal accuracy `a` and distance `d` to the matched line:

| Class | Condition | Meaning |
|---|---|---|
| `near` | `d ≤ max(30 m, a)` | On or beside the line within noise. |
| `uncertain` | between `near` and `off` | Neutral. No warning, no state change shown. |
| `off` | `d > max(50 m, 2·a)` | Clearly away even allowing for the error. |

State changes:
- **`near → off`** only after **≥ 4 consecutive `off` fixes spanning ≥ 25 s**, so a single drifted fix, a switchback shortcut or a brief GPS multipath never warns. `poor`/missing fixes neither add nor reset the counter, but if no valid fix arrives within 60 s the state becomes `unknown` ("GPS slab") and no verdict is shown.
- **`off → recovered`** after **≥ 2 consecutive `near` fixes**; shows a calm one-line "Spet blizu poti" for 5 s.
- **Resting off the line** (speed < 0.3 m/s, e.g. lunch 60 m away) keeps the banner but suppresses repeated haptics.
- **One haptic per `off` entry**, none for `unknown`. Re-notification only if the distance has grown by ≥ 100 m since the last one or ≥ 10 minutes have passed since "Razumem".
- **Wording:** "Morda ste zunaj načrtovane poti (približno 80 m)." plus "Zemljevid poti je lahko nepopoln." and a *Pokaži pot* action that frames the user and the nearest line point. No "you are lost", no direction commands, no rerouting.
- The rule does not claim an *on-route* verdict anywhere; `near` shows nothing or "Blizu poti".

All thresholds live in one exported constants object with the rationale next to each value and are covered by boundary tests. They are **proposals** to be tuned by the field tests in §13 (counter-test: walk 40 m beside a path to see no warning, walk 100 m away to see exactly one).

### 6.4 Constants (initial)

| Constant | Value | Why |
|---|---|---|
| `ACCURACY_REJECT_M` | 100 | beyond this a fix is noise for hiking decisions |
| `ACCURACY_GOOD_M` / `FAIR_M` | 20 / 50 | status chip thresholds |
| `NEAR_BASE_M` / `OFF_BASE_M` | 30 / 50 | line error + wide paths + simplification |
| `OFF_ACCURACY_FACTOR` | 2 | verdict only when error cannot explain it |
| `OFF_MIN_FIXES` / `OFF_MIN_SECONDS` | 4 / 25 | no single-fix warnings |
| `RECOVER_MIN_FIXES` | 2 | quick, calm recovery |
| `GPS_STALE_S` / `GPS_LOST_S` | 15 / 60 | "searching" / "weak or unavailable" |
| `MATCH_WINDOW_M` | −150 … +400 | stability on loops/out-and-back |
| `BACKTRACK_CONFIRM_M` | 50 over ≥ 3 fixes | real turn-back vs jitter |
| `ARRIVAL_M` | 40 (and ≥ 90 % progress for loops) | finish prompt |
| `STALE_RESTORE_HOURS` | 12 | restore asks to finish instead of resuming |
| `TRACK_ACCURACY_FACTOR` | 2 | smoothed track segments below `max(3 m, 2·accuracy)` add no distance (F7-1, was 0.5) |
| `AT_STOP_M` | 10 | a stop is reached from 10 m before it; its planned break is then no longer ahead (F7-1) |
| `JUMP_CONFIRM_FIXES` / `REBASELINE_FIXES` | 3 / 3 | shortcut or wrong-first-fix needs agreeing fixes (F7-1) |

## 7. ETA and progress figures

- **Planned time at a position** `T(along)`: from the plan's schedule: waypoint arrival/departure times are the knots; between knots linear in the leg's own model time (catalogue: additive weights via `allocateSeconds` logic; ORS: leg distance fraction). Breaks are included as planned.
- **Live ETA** = `now + remainingPlannedWalking + remainingPlannedBreaks`, where *remaining planned walking* is `T(end) − T(currentAlong)` minus breaks. **Pace is not extrapolated from the first kilometres**: F6b's timing margin is thin, and a noisy speed estimate would be less trustworthy than the plan. Instead the UI shows the **drift**: `actualMovingElapsed − T(currentAlong)` as "pred/za načrtom X min", and the finish ETA already includes the delay accumulated so far (the walker is behind, so they arrive later; no prediction about getting faster or slower).
- Observed-pace blending is a possible v2 improvement, not specified now (**D7**).
- **Availability (fail-closed, like F6b):** an ETA exists only when the plan has a schedule (catalogue: validated model; ORS: provider duration × pace). Otherwise the card shows distance and elevation only, with no time and no placeholder number. A plan with no departure time still works: the departure is "now" at start, the schedule is rebuilt from the actual start time.
- **Label:** always "približno"; the existing F6b/F5 uncertainty note is shown once in the start sheet; the expanded card says "Ocena temelji na načrtu, ne na vaši hitrosti".
- **Next stop:** the nearest upcoming planned stop/summit with distance and its ETA. Only one line.
- **Sunset:** if ETA > sunset − 30 min, the existing daylight warning wording is reused (no new rule). Walkie never suggests continuing or turning back; it states times.

## 8. Reliability

### 8.1 Permissions

Reuse the F5S helper (`hasServicesEnabledAsync`, `getForegroundPermissionsAsync`, `canAskAgain`). Order: Walkie explanation → OS dialog. Matrix:

| State | Behaviour |
|---|---|
| Granted (While Using) | Start. |
| Not determined | Explanation, then system dialog. |
| Denied, can ask again | Explanation of why it is needed, retry. |
| Denied/blocked | "Odpri nastavitve" (`Linking.openSettings`, exists). The hike screen can still show the route and figures *without* position ("Brez lokacije"): no tracking, no start. |
| Location services off | Prompt to enable; same as above. |
| **Reduced (approximate) accuracy** (iOS) | Detected by consistently huge `accuracy` (> 500 m): "Natančna lokacija je izklopljena" with the settings link. Navigation is not offered with approximate location. |
| Revoked during a hike | Engine stops the subscription, the hike becomes `interrupted(reason: permission)`, banner with settings link; nothing is lost; resume after granting. |
| Never requested | **Never "Always".** The F7 permission is While Using only. |

### 8.2 Screen locking and app lifecycle

| Situation | Foreground-only (F7-1…3) | With D1 (F7-4) |
|---|---|---|
| Screen locks | iOS suspends the app; tracking **stops**. Default: **keep the screen awake while a hike is active** (`expo-keep-awake`, D2), with an overflow toggle and a battery note. On return, a **gap** is recorded and the user relocates. | Tracking continues while locked (blue indicator). Keep-awake defaults **off**, available as a toggle. |
| App backgrounded (home, other app, call) | Same as lock: suspended → gap. | Continues. |
| Phone call / Siri / notification | `AppState` `inactive`: UI pauses updates, no state change. | Same. |
| App killed by the user (swipe) | Hike record persisted → restore card (§9.3). Gap. | Same: With While Using, iOS does not relaunch the app; **tracking cannot continue after a user kill**, and we say so (R3). |
| App killed by the system (memory, crash) | Restore card; gap. | May continue if the OS keeps the background session; otherwise restore card + gap. |
| Low Power Mode | May reduce location frequency; accuracy chip reflects reality, no special handling. | Same + noted in field tests. |
| Time zone / clock change | Planned times use the plan's zone; durations use monotonic differences of fix timestamps. | Same. |

### 8.3 GPS loss

- No accepted fix for **15 s** → "Iščem GPS…" chip. **60 s** → "GPS signal je slab ali ni na voljo": position marker turns hollow at the last known place ("zadnja znana lokacija pred X min"), distances and ETA freeze with the same label, off-route verdict is `unknown`. Banner is one line and not alarming.
- Regain: first `good`/`fair` fix triggers *relocation* (§5.3); a jump while the GPS was lost never counts as distance travelled, the gap is recorded.
- Tunnels, gorges, dense forest, fog: described honestly in the start safety card; no attempt to "predict" the position (no dead reckoning in v1).

### 8.4 Battery

- No continuous high-frequency wake-ups: distance filter, no polling timers other than one 1 s UI tick and persistence throttling (§9.2); map updates throttled to ≤ 1 Hz; follow-camera animation only when the position moves ≥ 5 m.
- Pause really stops the radio (§4).
- **Measured, not assumed:** P0 and the field test record battery %/hour for the proposed configuration with screen locked (D1 path) and screen on (foreground path), at a fixed brightness. Proposed target: **≤ 10 %/h locked** on a recent iPhone. If it is missed, tune the configuration (not the claim) and report it. Numbers are reported in the verification document either way.
- No battery API dependency; the start sheet carries one line ("Naj bo telefon napolnjen; GPS in zaslon porabljata baterijo").

### 8.5 Offline

The hike must run in airplane mode on a saved plan: the line, stats, schedule, stops and position all come from the device (GPS works without data). Apple Maps background tiles may be missing: the screen then shows the line on the plain canvas with the honest note "Zemljevid brez povezave ni na voljo (načrtovano v F8)". A screenshot or export is never presented as offline navigation.

## 9. Persistence and recovery

### 9.1 Active hike record

One file per account, `hike-active-<uid>.json` (expo-file-system via the injected adapter used by the catalogue store), **one hike at a time**. Content (versioned, size-capped):

```
{ v: 1, id, uid, startedAt, state: 'active'|'paused'|'interrupted'|'finished',
  interruption: 'none'|'permission'|'services_off'|'app_restart'|'gps_lost',
  planRef: {kind, planId|null, name},        // for display only; never re-read
  line: NavLine,                             // self-contained copy (≤ ~200 KB: catalogue lines are ≤ MAX_TRAIL_VERTICES)
  schedule: HikeSchedule|null, scheduleStartedAt,
  progress: {furthestAlong, currentAlong, phase},
  pauses: [{from, to|null}],
  track: {points: [t, lat, lon, acc][], gaps: [{from,to,reason}]},
  stats: {movingSeconds, trackMeters},
  lastFixAt, offRoute: {state, since}, acknowledgedSafetyAt }
```

- The `uid` is stored and checked: another account never sees or restores it; sign-out stops the engine and leaves the file for the same account only.
- Corrupt/oversized/unknown-version file → quarantined (renamed), user told, never half-loaded.

### 9.2 Write strategy

Atomic write (temp file → rename) at: start, pause/resume, finish, every **15 s or 10 breadcrumb points** while active, and on `AppState` → `inactive`/`background`. Breadcrumb cap **20 000 points** (≈ 8 h at 1 point/15 m or 30 s, ≈ 600 KB); when exceeded the oldest points are decimated, never dropped silently from the summary distance. A write failure is surfaced ("Pohoda ni mogoče shraniti") and tracking continues in memory.

### 9.3 Restore (no silent restart)

On launch after sign-in, if a record is `active`/`paused`/`interrupted`:
- Home shows a **"Pohod v teku"** card: plan name, time since the last fix, *Nadaljuj*, *Zaključi*, *Zavrži* (the latter with confirmation).
- **Nadaljuj:** re-check permission → restart the subscription → relocate globally → mark a gap `[lastFixAt, firstNewFix]` (its distance is **not** counted as walked by GPS, but route progress continues from the new match). The summary will say "prekinjeno od … do …".
- **Zaključi:** summary from what exists.
- If the last fix is older than **12 h**, *Nadaljuj* is replaced by a prompt to finish (a hike is not assumed to continue the next day).
- A restored `paused` hike stays paused until *Nadaljuj*.
- The engine itself never starts from the persisted state without that tap.

### 9.4 Finish and summary

On finish: stop subscription → flush file → **Summary screen**: planned vs actual moving time and total elapsed, route distance walked (progress), recorded track length (separately labelled), ascent from the profile (catalogue only; ORS: planned total only, not presented as actual), start/finish time, gaps if any, short note that figures are approximate. Actions: *Zapri*, *Izbriši sled*. The finished hike (summary and track) is then **kept locally** in a device-only store (`hike-finished-<uid>-*.json`, account-keyed, not synced, not in saved plans or Firestore) for F9. The summary screen and a *Moji pohodi* area show each stored hike with **Izbriši** (confirm), plus **Izbriši vse sledi**. Sign-out leaves the files for the same account only. Retention beyond manual deletion, a storage cap (proposal: warn above 50 MB, never delete automatically) and what F9 shows are F9 decisions. The record format lets F9 adopt it without migration.

## 10. Safety communication

- **"Pred odhodom" card** (start sheet, once per hike start, one tap "Razumem, začni"):
  1. "GPS je lahko netočen, posebej v gozdu, soteskah, megli in ob previsih."
  2. "Črta na zemljevidu je načrt iz podatkov OpenStreetMap/ORS in se lahko razlikuje od prave poti." (For catalogue routes the existing *Pot ni pregledana* chip and any holds are shown again, using the F6b strings.)
  3. "Preverite vreme in razmere, prenesite ali vzemite zemljevid in povejte nekomu, kam greste." Walkie ne zagotavlja varnosti na poti.
  4. "V sili pokličite 112." (static text only; no SOS function; **D10**)
- **During the hike:** accuracy chip always visible (icon + text, not only colour); every figure that depends on the plan says "približno"; off-route text per §6.3; GPS-lost per §8.3; summary note per §9.4.
- Walkie does not say that the user is safe, on the right trail, or that a decision (continue, turn around) is recommended. It states facts and their uncertainty. The existing preparation/forecast warnings are the only advice-like content, unchanged.
- Copy lives in `hike-strings.ts`; a test scans all F7 strings for forbidden claims (AC-S1).

## 11. Native configuration, dependencies and build impact

| Change | Phase | Reason |
|---|---|---|
| `app.json` `expo-location` `locationWhenInUsePermission` text rewritten (today: *"…Sledenja ni."*, which would be false) | F7-3 | Truthful OS dialog. Info.plist text → **new EAS development build required**. |
| `expo-keep-awake` (SDK-58 aligned via `npx expo install`) | F7-3 | Foreground fallback and the toggle. Small, first-party. |
| `UIBackgroundModes: location` and `expo-task-manager` (`npx expo install`); `startLocationUpdatesAsync` | F7-4 (D1) | Tracking while locked. Android: foreground service notification (secondary platform). **Another dev-client rebuild.** |
| No new map, storage, state or networking dependency | all | Reuse. |
| `expo-sensors` (barometer) | not in F7 (D4) | Optional ORS ascent. |

AGENTS.md rule 14: each dependency above is explained in its PR. EAS builds use the user's account; the user triggers or approves them.

## 12. UI and design (F5P direction)

Full-bleed native map, one bottom card, two floating controls. Forest green, white rounded cards (`radii.card`), `typography.metric` for figures (tabular numerals), `elevation.floating` for controls. No 3D in F7 (F8 adds an optional 3D view, see [F8](F8_OFFLINE_MAPS.md)), no extra chrome.

```
┌──────────────────────────────┐
│ (‹)  Lovrenška jezera    (⋯) │  floating, translucent; ‹ returns to previous screen,
│                              │  hike keeps running; ⋯ = zaslon, načrt, ...
│        ░ map (2D) ░          │
│    ━━━━━━━ walked (forest)   │
│    ┄┄┄┄┄┄┄ remaining (route) │
│        ◉ you  (accuracy ring)│
│                       (⌖)    │  recenter (visible when map was panned)
├──────────────────────────────┤
│ ● GPS dober · ±8 m           │  status chip (icon + text)
│ 4,2 km       ~13:05    +6 min│  remaining · ETA · behind plan
│ preostalo    prihod    za načrtom
│ ▁▂▃▅▆▇▅▃ (profile + marker)  │  catalogue only
│ Naslednji: Koča … · 1,2 km   │
│ [ ⏸ Premor ]        [ Zaključi ]│
└──────────────────────────────┘
```

- **Compact card** (default): status chip, three headline figures (preostalo / predviden prihod / pred-za načrtom), the primary control. **Expanded** (tap or drag handle): prehojeno, višina (po profilu) and preostali vzpon, elevation profile with position marker (reuse the existing `CatalogueProfile` drawing if it fits), next stop, the planned-vs-actual note.
- **Map:** `mapType="standard"`, own position marker and accuracy `Circle` (the native blue dot is *not* used so the dot, progress and off-route verdict come from the same filtered fix and the location manager is not started twice); walked part and remaining part in two tones; start/stop/end markers from existing `MapPins`; follow mode on start, switches off on pan, *recenter* returns; camera framing shows the whole route at start and "Pokaži pot" for off-route.
- **Banners** (one at a time, top of the card): off-route, GPS lost, permission lost, restored-with-gap. Calm tones (`warning`/`amber` tokens), not `error` red except for blocking states.
- **Controls:** ≥ 48 pt targets, usable with one hand and gloves. *Zaključi* is a secondary button and asks for confirmation. Pause is the only prominent control.
- **Accessibility:** VoiceOver labels on every figure ("Preostalo 4,2 kilometra"), live region for banners, no per-second announcements; Dynamic Type up to 200 % with the expanded card scrolling; sunlight contrast (existing palette ≥ 4.5:1); reduce motion respected; haptics supplement, never replace, text.
- **Strings:** Slovenian, in a new `hike-strings.ts` following `trail-strings.ts`.

## 13. Acceptance criteria

**Domain (automated, `packages/shared`)**
- AC-D1 `NavLine` from a catalogue trail (one-way, return-same-way, loop) and from an ORS plan has the authoritative length, correct waypoint positions and `profile = null` for ORS.
- AC-D2 Matching is stable on synthetic tracks: straight, switchbacks, out-and-back overlap, loop, figure-eight crossing; GPS noise (σ = 5, 15, 30 m); **no jump between passes** and no regression of `furthestAlong` from jitter.
- AC-D3 Relocation after a gap/resume picks the right pass using the last progress; at an ambiguous point no progress jump is shown until two fixes agree.
- AC-D4 Fix filter: rejects bad accuracy, non-monotonic time, teleports and impossible speeds; standing still adds < 1 m per minute of recorded distance; gaps never add distance.
- AC-D5 Off-route state machine boundary tests at every constant (§6.4): a 30 s run at 40 m with `a = 10` never warns; a run at 100 m with `a = 10` warns after ≥ 4 fixes and ≥ 25 s; poor fixes neither warn nor clear; recovery after 2 fixes; `a = 40` widens the band to 80 m; resting suppresses repeat haptics.
- AC-D6 ETA: hand-computed fixtures; delay accumulated is added; total independent of GPS noise; unavailable without a schedule (no number, no placeholder); catalogue validated flag respected (fail-closed test).
- AC-D7 Elevation: catalogue remaining/so-far ascent from the profile equals `climbBetween`; ORS never produces remaining ascent; GPS altitude is shown only when its accuracy ≤ 20 m and never summed.
- AC-D8 Persisted record: schema round-trip; unknown version refused; truncated/corrupt file quarantined; foreign `uid` invisible; cap/decimation preserves summary distance.

**Engine and screens (automated, mobile; location source mocked)**
- AC-E1 Permissions matrix in §8.1, including revoked mid-hike and approximate location.
- AC-E2 Lifecycle: start → active → pause (subscription removed; verified by the mock) → resume → finish (subscription removed, file flushed); unmounting the screen does **not** stop the engine; sign-out/account switch does.
- AC-E3 Restore: record present → Home card, no subscription until *Nadaljuj*; stale > 12 h offers finish; discard needs confirmation; foreign account sees nothing.
- AC-E4 Start entry points exist for saved ORS, saved catalogue-trail, unsaved catalogue draft, Planner/Create result; each starts with a self-contained copy (airplane-mode simulated: no network call is made at any point of a hike, verified by failing any `fetch`).
- AC-E5 Existing behaviour unchanged: Planner, Create, Preparation, saved plans, catalogue, `currentPoint` (F5S tests untouched and passing). `npm run verify` green; type-check strict.
- AC-E6 Banners and chips match §6.3/§8.3 (rendered text, accessibility labels, only one banner at a time).

**Safety copy**
- AC-S1 A copy test fails on any F7 string containing a guarantee claim (*varno*, *zagotov*, *gotovo*, *prava pot*, *na pravi poti*, *ne boste zablodili*, …) and requires the safety card items and *približno* on ETA, distance-to-line and elevation figures.
- AC-S2 Unreviewed chip and F6b holds appear on the start sheet for catalogue routes; "preverjena" never appears.

**iPhone (manual, §15)** — T1…T16.

## 14. Phases (after approval; each its own checkpoint, none started)

| Phase | Content | Native/build | Gate |
|---|---|---|---|
| **F7-0 Spike (device, throwaway branch)** | Measure on the user's iPhone: fix rate/accuracy at `High` vs `Balanced` vs `BestForNavigation`; `watchPositionAsync` behaviour on lock; `startLocationUpdatesAsync` + background mode behaviour while locked and after the app is backgrounded; behaviour after a user kill; battery %/h; reduced-accuracy detection. Output: a short report that fixes the constants and settles **D1/D2** with evidence. | Dev-client rebuild with the spike's native flags | Report only; nothing merged |
| **F7-1 Domain** | `packages/shared/src/hike/*`: `NavLine`, fix pipeline, matcher, off-route machine, elevation, ETA, record schema, synthetic-track test harness. | none | `npm run verify`; **PR, mergeable on its own** (pure code, no UI) |
| **F7-2 Engine** | `location-source` wrapper (only importer of `expo-location`), `HikeProvider`/reducer, file store, permission helper extraction, restore logic, `hike` navigation contract with validated params. Dev-only entry to run without final UI. | none beyond F7-3 | Engine tests |
| **F7-3 Navigation UI (foreground)** | Start sheet, hike screen and map, controls, banners, summary, entry points, Home card, strings, permission string, keep-awake. | **Dev-client rebuild** (Info.plist text; `expo-keep-awake`) | iPhone checkpoint #1 (T1–T10); F7-2 + F7-3 as **one feature PR**, draft until the review |
| **F7-4 Background (D1)** | Task-manager task, `UIBackgroundModes`, blue indicator, stop on pause/finish, gap handling, battery measurement; Android foreground service if a device is available. | **Dev-client rebuild** | iPhone checkpoint #2 (T11–T14); own PR |
| **F7-5 Hardening** | Field-test findings, constant tuning, a11y pass, verification record, docs (ROADMAP, ARCHITECTURE, TESTING, API untouched). | none | Final iPhone review, merge on approval |

Order rationale: the pure domain (the riskiest logic) is proven before any native work; foreground navigation is a complete, shippable product by F7-3; background is additive and reversible.

## 15. iPhone acceptance tests

Prerequisites: new EAS development build installed, `npm run device` running ([DEVICE_RUN](../testing/DEVICE_RUN.md)). Any Slovenian location works: use Create/Planner to plan a **1–2 km walk near the tester** (ORS) and, if possible, one catalogue route near them for the elevation profile. A longer real hike is optional but recommended once.

| # | Test | Steps | Pass |
|---|---|---|---|
| T1 | Start from saved ORS plan | Moje poti → Začni pohod → start sheet → safety card → allow location | Safety card shown once; OS permission after Walkie explanation; position appears; no network call needed to start |
| T2 | Start from catalogue-trail plan, saved and unsaved | Načrt pohoda → Začni pohod | Same; unsaved plan hike works; no "preverjena"; unreviewed chip/holds shown |
| T3 | Progress and figures | Walk 300–500 m along the line | Walked + remaining = total (±1 m rounding); position stays on the line; ETA shows "približno"; catalogue profile marker moves |
| T4 | Pause / resume | Pause, walk 100 m, resume | Pause removes the system location indicator; on resume position relocates; paused distance not counted |
| T5 | Off-route, no false warning | Walk 30–40 m beside the line for a minute, then back | No warning |
| T6 | Off-route, real warning | Walk ≥ 100 m away from the line | One banner, one haptic, calm wording, distance with uncertainty; *Pokaži pot* frames you and the line; return → "Spet blizu poti" |
| T7 | Poor GPS | Stand under dense trees / next to a tall building / indoors | Accuracy chip degrades with text; after 60 s "GPS slab"; no off-route verdict; figures labelled as last known |
| T8 | Permission changes | Revoke location in Settings mid-hike (and switch to approximate) | Hike is not lost; banner with settings link; resume after granting; no crash |
| T9 | App switch and call | Open other apps, take/simulate a call, return | Hike intact; gap recorded if tracking paused (foreground path) or none (D1 path) |
| T10 | Kill and restore | Swipe-kill the app mid-hike, reopen | Home "Pohod v teku"; nothing tracks until *Nadaljuj*; gap marked; *Zaključi* and *Zavrži* work; second account sees nothing |
| T11 | Screen lock (D1) | Lock for 5+ minutes while walking | Tracking continues (blue indicator); on unlock track continuous; no gap |
| T12 | Battery (D1/foreground) | Walk 60 min, locked (D1) and screen-on (foreground), brightness fixed | Report %/h for each; ≤ 10 %/h locked is the proposed target; otherwise tune and record |
| T13 | Airplane mode | Enable airplane mode before starting a saved plan | Line, dot, figures work; map note shown; no error dialogs; no request made |
| T14 | Finish | Walk to the end; also finish 300 m early | Arrival prompt (never auto-finish); early finish asks to confirm; summary correct; subscription ends, indicator gone; kept locally and deletable (D8) |
| T15 | Accessibility and layout | VoiceOver on; Dynamic Type 200 %; 320 pt width (SE) | Figures read sensibly, banners announced once, card scrolls, nothing clipped |
| T16 | Regression | Planner, Create, saved plans, preparation, F6C discovery, F5S "my location" | Unchanged |

Android is secondary: run T1–T10, T13 on a device if one is available; otherwise state it as unverified (as for F6/F6b).

## 16. Risks

| # | Risk | Likelihood / impact | Mitigation |
|---|---|---|---|
| R1 | **Out-and-back, loop and switchback matching** jumps between passes → wrong progress, wrong off-route | High / High | Windowed matcher with phase state and backtrack confirmation; synthetic-track suite (AC-D2/D3) before any UI; field test T3/T6 |
| R2 | **False off-route warnings** (forest GPS, simplified lines, wide paths) erode trust; **missed** warnings reduce usefulness | High / Medium | Accuracy-scaled band, multi-fix + time rule, uncertain zone; constants tuned in the field; wording that states possibility |
| R3 | **iOS background behaviour**: While Using + background mode keeps tracking only while the app is alive; a user kill stops it; system kills are possible; `watchPositionAsync` alone may not deliver in the background | Medium / High | P0 spike on device before D1; explicit gap model; restore card; honest copy ("Sledenje se ne nadaljuje, če zaprete aplikacijo") |
| R4 | **Battery drain** (screen on or High accuracy) | High / Medium | Distance filter, pause stops GPS, measured target, keep-awake off by default in D1 path, field measurement reported |
| R5 | **ORS plans have no elevation profile** → weaker elevation than catalogue | Certain / Low | Honest labelling; no remaining ascent; barometer deferred (D4); ORS planning untouched |
| R6 | **ETA trust**: F6b timing margin is thin; ORS×pace is generic | Medium / Medium | Plan-based ETA, drift shown, "približno" everywhere, no extrapolated speed |
| R7 | **User over-trusts the line/GPS** (the safety risk of this milestone) | Medium / Severe | §10: card, wording, no guarantee claims, copy test, no routing advice; line "may differ" stated; no on-route verdict |
| R8 | **Permission string / native rebuild** forces a new EAS build; foreground-only builds were previously reused | Certain / Low | Plan the rebuild at F7-3; user approves the build |
| R9 | **Persistence failure or corruption** loses a hike | Low / Medium | Atomic writes, quarantine, caps, surfaced errors, tests (AC-D8) |
| R10 | **Privacy of tracks** (home start points) | Low / Medium | Device-only, no sync, kept locally for F9 (D8 approved) with per-hike and delete-all, no logs of coordinates, no telemetry; account-keyed |
| R11 | **Map offline** blank tiles may look like a bug | Medium / Low | Explicit note, line on plain canvas; F8 |
| R12 | **Testing outdoors** is slow; ORS plans only exist in Slovenia | Medium / Low | Synthetic-track harness covers logic; field tests use a short local walk |
| R13 | Two location consumers (native dot + ours) or screen unmount leaving GPS running | Low / Medium | Single `location-source`; engine above navigation; AC-E2 verifies removal on every stop path |

## 17. Decisions requiring approval

Recommended answers first; each can be accepted, changed or declined.

| # | Decision | Recommendation |
|---|---|---|
| **D1 ✔ approved (verify first)** | **Background tracking.** Roadmap/brief exclude it "until separately approved". Approve a *session-scoped* background mode (While Using, only during an active hike, blue indicator, stops on pause/finish, no "Always", no relaunch)? | **Approved; F7-0 verifies requirements and limitations on the device first.** A hiker's phone is mostly locked in a pocket; foreground-only is usable only with the screen on. If declined, ship F7-1…3 with keep-awake and an explicit limitation. |
| **D2** ✔ | Keep the screen awake while a hike is active | **Default on in the foreground-only path, default off (toggle) with D1.** Needs `expo-keep-awake`. |
| **D3** ✔ | Dev-client **rebuild** at F7-3 (permission text, `expo-keep-awake`) and again at F7-4 (`expo-task-manager`, background mode) | **Approve both.** EAS builds are triggered by the user. |
| **D4** ✔ | ORS elevation: show total only (and GPS altitude when accurate) vs adding ORS `elevation=true` (changes ORS planning) vs barometer (`expo-sensors`) | **Total only in F7.** Re-open barometer later; do not touch ORS planning. |
| **D5** ✔ | Off-route constants (§6.4) and one-haptic policy | **Approve as initial values**; tuned by the field tests, changes recorded in the verification document. |
| **D6** ✔ | Position marker: own marker + accuracy circle (recommended) vs native blue dot | **Own marker**, single filtered source. |
| **D7** ✔ | ETA: plan-based with accumulated delay (recommended) vs observed-pace blending | **Plan-based + drift in v1**; blending needs data from real hikes. |
| **D8** | Keep the finished track/summary on the device after the summary (for F9) | **APPROVED (changed from "No"): keep locally, deletable, never uploaded.** |
| **D9** ✔ | Quick-start from catalogue Route Details (default plan settings) | **Not in F7.** A plan is the entry (planning stays one coherent step). |
| **D10** ✔ | Static "V sili pokličite 112." line on the safety card (information only, no SOS feature) | **Approve.** Wording reviewed. |
| **D11** ✔ | PR structure | **F7-1 domain as its own PR; F7-2+F7-3 as one draft feature PR until the iPhone review; F7-4 its own PR.** |
| **D12** ✔ | Android: a secondary platform, verified only if a device is available | **Approve** (as for F6/F6b). |

## 17c. Implementation status (2026-12-10)

On 2026-12-10 the user reported having tested F7 on their iPhone, including background GPS tracking, and that everything they tested works as expected, and approved moving forward. **Recorded as an overall approval only: the individual checklist cases, measurements (fix rates, battery %/h, relaunch behaviour) and device/OS versions were not itemised and are not claimed here.**

- F7-0 spike tool (PR #32, **closed as archived/unverified, not merged**; branch `spike/f7-0-gps-feasibility` preserved): its quantitative questions (fix rate per accuracy setting, battery %/h, relaunch after a kill) were never measured with the spike tool; the branch and F7-0 spike notes (on the preserved PR #32 branch `spike/f7-0-gps-feasibility`, docs/testing/F7_0_SPIKE.md) are preserved.
- F7-1 domain logic: merged, PR #33 (`612b9d9`); [F7_1_DOMAIN.md](../testing/F7_1_DOMAIN.md).
- F7-2/F7-3 foreground navigation, local recording and recovery: merged, PR #35 (`3eeea7a`); [F7_3_FOREGROUND.md](../testing/F7_3_FOREGROUND.md).
- F7-4 background tracking: merged, PR #36 (`f58e6d5`), **still behind the development gate** (`WALKIE_F7_BACKGROUND` build + `EXPO_PUBLIC_F7_BACKGROUND`); production enablement is a separate step, see [F7_PRODUCTION_READINESS.md](../testing/F7_PRODUCTION_READINESS.md); [F7_4_BACKGROUND.md](../testing/F7_4_BACKGROUND.md).
- F7-5 reliability hardening (automated fuzz/chaos/a11y tests, three fixed defects): merged, PR #37 (`1bd9683`); [F7_5_HARDENING.md](../testing/F7_5_HARDENING.md). No constant tuning without field data.
- F7-6 production readiness: merged, PR #38 (`a4099d3`); background tracking stays disabled in production; [F7_PRODUCTION_READINESS.md](../testing/F7_PRODUCTION_READINESS.md).

## 17b. F7-0 outcome

No spike measurements exist. The user's overall iPhone approval of F7 (see §17c) is the only device evidence; the constants in §6.4 therefore remain proposals and the F7-0 hypotheses (§8.1, §8.2, §11, R3) are neither confirmed nor refuted in detail.

## 18. Out of scope (unchanged and explicit)

3D navigation and offline map tiles and packs (both now F8, see [F8](F8_OFFLINE_MAPS.md)), history, statistics and sync (F9), SOS/emergency, voice or turn-by-turn guidance, automatic rerouting and "return to start" routing, dead reckoning, wrong-direction detection, auto-pause by speed, sharing/social, smartwatch, "Always" location, new backend endpoints or Firestore fields, changes to ORS planning, catalogue data or the F6b timing model.

## 19. Documentation to update at implementation

ROADMAP (F7 row/status), NEXT_STEPS, ARCHITECTURE (hike module, location-source), TESTING (F7 coverage and commands), a new `docs/testing/F7_VERIFICATION.md` (commands, T1–T16 evidence, spike report, battery numbers, tuned constants), `docs/testing/DEVICE_RUN.md` (new dev-client requirement), and the app permission copy. The brief's and AGENTS.md's "background tracking excluded" statements were amended with this approval (rev. 2).
