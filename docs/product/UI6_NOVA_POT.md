# UI6 — "Nova pot", one screen for planning your own route

Status: **Approved 2026-12-27, with new points at the end of the route. Merged as #52 (`dcb1967`); iPhone check pending.**
Verification and iPhone steps: [UI6_VERIFICATION](../testing/UI6_VERIFICATION.md).
Baseline: `main` @ `efe084c`. Design: [3 Načrtuj](../design/openpencil/exports/3-nacrtuj.jpg) (first two screens), approved 2026-12-24.
Builds on: [F4 stops](F4_POI_STOPS.md), [place search](LOCATION_SEARCH.md), [UI1](UI1_MOJE_POTI.md), [UI2](UI2_PRIPRAVA.md), [UI5](UI5_PODROBNOSTI_POTI.md).

## 1. Goal

Pick points on the map, see the route, tap "Naprej". The route calculates **by itself**.

Today two screens do this. "Načrtovalnik" takes a start and an end, "Ustvari svojo pot" takes up to 10 points. Each has its own unfinished
work, its own save form and its own "calculate" button.

## 2. Scope

| Part | Today | UI6 |
|---|---|---|
| Screens | "Načrtovalnik" and "Ustvari svojo pot" | one, "Nova pot" |
| Calculation | "Načrtuj pot" / "Izračunaj pot" | by itself, about 1 second after the last change |
| Unfinished work | two separate drafts | one |
| Place search | a card with buttons for start, end and between | a field above the map that opens the results |
| New point | goes before the end | becomes the new end; a tap on the line can add one in between |
| Undo | back to the last calculated points | one step back for every change of points |
| Order of points | up and down arrows | drag the handle; a tap on a point shows the other actions |
| Saving, date, weather, "Začni pohod" | on these screens and in "Priprava" | only in "Priprava" |
| Daily weather and points of interest under a "Načrtovalnik" result | shown | removed; "Priprava" has hourly weather, "Ob poti" has huts and water |

One small addition to our API (section 4). No change to the format of saved plans, Firestore rules, catalogue or gRPC. No new packages and
**no new iPhone build**.

**Not in UI6:** changes to "Priprava" or the 3D view, names for points tapped on the map, there-and-back or round routes in one tap, calculation
without a connection, and keeping unfinished work after the app is closed (it is lost today too).

## 3. The screen

### 3.1 Top to bottom
1. **Map** over the whole screen, with Back and "Dodaj kraj ali tapni zemljevid" on top. The tab bar is hidden, as in the design.
2. On the map: numbered points, the line, "Razveljavi", "3D", "Ob poti" and the map data credit. "Pokaži celo pot" appears only when part of
   the route is out of view.
3. **Panel** at the bottom with the points in order: number, name, handle. A long list scrolls inside the panel, so the map stays visible.
4. **Razdalja · Vzpon · Čas hoje**, with "Ocena" next to them. A tap opens "O izračunu": the length and time of each part, today's notes about
   the time and ascent estimates, and the sources.
5. **"Naprej"** opens "Priprava". It works only when the line matches the points.

"Ob poti", "3D", "Pokaži celo pot" and "O izračunu" are not in the design image. They stay because the app has these functions today.
"Razveljavi" is there because a wrong tap on the map is easy to make. Buttons that cannot do anything yet are hidden, so an empty map shows only the search.

### 3.2 Points
- The first tap is the start, the second is the end. Each later one **becomes the new end**, so the numbers follow the order of taps.
- A tap on the line asks: "Vmesna točka" (between the two neighbouring points) or "Nov cilj". This also lets a round route end at its start.
- "Razveljavi" takes back the last change of points: added, moved, replaced, removed or everything cleared.
- A place from the search also becomes the new end. The message "Dodano" offers "Premakni pred prejšnji cilj".
  "Moja lokacija" is in the search, and location is requested only when it is tapped.
- A tap on a point, in the panel or on its pin: "Zamenjaj", "Premakni gor", "Premakni dol", "Dodaj kot nov cilj", "Odstrani". VoiceOver can move and
  remove points too, so nothing needs dragging. "Dodaj kot nov cilj" on the start makes a round route.
- A point tapped on the map is called "Izhodišče", "Cilj" or "Vmesna točka"; its number is next to the name and on the pin. Its coordinates are in
  its actions.
- "Začni znova" removes everything after a question.
- The map moves to the whole line the first time it appears and when a plan is opened. Later it moves only if the new point or line is out of view.

### 3.3 "Ob poti"
A sheet with today's search for huts, shelters, water and viewpoints. It still runs only when asked, shows the added distance and time before a
stop is accepted, and has one undo.

## 4. Automatic calculation

- It starts **1 second after the last change**, when there are at least two points and no two neighbouring points are equal.
- A new change stops the calculation that is running. An old answer can never replace a newer one.
- One phone starts **at most one automatic calculation every 3 seconds**. The last 10 results are kept while the app runs, so going back to
  earlier points needs no request.
- During a calculation the previous line is dashed and its figures are pale. "Naprej" waits.
- A failed calculation is **not repeated by itself**. The user gets "Poskusi znova", or can change a point.
- Opening a saved plan calculates nothing. It shows the saved line until a point changes.

**Why these limits:** openrouteservice's [free plan](https://openrouteservice.org/plans/) allows 2,000 routes a day and 40 a minute (checked
2026-12-27). The key is shared by everyone who uses the app.

