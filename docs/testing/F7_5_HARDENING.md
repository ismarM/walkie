# F7-5 — Reliability hardening (automated, device-independent)

Status: **automated tests only; nothing here proves behaviour on a physical iPhone.** PR #37, stacked on F7-4 (#36, merged). It deliberately contains no field tuning: constants, battery numbers and background delivery stay blocked on the F7-0/F7-3/F7-4 iPhone results.

## What was added

| Area | Test | What it enforces |
|---|---|---|
| Engine property/fuzz | `packages/shared/test/hike-6-fuzz.test.ts` | 5 line shapes (straight, switchbacks, loop, out-and-back, figure-eight) × 40 seeded hostile streams (garbage accuracy/speed, future/backwards/duplicate timestamps, 20 km teleports, poles, pauses, restores, dropped and duplicated fixes): never throws; every figure finite and inside bounds; moving ≤ elapsed; track distance never decreases; gaps never end before they start; breadcrumbs ≤ cap; every state the engine produces serialises and loads again identically (save/load every 25th event changes nothing); same stream ⇒ same state; a 12 h stream stays under the record size limit. |
| Controller chaos | `apps/mobile/test/hike-chaos.test.ts` | 120 seeded runs of 70 random actions (begin with/without background, pause, resume, finish, discard, app state changes, permission flips, OS refusal, OS ending its task, full-disk writes, process kill, account switch, retry, continue, GPS fixes good/poor/far). After every action: nothing tracks unless a hike is running; the OS task and session marker exist only while a hike runs (or is restorable); a running hike tracks by exactly one mechanism and the claim matches reality; at most one foreground subscription; the active record is never unreadable; no active record after finish; no unhandled rejection; teardown leaves no task, marker, journal or record. Mutation-checked (dropping the pause stop, or the background release on discard, fails it). |
| Accessibility | `apps/mobile/test/HikeA11y.ui.test.tsx` | Every pressable/switch on the start sheet (with the experimental switch), active, expanded options, paused and restore screens has a role and a non-empty accessible name. Mutation-checked. |
| Controller input hygiene | `hike-controller.test.ts` | A fix stamped > 2 min in the future (clock glitch), before the session began (cached position) or with a NaN time never reaches the engine and never locks tracking out. |

## Defects the new tests found (all fixed, regression tests added)

1. **Negative gap durations**: a fix stamped in the future followed by a pause (or the stale-time re-baseline) recorded a gap whose end preceded its start, which would corrupt the summary's interruption list. `track.ts` now clamps the start.
2. **`closeSummary()` outside the summary** reset the controller while a location subscription was alive, leaving a hidden tracker. It now acts only in the `finished` phase.
3. **Future-stamped or cached fixes** could enter the engine (a one-day-ahead timestamp became a "last fix" and made real fixes look stale). The controller now refuses them (`FUTURE_FIX_MS` 120 s, `CACHED_FIX_MS` 5 s, both proposals).

## Not done here (needs the iPhone or a decision)

- Any change to the GPS/off-route/ETA constants (field data needed).
- Battery measurements and background delivery behaviour (F7-0/F7-4 checklists).
- VoiceOver walkthrough on a device (the test checks names and roles, not the spoken experience).
- Off-route haptic while locked, Android, map-tile offline behaviour.
