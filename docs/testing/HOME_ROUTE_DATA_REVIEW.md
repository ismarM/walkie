# Home route data review — Phase 1C

Date: 2026-11-13. Branch: `feat/home-screen-redesign`.
Scope: investigate reported discrepancies, clarify existing displays, correct map
instructions and compact missing data. No routing formula, API contract, Mistral
behavior, route trace, database or later redesign is changed. The user approved Home
visual design on a physical iPhone on 2026-11-15. That approval does not certify
route data or establish unreported device/accessibility checks.

## Evidence and route identity

The user reported these **rounded on-screen figures**, not raw API responses:

- Lovrenška jezera: catalogue 10.4 km / 3 h 35 min / 1050 m ascent; planner
  10.4 km / 2 h 4 min / 1162 m ascent.
- Storžič: catalogue 3.6 km / 3 h 5 min / 1015 m ascent; planner
  2.4 km / 1 h 7 min / 1016 m ascent.

Published catalogue facts were rechecked against the authored
[Lovrenc itinerary](https://www.hribi.net/izlet/lovrenc_na_pohorju_lovrenska_jezera/4/514/4912)
and [Škarjev rob itinerary](https://www.hribi.net/izlet/dom_pod_storzicem_storzic_cez_skarjev_rob/3/85/229).
Their lengths are 10.42 km and 3.59 km respectively; the UI rounds to one decimal.
Published ascent is explicitly the source's ascent along the trail, not summit
altitude minus start altitude. These are published estimates, not certified measurements.

The production adapter in `apps/api/src/routing/ors.ts` posts exactly two
longitude/latitude endpoints and `elevation: true` to ORS's `foot-hiking/geojson`
endpoint. No intermediate waypoints, published track, approach constraint or named
route ID are sent. `homeRoutePreset` populates those map anchors only. See the
[ORS directions request/response reference](https://giscience.github.io/openrouteservice/api-reference/endpoints/directions/requests-and-return-types).

**The planner does not load the published itinerary.** It computes a new connection
between the endpoints. It cannot ensure the Storžič route passes through Škarjev
rob. The much shorter reported length is consistent with a different approach,
graph representation or snapping, but no specific alternative can be identified
without the original provider geometry. Equal rounded lengths at Lovrenška jezera
do not establish matching geometry either. Nearly equal ascent does not establish
route identity: different approaches can climb to the same summit.

The original phone response/geometry, graph metadata and comparable published
trace are not present in this workspace. No live ORS, weather, POI or Mistral call
was made to recreate them. Tests use clearly synthetic geometry; they do not
verify an actual named hiking route or the provider's current trail connectivity.

## Duration provenance and limitations

`summary.duration` is passed through as seconds, unchanged. The mobile formatters
round seconds to minutes and show Slovenian hours/minutes. They do not apply
Naismith, Tobler, ascent-speed corrections or any other local hiking-time formula.
There is no catalogue-to-planner duration substitution.

[ORS travel-speed documentation](https://giscience.github.io/openrouteservice/v9.10.0/technical-details/travel-speeds/)
describes generic walking/hiking speeds of 5 km/h on permitted way types, reduced
to 2 km/h for ways whose mapped SAC scale exceeds hiking. These are routing-model
estimates, not an individual mountain-hiker assessment. The exact hosted graph,
tags and engine configuration used for the user's response are not known.

Inferences from the user's rounded observations, not newly measured route facts:

- 10.4 km in 124 minutes implies about 5.03 km/h, consistent with the documented
  base speed. If the reported ascent is correct, that estimate also implies
  approximately 562 m of climbing per hour.
- 2.4 km in 67 minutes implies about 2.15 km/h and approximately 910 m of climbing
  per hour if the reported ascent is correct. It is substantially shorter than
  the published approach and substantially faster than its published hiking time.

These observations make it misleading to present ORS time as a verified mountain
hiking duration. They do not justify replacing it with an arbitrary multiplier or
hardcoded catalogue value, and they do not establish a generally valid speed
threshold or the user's physical ability. No such rule was implemented.

The planner now labels this metric **Ocena časa ORS**, identifies the generated
connection, and shows a visible caveat before the preparation CTA: time can be
markedly optimistic on steep/demanding routes and must be checked against a
published description, conditions, ability, breaks and reserve. The raw estimate
remains visible and unmodified. Preparation's existing refreshed route retrieval,
time-budget comparison, model context, prompts and outputs remain unchanged.
**Those comparisons therefore still depend on ORS estimates** and are not proof
of a realistic schedule. A validated terrain-aware model or exact-itinerary routing
needs a separate requirement decision and testing, not a silent Phase 1 formula change.

## Elevation provenance and limitations

The adapter requests elevation and directly maps `feature.properties.ascent` to
`elevationGainMeters`; missing ascent stays null. It neither subtracts endpoint
altitudes nor sums rounded 2D geometry. Altitude coordinates are removed only
when normalizing the returned geometry to the existing 2D GeoJSON contract.
The [ORS API definition](https://github.com/GIScience/openrouteservice-docs/blob/master/API%20V2/swagger.json)
defines ascent as total ascent in meters.

This mapping is correct for the existing contract, but does not independently
prove terrain accuracy. ORS documents
[SRTM/GMTED elevation data](https://giscience.github.io/openrouteservice/run-instance/data)
and configurable
[elevation smoothing/interpolation](https://giscience.github.io/openrouteservice/run-instance/configuration/engine/profiles/build).
Different geometry, elevation models, sampling and processing can produce different
ascent estimates. The 112 m Lovrenška difference cannot be attributed to one of
these factors conclusively without the original traces/configuration. The 1 m
Storžič difference alone is not evidence of a bug or a matching route.

UI copy now identifies ascent as an ORS estimate for the generated geometry,
not a field measurement. A mocked adapter regression explicitly preserves both
reported distance/time/ascent combinations, with synthetic altitude vertices whose
net elevation change differs from the returned cumulative ascent. It proves the
adapter does not substitute endpoint height differences or catalogue values.

## Difficulty

Catalogue difficulty belongs to the published approach only:

- Lovrenška jezera: the authored itinerary explicitly classifies the trail as easy/marked.
- Storžič via Škarjev rob: the authored itinerary and
  [maintaining PD Tržič](https://www.planinsko-drustvo-trzic.si/odseki-planinskih-poti/)
  classify this named approach as demanding. The maintainer table itself is dated
  2017; it is classification evidence, not a current trail-status report.
- Piramida: [Marprom's description](https://www.marprom.si/vozni-redi/mestni-vlakec/)
  explicitly describes an easy marked approach.
- Ojstrica: [Turizem Bled](https://www.bled.si/sl/kaj-videti-poceti/znamenitosti/4/ojstrica/)
  describes a short, steep climb; no formal grade is inferred, so it remains unrated.

None of these establishes the difficulty or current condition of a newly calculated
ORS connection. No grade is inferred from duration, ascent, summit height or a
matching destination. The preset notice now states this explicitly; the generated
result states that its difficulty has not been verified. Existing source/license
links and original numerical catalogue values are retained.

## Targeted interaction and display changes

- The published preset description/source and published statistics are shown
  separately from the generated ORS result. Date edits retain that reference;
  manual endpoint edits clear it while retaining all request-version protections.
- Map prompts depend on which points exist and the active editing target. Fully
  populated presets explain replacement rather than asking for missing points.
- Compact cards show only source-supported statistics. A single missing-data
  explanation remains in each affected source entry and in the card's accessible
  value. Zero is retained as real data. Unrated badges stay visible.
- The existing header wraps as before; branding/favorites now have explicit
  maximum width and shrinking text for narrow screens. No design change otherwise.

## Images, scrolling, persistence and development overlay

All four bundled JPEGs were fully decoded locally and their checksums match the
Phase 1B source record. Piramida is a valid 1920 × 2474 JPEG; there is no remote
photo URL, temporary file URI or download lifecycle in its rendering. Other assets
are valid 1280-wide JPEGs. Explicit bounded cover images, clipping and the gradient
are unchanged. Native exports verify asset inclusion, not actual cold-iPhone rendering.

Existing tests exercise independent hearts, stable-ID persistence across Home
remounts, file reads/writes at the mocked native boundary, loading/errors/retries,
empty favorites, search/clear, both scoped catalogues and planner/preparation
state retention. A new layout regression checks that Home scroll content does not
contain the tabs, the navigation is a sibling of the flexible screen, and the
scroll has footer padding. Actual restart persistence, touch handling, scroll
reachability and VoiceOver on the user's device remain manual acceptance cases.

The blue gear matches **Expo's floating Tools button**, positively identified in
SDK 58 [DevMenuFABView.swift](https://github.com/expo/expo/blob/sdk-58/packages/expo-dev-menu/ios/FAB/DevMenuFABView.swift):
its native view draws a white gear on a blue circle. It is outside Walkie's React
tree in a native overlay window. The existing Expo menu exposes a **Tools button**
toggle in
[DevMenuDeveloperTools.swift](https://github.com/expo/expo/blob/sdk-58/packages/expo-dev-menu/ios/SwiftUI/DevMenuDeveloperTools.swift).
For a clean device screenshot, open that menu, toggle Tools button off and close
the menu. No application hook, native preference, dependency or development-tool
configuration was changed to hide it. The source/layout audit excludes the overlay;
a physical screenshot with the toggle off still requires the user/device.

## Acceptance boundary

See `UI_REDESIGN.md` for actual final commands/results and the short physical-device
checklist. Phase 1C preserves the improved Home design. It clarifies data limitations
but does not certify the two named routes, elevations, difficulty or hiking times.
The 2026-11-15 finalization instruction authorizes scoped commits and a feature-branch
push. Paid requests, environment edits, main merge and later-phase implementation
remain excluded. See the navigation/Route Details handoff for deferred work.
