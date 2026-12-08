# F6C C5 — iPhone test plan (map exploration)

Branch `feat/f6c-c5-map-exploration` (draft PR, **not to be merged before the user's iPhone review**). Setup as before: `git checkout feat/f6c-c5-map-exploration`,
`npm install --include=dev`, `npm run device`, open the EAS development build, sign in. Catalogue from the dev API; nothing deployed.

## A. List ⇄ map
1. Home → "Odpri Raziskuj". Under the header there is a switch **Seznam | Zemljevid**. Type a search ("koča"), set a filter, then switch to Zemljevid: the search text, filters, chips and count are unchanged ("n poti na zemljevidu").
2. Switch back to Seznam: same results. Filters you change on the map apply to the list as well.
3. The first map frame shows the matching routes; changing the search or a filter reframes the map. Panning and zooming by hand never moves it back by itself.

## B. Markers and clusters
1. Zoomed out you see **green-bordered dark circles with numbers** (clusters). Tap one: the map zooms into its routes and it splits into smaller clusters or single pins. Pinch-zoom works as usual, no stutter.
2. Single pins carry a mountain icon, coloured by the route's **tagged** difficulty: green lahka, amber zahtevna, red zelo zahtevna, **grey = neocenjena** (no rating in OpenStreetMap).
3. If your profile has preferred areas, pins of matching routes have a light ring.
4. Held routes (Mangart, Dravograd, Bavšica, the road-heavy ones) are **not** on the map. Search "Mangart": its pin appears and its preview carries the amber caution.

## C. Preview and Details
1. Tap a pin: the route's line is drawn on the map and a card slides in at the bottom: name, area, distance, ascent, difficulty badge, **Nepregledano**, the "Rad hodiš tod…" reason if any, a heart and **Podrobnosti**. No walking time, no "verified".
2. Heart it; tap the map to dismiss, or the X. "Podrobnosti" opens the catalogue Details; Back returns to **the same map, with the same preview open**.
3. The "Domov" tab stays selected the whole time.

## D. Near me (permission only on request)
1. Open Raziskuj and the map: **no location prompt appears** until you press **Blizu mene**.
2. Press it: the iOS "while using the app" prompt appears. Allow: the map frames you and the routes within 25 km, a chip "blizu mene · 25 km" appears, the list is sorted by "Najbližje meni" and each row says "n km od tebe". Radius 10 / 25 / 50 km is in Filtri. Your blue dot is shown on the map.
3. Press Blizu mene again (or remove the chip): back to all routes. Nothing about your position is saved or sent.
4. Deny the prompt: a clear message explains why nothing happened; with location off in Settings the message offers "Odpri nastavitve". Outside Slovenia the message says so.

## E. Offline
1. Online, open Raziskuj → Zemljevid once. Stop the dev API (or airplane mode) and relaunch. Raziskuj opens from the device: "Prikazujem shranjene poti · posodobljeno {datum}" and a line saying the base map may be missing offline; **pins, clusters, previews, filters and the list still work**. Apple Maps tiles you have not viewed recently may be blank: that is expected.
2. Open a route from a preview: opened-before routes work offline, others say "Pot potrebuje povezavo".

## F. Memory and other screens
Switch Raziskuj → Details → 3D → Planner → back: only one map is on screen at a time (the Raziskuj map is released while another screen is active); no crash, no frozen map, Home/Planner/Create unchanged.

## G. Report back
Cluster size and zoom feel, whether the pin colours are understandable, whether the preview card hides too much map, battery/heat, anything cluttered.
