# F6C C4 — iPhone test plan (Home & Discover)

Branch `feat/f6c-c4-home-discover` (draft PR, **not to be merged before the user's iPhone review**). Same setup as C3: `git checkout feat/f6c-c4-home-discover`,
`npm install --include=dev`, `npm run device`, open the EAS development build, sign in. The catalogue comes from the dev API (`/catalogue/v1`); nothing is deployed.

## A. Home
1. Top to bottom you should see: the featured route, "Predlogi zate", the regional section (the four bundled routes, unchanged), then **"Raziskuj 118 poti"**
   with two area chips and an "Odpri Raziskuj" button, a rail **"Za tebe iz kataloga"**, and collection rails: **"Poti v regiji · …"** (only if your profile has a home region),
   **Kratke in blage poti**, **Krožne poti**, **Za močne noge**, **Do koče**, **Ob jezerih**.
2. Rails scroll sideways smoothly. Each card has a light-green panel with the route's own **line drawn on it**, the chip **Nepregledano**, name, area, distance, ascent, a
   difficulty badge (or "Neocenjena") and a heart. **No walking time anywhere.** Nothing says "verified".
3. Each collection says its rule in plain words ("do 4 km in manj kot 250 m izmerjenega vzpona") and its size.
4. No held route (Mangart, Dravograd, the T6 Bavšica routes, the road-heavy ones) appears in any rail.
5. Tapping a card opens the catalogue Details; the heart saves it.

## B. Raziskuj
1. Open it from "Odpri Raziskuj", from an area chip (starts filtered to that area), from "Prikaži vse" on a rail, and from a collection's "Prikaži vse" (starts on exactly that collection: the count matches the rail's "n poti").
2. Header "Raziskuj" with a back arrow and a search field. Type "Bled", "koča", "Pohorje", a club name: results narrow as you type; "Počisti iskanje" clears.
3. **Filtri** opens a panel: Območje, Zahtevnost, Dolžina, Izmerjen vzpon, Cilj, Drugo (Krožne poti, V moji regiji if set, "Pokaži tudi poti, ki čakajo na pregled"). The button shows how many filters are on; the chips below the bar remove one filter each; "Počisti filtre" clears all.
4. Choose a vzpon band: routes without elevation (a few) are hidden and the screen says how many.
5. **Razvrsti**: Priporočeno (your F5P answers), Najkrajše, Najdaljše, Najmanj vzpona, Največ vzpona, Ime A–Ž. There is no time sort or filter.
6. Search "Mangart" or "Bavšica": the held routes **do** appear, each with an amber caution ("Ne predlagamo je, dokler je nihče ne pregleda"). Without a search they are hidden unless you switch the toggle on.
7. Scroll the whole list (about 100 rows): smooth, no jumps. Open a route, go back: your search, filters and scroll position are still there. Leaving to Home and re-entering from a collection starts from that collection.
8. The bottom tab "Domov" stays selected while you are in Raziskuj.

## C. Offline and cache
1. Open Raziskuj online, then stop the dev API (or airplane mode) and relaunch: Raziskuj opens instantly from the device with **"Prikazujem shranjene poti · posodobljeno {datum}"**, filters and sorting still work.
2. Fresh install offline (optional): Raziskuj says **"Katalog ni na voljo"** with "Poskusi znova"; the four bundled routes on Home still work.
3. Reconnect, tap "Poskusi znova": the list appears.

## D. Regression
Existing Home sections, the four routes' Details, favourites (also Priljubljene), the Planner, Create, Profile and onboarding behave as before. Catalogue Details from C3 is unchanged.

## E. Report back
What feels cluttered or unlike the Profile/onboarding screens, whether the filter panel is easy to understand, which collections you would drop or add, and any scroll jank.
