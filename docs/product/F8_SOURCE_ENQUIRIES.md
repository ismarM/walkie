# F8 — source enquiries (ready to send)

Status 2026-12-14. Mapterhorn (terrain) and Protomaps (basemap) are **provisional** choices; neither is approved for production (`docs/product/F8_DATA_SOURCES.md`). These messages are NOT sent: they must come from the project owner. Replace `[NAME]`, `[CONTACT]`; add the project description your course allows you to publish.

Alternative for Protomaps: the contact address in the older research notes is `support@protomaps.com` (unverified; prefer Discussions if you want a public answer other apps can find).

Why Discussions: both projects state GitHub Discussions as the place for questions (Mapterhorn `CONTRIBUTING.md`: "feel free to open a GitHub Discussion or a GitHub Issue"; Protomaps/basemaps has Discussions enabled and no other documented channel). Posts there are **public**.

## 1. Mapterhorn — open a Discussion
Link: https://github.com/mapterhorn/mapterhorn/discussions/new/choose (category: Q&A / General)

**Title:** Permission question: per-route offline extracts of the terrain PMTiles in a hiking app

> Hello, and thank you for Mapterhorn.
>
> We are building Walkie, a hiking planner / navigation app for Slovenia (a university project, currently pre-release). We would like users to download a small **offline pack** (a route corridor, a few MB) of Mapterhorn terrain tiles to their phone and read it with no network, for 3D terrain navigation.
>
> From the FAQ we understand that offline storage and caching is fine "to the best of your knowledge", that self-hosting PMTiles is allowed, and that commercial use is intended. We would like to confirm the following in writing before relying on it:
> 1. **Offline download:** may our app download ranges/tiles from `download.mapterhorn.com` (`planet.pmtiles` z0–12 and `6-34-22.pmtiles` z13–17) directly on the user's device and store them for offline use?
> 2. **Mirroring/redistribution:** may we host our own extracts (`pmtiles extract` of Slovenia) and serve them to our users? Is there a preferred mirror (the Source Cooperative mirror)?
> 3. **Limits:** is there a rate or volume limit on `download.mapterhorn.com`, and a User-Agent / contact convention you want apps to follow?
> 4. **Attribution:** what exact credit text do you want in the app for Slovenia (we currently use "Terrain: Agencija RS za okolje (ARSO), lidar DMR, CC BY 4.0; Mapterhorn")? Is it required in the map view or is an About/credits screen enough?
> 5. **Commercial use:** if Walkie later becomes a paid or ad-supported app, does anything change?
> 6. **Versions:** the archive URLs are unversioned. Is there a stable versioned URL or a changelog notice when `planet.pmtiles` / `6-X-Y.pmtiles` is rebuilt? (We pin the ETag to detect replacement.)
>
> Thanks, [NAME] — [CONTACT]

## 2. Protomaps — open a Discussion
Link: https://github.com/protomaps/basemaps/discussions/new/choose

**Title:** Offline per-route extracts of build.protomaps.com in a hiking app: allowed? hosting?

> Hello, and thank you for Protomaps.
>
> We are building Walkie, a hiking planner / navigation app for Slovenia (university project, pre-release). We want users to store a small **offline pack** (route corridor, a few MB, z10–15 vector tiles) on their phone. The docs say daily builds are an ODbL Produced Work with OSM attribution, and recommend `pmtiles extract` over hotlinking. We could not find a usage policy or FAQ (docs.protomaps.com/faq returns 404), so please confirm:
> 1. May our **app download ranges directly from `build.protomaps.com`** and store them on users' devices for offline use, or must we host our own extracts?
> 2. If we host extracts (Slovenia, z0–15) on our own storage and serve them to our users: any conditions beyond ODbL attribution? Is the Source Cooperative mirror acceptable?
> 3. Builds are kept about a week and there is no `latest` alias: what is the recommended way for an app to find "the current build" programmatically?
> 4. **Attribution:** is "© OpenStreetMap contributors" in the map view enough, or also "Protomaps"? Is a credits screen reachable from the map acceptable?
> 5. **Commercial use** of the tiles and of the basemap style/code: any change if the app becomes paid?
> 6. Is there a limit on bulk/range requests we should respect, and a preferred User-Agent?
>
> Thanks, [NAME] — [CONTACT]

## 3. GURS (optional; only if you want a Slovenian-authority terrain source)
Contacts found by search (NOT verified as the right desk for lidar): general office `pisarna.gu@gov.si` (Zemljemerska ulica 12, Ljubljana); electronic services `gurs@assist.si` (named in the gov.si notice of 2026-11-11 about e-services). Lidar download is by 1 km sheets (LAZ/TIF, ≤10 per request), no tile service.

**Subject:** Vprašanje o licenci in ponovni uporabi: lidarski DMR (odprti podatki)

> Pozdravljeni, razvijamo mobilno aplikacijo za pohodnike (študijski projekt). Zanima nas: (1) pod kakšno licenco je na voljo DMR iz lidarskega snemanja 2023–2025 (CC BY 4.0?), (2) ali smemo iz njega izdelati in distribuirati izpeljane podatke (zaplate rasterskih ploščic) za uporabo brez povezave v aplikaciji, (3) ali obstaja storitev ploščic/WMTS za DMR in kakšne so omejitve, (4) kakšno navedbo vira zahtevate. Hvala, [NAME]

English summary of the questions above if needed: licence of the 2023–2025 lidar DMR; permission to derive and redistribute raster tiles for offline use; existence of a tile service and its limits; required attribution.