**API:** each calculation today also asks Open-Meteo and Overpass, and waits for them for up to 8 seconds. The new screen does not show those
answers. The app will send `"routeOnly": true`, and the server will then return only the route, with weather and points of interest as `unavailable`.
Without the field nothing changes. When openrouteservice says that there were too many requests, the server returns the new code
`ROUTING_RATE_LIMITED` and the app says to try again in a minute.

## 5. How you get here

| From | Opens |
|---|---|
| "Moje poti" → "+ Nova pot" | unfinished work if there is any, otherwise an empty map |
| Saved plan → "Uredi pot" | that plan |
| Piramida → "Načrtuj pohod" | its two sourced points, with the calculation that its details already show |
| Ojstrica → "Načrtuj pohod" | an empty map that says why: no known start point |
| "Priprava" → "Spremeni potek" on a trail | start, stops and end of that trail |

- **Unfinished work** has points and is not saved, or differs from the saved plan. It is replaced only after one question, the same from every
  entry. Today "Spremeni potek" replaces it without asking, and "+ Nova pot" reopens a plan that is already saved.
- The plan keeps its link to Piramida only while the points are the original ones, as today.

### Saved plans
- All old plans from both screens open, with their name, points, breaks, departure, pace, forecast and packing ticks.
- An old "Načrtovalnik" plan can now get more points. After saving it is stored like an "Ustvari" plan, under the same ID.
- A plan that was deleted or changed on another device is never overwritten. The app offers to save a copy. "Načrtovalnik" does this today,
  "Ustvari" does not.

## 6. Special states

| State | What the user sees |
|---|---|
| No points | map of Slovenia, or of the one area chosen in the profile (since [UI7](UI7_VSTOP_IN_PROFIL.md)), and one sentence in the panel |
| One point | "Dodaj še cilj." |
| Two equal neighbours | the message says which ones; no calculation |
| 10 points | search and taps say that the limit is reached; points can still be replaced |
| No connection | "Ni povezave." Points can still be changed on the map; "Poskusi znova" |
| No route found | asks to move a point closer to a path |
| Any error after an earlier result | the earlier line stays, dashed, and "Razveljavi" goes one step back |
| Location refused | today's message with "Odpri nastavitve" |

## 7. Acceptance criteria

| # | Criterion | Test |
|---|---|---|
| AC1 | One planning screen; "Načrtovalnik" and "Ustvari svojo pot" are gone from every entry in section 5 | UI |
| AC2 | Calculation starts by itself 1 s after the last change, once for several quick changes, and never for invalid or already calculated points | unit, UI |
| AC3 | A change stops the running request; a late answer is ignored; no automatic repeat after an error; at most one start every 3 s | unit, UI |
| AC4 | "Naprej", 3D and saving are possible only when the line matches the points | unit, UI |
| AC5 | A new point becomes the end; a tap on the line can insert it in the right place, also where the route crosses itself; "Razveljavi" restores points and breaks | unit, UI |
| AC6 | Replacing, moving and removing points work by touch, without dragging and with VoiceOver; a stop's break moves with its point | unit, UI |
| AC7 | "Ob poti" finds, proposes, accepts and undoes as in F4 | UI |
| AC8 | Every old plan of both kinds opens without a request, and reopens the same after saving | unit, UI |
| AC9 | A plan changed or deleted elsewhere is not overwritten | UI |
| AC10 | Unfinished work is never lost without the question; saved work never triggers it | UI |
| AC11 | `routeOnly` makes no weather or Overpass request; requests without it answer as before; `ROUTING_RATE_LIMITED` is shown correctly | API, unit |
| AC12 | States in section 6; estimate notes and sources can be reached, and the map credit is visible | UI |
| AC13 | Only one native map runs at a time; large text, small screen and keyboard do not hide "Naprej" or the search | UI, iPhone |

## 8. Why it works this way

Checked on 2026-12-27, because the user asked what is best:

| Question | What others do | Decision |
|---|---|---|
| Where does a third point go? | [Strava](https://support.strava.com/en-us/articles/15401660-creating-routes-on-mobile) and [Mapy.com](https://help.mapy.com/route-planning/transportation/) on the phone: at the end. Strava adds one in between with a tap on the line. [komoot](https://www.komoot.com/help/routeplanner) on the web picks the place itself, or puts it before the end from its list | at the end; in between with a tap on the line. **Changes F3** |
| Calculate by itself? | Mapy.com recalculates by itself after changes; Strava connects each new point at once | yes |
| Undo? | Strava and komoot have it | yes, for every change |
| Dragging only? | Mapy.com drags the handle. [WCAG 2.5.7](https://www.w3.org/WAI/WCAG22/Understanding/dragging-movements) asks for a way without dragging | handle, plus "Premakni gor" and "Premakni dol" |
| Weather here? | needs the day and time of departure, which are chosen in "Priprava" | only in "Priprava" |
| Huts and water here? | komoot lets the user add points of interest from the map to the route | yes, in "Ob poti", only when asked |

Not tested with users. The iPhone check should include one route with three points and one round route.

## 9. Order of work

1. API: `routeOnly` and `ROUTING_RATE_LIMITED`, with the contract document.
2. One draft for both kinds of plan: automatic calculation, kept results, link to a photo route, safe saving (AC2–AC6, AC8, AC9).
3. The screen, the search view, "Ob poti" and "O izračunu".
4. Entries and the one question about unfinished work. Remove the two old screens and the "Načrtovalnik" session.
5. `npm run verify` and the verification record, then the iPhone check.

Existing tests change only where this specification changes the behaviour. Each such change is listed in the verification record.
