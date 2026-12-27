# UI1 — "Moje poti" with three tabs

Status: **Approved by the user on 2026-12-24 (including the "Not in UI1" list). Implemented; iPhone check pending; saving, "+ Nova pot" and "Uredi pot" changed in [UI6](UI6_NOVA_POT.md)**
([verification](../testing/UI1_VERIFICATION.md)).
Baseline: `main` @ `77c55a9`. Design: [5 Moje](../design/openpencil/exports/5-moje.jpg) and
[6.1 Brez načrtov](../design/openpencil/exports/6-posebna-stanja.jpg), approved 2026-12-24.
Builds on: [F2 saved plans](F2_SAVED_PLANS.md), [F3 planner](F3_PLANNER.md),
[F6b trail plans](F6B_CATALOGUE_TRAIL_PLANNING.md), [F7 hikes](F7_LIVE_GPS_NAVIGATION.md).

## 1. Goal

One place for the user's own routes, reached in one tap. Today, saved plans are behind Profile, completed hikes are
one screen deeper, and favourites are a filter on Home. The saved plans screen also holds a save form and sync controls.

## 2. Scope

| Part | Today | UI1 |
|---|---|---|
| Middle tab | "Načrtuj pot" opens the Planner | "Poti" opens "Moje poti" |
| **Načrti** | `SavedPlansScreen` | Next hike as a large card, other plans as rows |
| **Opravljeni** | separate `hikeHistory` screen | Year totals and the list of finished hikes |
| **Shranjene** | "Priljubljene" filter on Home | List of favourite routes |
| Saving a Planner route | form on "Moje poti" | "Shrani v Moje poti" under the result in the Planner |

Nothing changes in the stored data, Firestore rules, the API, routing or hike tracking. No new dependencies.

**Not in UI1**
- "Dodaj pohod" (manual entry). It needs a new kind of record, which F9 must define.
- "Priprava 6/9" on the plan card. The number of items depends on the forecast, and preparation still lives in three
  places. The button is "Odpri" until the "Priprava" step.
- The relief map on the plan card. The app shows only one native map at a time, so the card draws the route line instead.
- Merging the Planner and Create ("Nova pot" step), and changes to Home, including its "Priljubljene" filter.

## 3. Behaviour

### 3.1 Navigation
- "Poti" is selected on "Moje poti" and on the planning screens (Planner, Create, trail plan, preparation).
- "+ Nova pot" (Načrti tab) opens Create, unless the Planner was used last. Then it returns there, so unfinished work
  is never hidden. This is the rule of today's tab, with Create as the new default.
- The `hikeHistory` destination is removed. `savedPlans` takes an optional tab: `plans`, `completed` or `saved`.
- The chosen tab is kept while the app runs. The "Moje poti" card is removed from Profile.

### 3.2 Načrti
- **Next hike:** the plan with the earliest hike date that is today or later (Europe/Ljubljana). The date is the
  planned departure, or the request date for an ORS plan without a departure time. Without such a plan there is no
  large card.
- The card shows date and departure, name, distance, ascent and time, then "Odpri" and "Začni pohod".
- **Other plans:** upcoming first by date, then undated, then past (newest first). Each row shows the route line, name,
  figures and date, or "Brez datuma". A tap opens the plan. "…" offers "Začni pohod" and "Izbriši".
- Figures come only from the stored plan. A missing ascent or time is left out, never estimated.
- Catalogue trail plans keep the "Nepregledano" label.
- Opening still asks before it replaces unfinished work. Deleting still asks and also removes packing progress.
- Unreadable or newer plans stay visible as a row that says so.
- Sync status shows only when something needs attention (offline, error or conflict), with "Poskusi znova".

### 3.3 Opravljeni
- Totals for the chosen year: number of hikes, distance and ascent. The chevron changes the year if there is more than one.
- Distance is the distance along the route, or the recorded track if that is missing (as in today's list). Ascent uses
  only hikes with a measured profile ascent. If some hikes have none, the label says "vzpon (n od m pohodov)".
- A row shows name, distance, moving time and date. A tap opens the existing summary, which has "Izbriši sled".
- "Izbriši vse sledi" stays at the end of the list, with its confirmation (F7 D8), and so does the note
  "Sledi so shranjene samo na tem telefonu."
- Row drawings use the recorded track. Nothing is uploaded.

### 3.4 Shranjene
- Favourites in their stored order, with name, figures and a filled heart that removes the route. A tap opens its details.
- A favourite that is no longer in the catalogue stays listed as unavailable and can be removed (as on Home today).

### 3.5 Saving in the Planner
- After a calculation: name field and "Shrani v Moje poti". For an opened plan: "Shrani spremembe" and "Shrani kot kopijo".
- All F2 rules move unchanged: choosing another route detaches the opened plan, a plan changed or deleted elsewhere is
  never overwritten, and packing progress follows the saved plan.

### 3.6 Empty, loading and error states
- Načrti: "Kam greš naslednjič?" with "Najdi pot" (opens "Vse poti" since [UI4](UI4_VSE_POTI.md); Raziskuj before). Opravljeni: "Tu bodo tvoji pohodi."
  Shranjene: "Shrani pot s srcem." with "Najdi pot".
- An empty state never appears while data is loading or after a read error. An error shows a message and a retry.

### 3.7 Accessibility
Tabs use the `tab` role with a selected state. Targets are at least 48 pt. Icon buttons have names that include the
plan or route. Rows wrap at 200 % text size.

## 4. Acceptance criteria

| # | Criterion | Test |
|---|---|---|
| AC1 | "Poti" opens "Moje poti"; "+ Nova pot" follows §3.1; `hikeHistory` is rejected | navigation, App UI |
| AC2 | Next hike and order are right for dated, undated, past and same-day plans, across midnight in Ljubljana | unit |
| AC3 | ORS and trail plans open, start and delete as today, with the same confirmations | UI |
| AC4 | Year totals are right, including missing ascent, several years and no hikes | unit |
| AC5 | Finished hikes open, delete one and delete all | UI |
| AC6 | Favourites list, remove, open, and show unavailable routes | UI |
| AC7 | Every F2 save, copy, detach and conflict case passes in the Planner | existing tests, moved |
| AC8 | Loading, empty, error, offline and conflict states follow §3.2 and §3.6 | UI |
| AC9 | Existing stored plans, hikes and favourites load without migration | unit, UI |

The tests that reach the Planner through the "Načrtuj pot" tab (6 files) and the tests of the old save form change
because this specification changes that behaviour. Their other assertions stay as they are.

## 5. Order of work

1. Move saving into the Planner (AC7).
2. Date order and year totals as pure functions (AC2, AC4).
3. The three tabs (AC3, AC5, AC6, AC8, AC9).
4. Tab bar and navigation (AC1), then `npm run verify` and an iPhone check with `npm run device`.
