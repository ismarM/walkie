# F7-2/F7-3 — Foreground navigation: what exists and the shortest iPhone test

Status: **merged (PR #35, `3eeea7a`). Automated tests plus the user's overall iPhone approval of F7 on 2026-12-10 (tested F7 including background tracking, everything tested works as expected; individual cases below not itemised, so none is claimed individually).** Spec: [F7](../product/F7_LIVE_GPS_NAVIGATION.md). Background tracking is **not** part of this change: the F7-0 spike (#32) is unverified on a device, nothing here uses `startLocationUpdatesAsync`, `expo-task-manager`, a background mode or "Always" permission.

## What a user can do

| Step | Where |
|---|---|
| Start a hike from a **saved plan** (ORS plan or catalogue-trail plan) | Moje poti: "Začni pohod: …" |
| Start from a **planned hike** without saving it | Načrt pohoda (catalogue trail), Planner result, Create route result: "Začni pohod" |
| Start sheet: plan name, distance, planned time, map preview, sunrise/sunset (existing card), **"Pred odhodom"** (4 statements, static 112), battery and foreground notes | `HikeScreen` |
| Permission only now, with the explanation first; refusal explains and offers Settings | start sheet |
| Live: 2D map (Apple MapKit, `standard`), route, walked part, position + accuracy circle, GPS chip, walked / remaining / ETA, drift vs plan, next stop, profile height | `HikeScreen` |
| One banner at a time: interrupted, imprecise location, GPS lost, off-route, far-from-start, determining position, arrival, gap, recovered, save error | `hike-view-model.ts` |
| Pause (GPS fully stopped) / resume / finish (asks first) / recenter / fit route / keep-screen-on toggle | active card |
| **Local recording** of the track while active; on finish a summary (route progress and recorded track length are separate, labelled figures) | active card, summary |
| **Recovery**: the record is saved at start, pause, resume, finish, every 15 s / 10 crumbs and when the app goes to the background; after a kill Home offers **"Pohod v teku"** (Nadaljuj / Zaključi / Zavrži). Nothing resumes by itself; older than 12 h only "finish" | Home card |
| **Moji pohodi**: finished hikes stay on the phone (for F9), delete one or all | Moje poti → "Moji pohodi" |

## Foreground-only means (stated to the user, not hidden)

iOS suspends the app when the screen locks or another app opens, so tracking stops and the return marks a gap ("Sledenje je bilo prekinjeno od … do …"). The screen stays on while a hike runs (default on, one toggle, battery note). Background tracking is only possible after the F7-0 spike is verified on the iPhone and F7-4 is approved.

## Build impact

`app.json` permission text changed (it said "Sledenja ni"; now truthful about the hike, and that nothing is tracked in the background) → **new EAS development build required**. New direct dependency `expo-keep-awake ~58.0.4` (already installed transitively by `expo`; declared because the app imports it; keeps the screen awake during a hike). `expo`/`expo-file-system` patch bumps come from PR #34.

## Shortest iPhone checklist (about 40 minutes; one short outdoor walk)

1. New dev build installed. Open Moje poti → "Začni pohod" on a saved **catalogue** plan. Check the 4 "Pred odhodom" lines, then "Razumem, začni" → allow **While Using**. Screen stays awake; dot and "GPS: …" chip appear.
2. Walk ~10 min outdoors: dot follows, "Prehojeno" rises, "Preostalo" falls, ETA says "približno", no banner on a clear path.
3. Walk ~40 m beside the path for a minute: **no** warning. Walk ~100 m away for a minute: **one** warning with "Morda … (približno … m)" and one vibration. Return: "Spet blizu poti".
4. Pause: the location arrow in the status bar disappears; Nadaljuj: it returns.
5. Lock the phone for 2 minutes, unlock: a gap note appears and the position recovers. Repeat with another app in front.
6. Swipe Walkie away, reopen: Home shows **"Pohod v teku"** and tracking is **not** running until you press Nadaljuj.
7. Airplane mode: start a hike from a saved plan; the line is shown without map tiles, figures still work.
8. Settings → Walkie → Location → Never during a hike, return: the "dostop do lokacije" banner with "Odpri nastavitve".
9. Zaključi pohod → summary → Moje poti → Moji pohodi shows it → Izbriši.
10. Repeat 1–2 once from an **ORS** plan (Planner result, "Začni pohod"): ETA is present, no "remaining ascent" line (ORS has no profile).

Record: iPhone model/iOS, plan used, what each step showed, any false or missing warning (with approximate distance), battery % at start/end of the walk.

## Independent review (PR #35) and what it changed

Found and fixed with regression tests: tracking staying silently dead after permission was granted again; a failed finish leaving a "running" zombie; a save racing the finish/discard write resurrecting the active record; finishing a restored hike counting hours of dead time; "Nadaljuj" then "Zavrži" bricking the next start (epoch checks after every await); off-route warning count lost on restart; unsaved plans getting a fabricated plan id; the history list error reusing the wrong copy; the start-sheet map mounting while hidden; account file-prefix collisions (`.` separator); "Pot ni pregledana" now shown on the start sheet for catalogue plans; walked/remaining labelled "približno".

Not done (documented): the "Prihod velja za <date>" note and a "Shrani načrt" offer on the start sheet; the save-error banner has the lowest priority; no tick runs in the restore card.

## Known limits

- Foreground only (see above); no offline map tiles (F8); catalogue holds/unreviewed notices are shown by the plan screen, not repeated on the start sheet.
- All thresholds are still proposals (F7 §13).
- "Pokaži pot" fits the whole route (it does not yet frame the nearest line point).
- Planner/Create unsaved plans use a one-time id; the hike keeps its own copy and never changes the plan.
