# F6C C3 — iPhone test plan (mobile catalogue integration)

Branch `feat/f6c-c3-mobile-catalogue` (draft PR, **not to be merged before the user's iPhone approval**). Uses the development catalogue served by the
dev API (`/catalogue/v1`), exactly as `npm run device` already exposes the API. Nothing is deployed.

## Before you start (once)
1. `git checkout feat/f6c-c3-mobile-catalogue && npm install --include=dev` in the repository root.
2. `npm run device` (copies missing `.env` files, runs the preflight, starts the API and tunnels, prints the QR). Open the EAS **development build**, not Expo Go.
3. Sign in as usual. Confirm the preflight said the backend is healthy. The catalogue comes from `<API tunnel>/catalogue/v1/manifest.json`.
   (Optional check from the Mac: `curl -s <API tunnel>/catalogue/v1/manifest.json | head -c 300`.)

## A. Home and the four existing routes (regression)
1. Home shows the featured route, "Predlogi zate", the regional section and, new, **"Več poti iz kataloga"** with four cards labelled **Nepregledano**.
2. The four original routes (Lovrenška jezera, Storžič, Ojstrica, Piramida) still open their approved Details, with photos, favourites hearts, planner and 3D as before.
3. A catalogue card shows name, area, distance, ascent, a difficulty badge (or "Neocenjena") and **no walking time anywhere**.
4. None of the cards says "verified"/"preverjena trasa".

## B. Catalogue Details
1. Tap a card: dark header with the name and area, chip **Nepregledano**, difficulty badge, a short description, the "Na trasi · izmerjeno" figures, a map with the line and a 3D button, an elevation profile, "Na poti" key points.
2. Footer: "O poti in preverjanju" (machine checks only) and "Viri in podatki" with the OpenStreetMap relation, ODbL and GURS licence links (they open in Safari).
3. Tap the 3D button: the 3D screen shows **the same line**, titled "Pot iz kataloga · Nepregledano", with measured figures and the note that no time is shown. Back returns to Details.
4. Search for "Mangart" on Home: the route appears under "Iz kataloga" with a note that it is not recommended until reviewed; its Details show the amber notice and no ascent/profile (no elevation data).
5. Search for "Bavšica": the T6 route is findable with its "very difficult" caution but **never appears** among the four recommended cards.

## C. Favourites (account-bound, existing behaviour preserved)
1. Heart a catalogue route from a card and from Details; "Priljubljene" lists it under "Poti iz kataloga" next to any bundled favourites.
2. Force-quit and reopen the app: the heart is still set.
3. Existing favourites (e.g. Storžič) are unchanged.

## D. Personalisation (F5P)
1. Profile → edit answers: choose "Pohorje in Kozjak" as a preferred area. Home's catalogue cards show "Rad hodiš tod: Pohorje in Kozjak" and at most three Pohorje routes among the four.
2. Choose "beginner": demanding routes drop down; held routes still never appear. Clear the answers: order returns to the default.

## E. Offline and caching
1. With the app online, open **two** catalogue routes (A and B) so they are cached; favourite A.
2. Stop the dev API (Ctrl-C in the `npm run device` terminal) or switch the phone to airplane mode. Force-quit and reopen the app.
3. Home still shows the catalogue section instantly, with the note **"Prikazujem shranjene poti · posodobljeno {datum}"**; the four bundled routes are complete.
4. Open A and B: both open with the line, figures, profile and the note "Pot je shranjena v napravi…". 3D works (map tiles may need a connection).
5. Open a catalogue route you **never opened** (use search): the screen says **"Pot potrebuje povezavo"** with "Poskusi znova" and Back; no crash, no blank screen.
6. Restore the connection, tap "Poskusi znova": the route loads and is then available offline.
7. Fresh install with no connection (optional): Home shows the four bundled routes and "Več poti se naloži, ko bo povezava na voljo."

## F. Report back
Anything that looks cramped, any screen that feels unlike the rest of the app, any text that sounds like a promise of safety, and the time the catalogue section takes to appear after launch.
