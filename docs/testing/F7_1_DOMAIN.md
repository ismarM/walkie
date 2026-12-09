# F7-1 — Navigation domain logic: verification record

Status: implemented, **no device involved**. Pure TypeScript in `packages/shared/src/hike/`; deterministic fixtures in `packages/shared/test/hike-fixtures.ts`. Spec: [F7 §5–§7](../product/F7_LIVE_GPS_NAVIGATION.md).

## What exists

| Module | Responsibility |
|---|---|
| `constants.ts` | Every threshold in one object (the field-test tuning surface). |
| `nav-line.ts` | `NavLine` (scaled distances, return-same-way expansion, loop flag, profile). |
| `sources.ts` | Catalogue trail plan and ORS plan → `NavLine`, plan alongs, `PlanTimeline` (profile-weighted inside legs; none without a schedule). |
| `track.ts` | Fix filter: accuracy classes, rejection reasons, teleport/speed jumps with re-baseline, gaps, track distance. |
| `matcher.ts` | Windowed matching (−150…+400 m), relocation, ambiguity without a prior, confirmed shortcuts and turn-backs. |
| `off-route.ts` | State machine (near/uncertain/off/recovered/unknown), renotify, resting haptics, 60 s GPS-lost. |
| `eta.ts` | Plan + accumulated delay, drift, next stop. No pace extrapolation. |
| `engine.ts` | One pure reducer (`stepHike`) over start/pause/resume/restore/finish/fix/tick/acknowledge, and `viewOf` for UI figures. |

## Fixtures (seeded noise, no network)

straight 3 km, switchbacks (15 m between parallel legs), 4 km loop, out-and-back 6 km expanded, figure-eight, a synthetic catalogue trail with profile (10 km, return and stops), an ORS line. `walk` and `walkXY` generate fixes with Gaussian noise from a seeded PRNG.

## Scenarios covered

Poor GPS (80 m accuracy far from the line: no warning, no progress change), location jumps (teleport, impossible speed, three consistent far fixes re-baseline, disagreeing ones do not), pauses (excluded from elapsed time, no bridged distance, relocation on resume), restore (JSON round trip, interruption gap, global rematch), route ambiguity (out-and-back at a mid-route start, trailhead start, return pass vs outbound pass, loop start = end, figure-eight crossing after a pause, parallel switchback legs, shortcut across a loop confirmed after three fixes), off-route (40 m beside the path: none; 100 m away: exactly one), GPS loss (60 s), arrival once (loop needs progress), ETA (on schedule, behind, paused, at a stop, next stop, no schedule).

Mutation check done by hand: changing `OFF_MIN_FIXES`, `WINDOW_BACK_M`, `JUMP_CONFIRM_FIXES`, `BACKTRACK_FIXES`, `AT_STOP_M` or `MAX_SPEED_MPS` makes at least one test fail.

## Findings that changed the spec (see its constants table)

1. Track-distance threshold `max(3 m, 0.5·accuracy)` let GPS wander count as walking (≈ 400 m in 6 min at 15 m accuracy). Now `1·accuracy`.
2. GPS noise lengthens a recorded track by ≈ 3–6 %; therefore headline distances come from the route match and the raw track length stays a separate, labelled figure (as specified).
3. At the first fix on a switchback the geometrically closest leg is not necessarily the walked one; relocation now prefers the member of the pass that continues the prior (or the start).

## Independent review (PR #33) and what it changed

A reviewer who had not seen the implementation found six confirmed bugs the first suite did not catch. All are fixed with regression tests:

1. `viewOf` showed GPS "lost" at the very start and after every resume → "searching" first, "lost" only 60 s after tracking began (`activeSince`).
2. Standing still with realistic noise (accuracy 15, σ 10 m) added ≈ 3 km in 20 min → distance is now counted between smoothed positions (mean of 3 fixes) at least `max(3 m, 2·accuracy)` apart, and not at all while the device reports it is standing (speed < 0.3 m/s). Now ≈ 90 m without a reported speed, ≈ 0 with one.
3. Moving time was 0 for slow walkers at fair accuracy → moving time follows the reported speed when there is one.
4. One fix with a future timestamp locked out all later fixes → three fixes that agree among themselves re-baseline.
5. The first fix on switchbacks matched the leg 250 m up → without a prior the start is preferred within the noise.
6. iOS speed −1 (unknown) suppressed the renotify haptic → treated as unknown.

Also changed after review: the planned break of a stop leaves the remaining time on reaching it (within 10 m), not 25 m before; a device that reports standing does not creep forward; relocation weighs distance; the `relocated` notice is not sent for the first match; `buildTimeline` rejects infinite values; tests that depended on the constants they test now use literals (a mutation check found two such tests pass for the wrong reason).

Known remaining behaviour the review raised: after the 60 s GPS-lost reset a hiker who is still off the line needs four fixes and 25 s again and gets a second "enter" alert (spec §8.3 says no verdict while unknown; decision for the field tests). A noisy walk along parallel switchback legs can still jump by a leg pair after three agreeing fixes.

## Known limits (not hidden)

- All thresholds are still proposals; only outdoor walking validates them (F7 §13).
- Matching uses 2D geometry only; very wide or poorly mapped paths can be 30 m+ from the drawn line (hence the uncertainty bands).
- A hike started mid-route on an out-and-back stays "position undetermined" until the walker moves ≥ 10 m in one direction.
- No device, background or UI behaviour is verified by F7-1.
