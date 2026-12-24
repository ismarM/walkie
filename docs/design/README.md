# Walkie visual design references

These original images were supplied by the user as the exact target appearance
for the app. Use them as the primary visual reference when specifying and
implementing mobile screens.

- [Home](Walkie-home.png)
- [Route details](Walkie-Detailed.png)
- [Navigation map](Walkie-Map.png)
- [Preparation / profile](Walkie-detail-profile.png)

The newer, simplified design of the app's main flow is in [openpencil](openpencil/README.md).

Preserve the forest-green palette, topographic header texture, rounded light
cards, mountain photography, typography hierarchy, icon styling, spacing and
bottom navigation shown in these references.

The images define the desired appearance. Features depicted in them still need
to follow approved milestone specifications; example route statistics, forecasts
and other pictured values must not become fabricated production data. Any scope
conflicts must be resolved when the relevant screen is specified.

Original PNG files are retained unchanged. Adding these references does not
change the current app UI.

## Current Route Details status — visually approved

The user approved the current M2C Route Details presentation on a physical iPhone.
Preserve this design and the previously approved Home appearance. Finalization
covers M2A/B/C and a feature-branch push only, with no main merge or further design
work. See [final evidence](../testing/MILESTONE_2_FINALIZATION.md) and the
[next-milestone handoff](MILESTONE_2_HANDOFF.md). Interaction/accessibility cases
remain pending unless separately confirmed; visual approval does not certify route
identity, duration/elevation accuracy or explain the Austria-route observation.
Older phase/status/authorization entries below are historical checkpoint records.

## Previous Route Details checkpoint — M2C

M2B was not visually accepted on the user's iPhone. The user authorized compact
visual polish and navigation QA, treating the mockup as aspirational. See the
[M2C scope](ROUTE_DETAILS_M2C_PLAN.md) and [results/device checklist](../testing/ROUTE_DETAILS_M2C.md).
Preserve Home, M2A state ownership and verified data. Unsupported product features
are not implied by the reference. Stop for another physical-iPhone screenshot review.

## Previous Route Details checkpoint — M2B

M2A is approved subject to physical-device smoke testing. M2B implements published
Route Details from Walkie-Detailed.png using only existing source-attributed facts
and licensed imagery. See the [M2B plan](ROUTE_DETAILS_M2B_PLAN.md) and [verification
and screenshot checklist](../testing/ROUTE_DETAILS_M2B.md). Geometry/waypoints remain
unavailable; generated forecasts are separately labelled and revision-bound. Stop
for screenshot review before M2C. Home remains visually unchanged.

## Previous navigation checkpoint — M2A

The user approved state ownership and separate published Details/generated Planner
results, and authorized React Navigation feasibility and M2A implementation only.
See [the architecture decision and acceptance mapping](NAVIGATION_ROUTE_DETAILS_PLAN.md).
Home's approved appearance and two bottom controls remain. Route Details UI needs
M2A review and approval before M2B. M2C remains separate. No new mockup facts,
GPS, accounts, transport integration, paid requests or Git publication are implied.

## Home Screen — approved 2026-11-13

Final visual approval: the user reviewed Phase 1C on a physical iPhone and approved
the current Home design on **2026-11-15**. Preserve that appearance and the two-tab
navigation until the next approved architecture milestone. Scoped commits and a
push of `feat/home-screen-redesign` are authorized; merging main is not. Earlier
phase approval gates below are historical. Route-data and unreported device checks
remain distinct from visual approval. Next-phase planning is recorded in the
[navigation and Route Details handoff](NAVIGATION_ROUTE_DETAILS_HANDOFF.md).

### Phase 1C — preserve design, clarify data

The user's iPhone review confirmed significant visual improvement in Phase 1B;
final Phase 1 acceptance is still pending. Only targeted corrections are authorized:
separate published itinerary statistics/difficulty from newly generated two-point
ORS results, label provider time/ascent limitations, fix selection-aware map copy,
remove repeated missing-value placeholders from compact cards, and bound narrow
header text. Keep photos, composition, badges, hearts, filters and navigation.
Do not alter backend formulas, Mistral behavior, shared contracts or dependencies.
The [route-data review](../testing/HOME_ROUTE_DATA_REVIEW.md) records why named
route identity cannot be inferred from endpoints, equal lengths or similar ascent.
The native Expo Tools overlay is outside Walkie's UI and is not modified.

### Phase 1B — visual repair and persistent favorites

The user reviewed Phase 1 on a physical iPhone and **did not visually accept it**.
The follow-up authorizes repairing the existing Home, working hearts on all cards,
device-local persisted route IDs and a favorites catalogue filter. This supersedes
the Phase 1 no-favorites adaptation below; no account/profile/backend is added.

Native image sizing and photo-panel clipping are acceptance requirements: images
and the hero shade must override bundled intrinsic width and height. Hero white
text stays over a correctly cropped photograph and dark gradient; recommendation
and regional information sits on white, outside the clipped photo. Regional hearts
sit over the left photo. Hearts are independent siblings of route actions.
Use a consistent sourced difficulty badge and explicit unknown statistics/ratings;
never substitute summit elevation for ascent or infer difficulty from height/time.
The authored Storžič itinerary and maintainer classification supply newly checked
distance/ascent/difficulty; original and replacement sources are documented in the
[asset record](../../apps/mobile/assets/routes/README.md).

The existing Expo FileSystem module is declared directly for a small versioned
favorites document. Loading/error/save-retry states must not report an unsaved
change as persisted or overwrite unread data. Search clearing restores Home;
recommendation Show all opens all entries, regional Show all opens regional entries.
Replace deprecated shared `ImageBackground` usage with a View and an explicitly
bounded Image, preserving header style/insets/clipping. No warning suppression.

Device screenshot and VoiceOver acceptance remain pending. Passing tests/exports
do not establish fidelity; see the [Phase 1B record](../testing/UI_REDESIGN.md).

The user approved Home as the new entry screen, with `Walkie-home.png` as its
primary visual specification. This supersedes earlier Home/catalogue/search
exclusions **for this phase only**, and the earlier no-bottom-tabs direction.
Use two working destinations, Domov and Načrtuj pot; label the regional section
“Okolica Maribora”. No profile, favorites, GPS or current-city-weather feature.
Do not render those reference controls as decorative buttons. No other screen
redesign is authorized by this decision.

Home implements a forest contour header, large mountain wordmark, rounded local
search, photographic feature card with shade/metric strip, two recommendation
cards, a horizontal Maribor card and rounded bottom navigation. Preserve font
scaling, wrapping, safe areas and usable touch targets when the reference's dense
composition would otherwise clip. Retain the existing planner/results/preparation
flow and all request/state protections; do not invent a separate Route Details view.

The four genuine catalogue entries, known missing metrics, endpoint presets and
photo licenses are documented in the [source record](../../apps/mobile/assets/routes/README.md).
No production plan/forecast/POI fixture or startup request is added. Local typed
catalogue content and search/preset logic are separate from presentation so a
future approved backend/gRPC source can replace them. No gRPC work starts here.

See the [approved Home plan](HOME_SCREEN_PLAN.md) for file scope and H1–H7
acceptance mapping, and [verification](../testing/UI_REDESIGN.md) for actual gates,
visual differences and pending physical-iPhone checks. Stop for screenshot review
before proceeding to Route Planner or later screens. No paid Mistral requests,
staging, commit or push are authorized.

## Approved redesign direction — 2026-11-10

The user approved a forest-green, Slovenian-first presentation with native system
fonts, minimal decoration, accessible controls and no unnecessary dependencies.
The future flow is Planning → Route Details → AI Preparation, with simple forward
and back actions rather than bottom tabs. Separate views/navigation are **not**
authorized in Phase 1. Existing 002/003/007 behavior and contracts remain binding.

### Phase boundaries

1. **Planning foundation (authorized):** tokens and used UI primitives; Slovenian
   planning controls/results/errors; visual hierarchy in the existing single screen.
2. **Planning layout (future approval):** adaptive map prominence, endpoint and
   keyboard refinements beyond the foundation.
3. **Route Details (future approval):** separate factual overview and forward/back flow.
4. **AI Preparation:** Phase 2B UX recovery now authorizes a dedicated preparation
   view with state-preserving back navigation to planner/results. Retain original
   plan versus refreshed AI context and all disclosures; no full navigation framework.
5. **Device acceptance:** cross-platform/accessibility refinement and recorded checks.

### Design tokens

- Colors: forest/headings #193D29, primary #254F36, canvas #F4F7F2, white surface,
  soft green #EDF3E9, text #24392D, muted #394B3C, control border #61745C,
  error #982121, amber #FFF6DF. No excessive shadows.
- Native typography, size/line-height: screen 28/34, section 22/28, card 18/24,
  body 16/24, caption 14/20. Scaling and wrapping remain enabled.
- Spacing: 4/8/12/16/24/32 points, 16-point screen/card inset; radii 12 controls,
  20 cards. Minimum touch target 48 points. No fixed-height text controls.
- Buttons expose selected, disabled and busy states; selection also has an explicit
  text label. Use text labels rather than adding an icon dependency.
- Reuse existing shared Slovenian number/distance/duration formatters. Keep ISO
  date entry, proper source names, source attribution and daily-maximum semantics.

### Phase 2A — hiking results (authorized 2026-11-10)

The user's Phase 2A brief authorizes compact results in the existing screen only:
distance, backend duration and elevation; three spatial daily-maximum weather
cards; compact POI cards; optional forecast coordinates/metadata. Map, planning
form, AI panel and separate navigation remain outside this checkpoint.
This supersedes Phase 1's always-visible weather coordinates and combined text
statistics, not its data, attribution, safety or lifecycle requirements.

Acceptance mapping (apps/mobile/test/App.ui.test.tsx unless stated otherwise):
- **P2A-A:** compact readable statistics retain backend values and existing shared
  formatters, including null/zero elevation (002 AC3/4/5 and new Phase 2A cases).
- **P2A-B:** start/middle/end are spatial samples; show daily maxima, date and
  explicit no-arrival-time limitation. Coordinates are collapsed by default and
  expandable with accessible state. All original samples remain in details.
  Missing/deduplicated locations must not receive invented forecasts. Unit tests
  in planning.test.ts cover sample assignment, including loop/deduplicated routes.
- **P2A-C:** named/category POI cards; successful empty and unavailable remain
  distinct (003 U1/U2). The planning contract has no partial POI result status;
  independent weather/POI availability remains supported without contract changes.
- **P2A-D:** wrapping/adaptive result layout, scalable numbers and accessible
  disclosure controls; sources/safety remain visible. Automated props supplement,
  but do not replace, small-iPhone/large-text/VoiceOver device checks.
- **P2A-E:** retain existing 002/003/007 planning, stale-request, map and independent
  AI behavior tests; all required gates and actual results go in UI_REDESIGN.md.

The user approved the physical iPhone visual presentation on 2026-11-10: map and
markers, compact statistics, readable weather cards, unavailable POI state and
visible AI panel, with no obvious clipping or overlap. Detailed accessibility,
disclosure, retry and other interactions remain pending; see UI_REDESIGN.md.
Phase 2A stopped for review. Phase 2B was subsequently authorized as scoped below.

### Phase 2B — interactive preparation (authorized 2026-11-10)

The initial single-screen attempt was rejected by the user on an iPhone. The
subsequent UX recovery brief authorizes planner/results → preparation with back
navigation and retained state. Use the preparation reference's hierarchy, forest
header, central checklist and progressive disclosure. Retain native theme/primitives
and exact 007 R2 contract. Local checkbox state records equipment selection only;
it is not hike safety approval and is cleared on invalidation or regeneration.
The recovery assigns equipment names/reasons only to the checklist and groups
explicit food/water and first-aid tips once. Ambiguous tips remain general and
empty sections are omitted. Exact duplicates can be consolidated without losing
meaningful content; no model quantity or requirement is invented.

Model warnings and factual time deficits stay immediately visible. Provenance is
explicit; one concise safety reminder remains visible. General limitations, sources,
missing-data notices, timing caveats and technical context are consolidated into
one disclosure. Route metrics appear once per view; B shows planned metrics before
generation and labelled refreshed metrics after success. No repeated weather
aggregate on B. Preferences are one summary row with an edit action; merely opening
it does not invalidate the response. Generation/retry remain explicit with unchanged cancellation,
cooldown, stale-response and original-plan protection.

No backend/prompt/provider changes, Home/Discovery/GPS navigation, photos, risk scores, departure
advice, SOS, offline maps or safety-completion action. No added dependencies.
Acceptance mapping and actual results: [UI record](../testing/UI_REDESIGN.md#phase-2b--interactive-ai-preparation-2026-11-10).
Stop after Phase 2B for iPhone review; no staging, commit or push is authorized.

### Phase 1 acceptance and verification mapping

Approved presentation changes: English planning labels/errors become Slovenian;
English fixed-decimal km/minute displays become localized km/hours-and-minutes
using existing shared utilities. These are intentional user-approved display
changes; route values, requests, validation and lifecycle assertions stay intact.
Raw server messages/status details are replaced with safe localized client copy.

- **P1-A:** Slovenian controls/results/marker categories and safe errors:
  App.ui.test.tsx existing 002/003 tests plus Phase 1 localization assertions;
  api.test.ts exact known/unknown/invalid-response/config/network/timeout cases.
- **P1-B:** selected/disabled/busy roles, minimum touch sizes and wrapping:
  App.ui.test.tsx Phase 1 accessibility assertions; manual D1/D2 below.
- **P1-C:** endpoint replacement, invalid date/equal-point prevention, loading,
  retry, full geometry and map readiness/fit: retain 002 acceptance tests.
- **P1-D:** partial enrichment, all spatial daily samples, attribution and no
  fabricated data: retain 003 tests and add multiple-sample display assertions.
- **P1-E:** state invalidation, stale success/error/finally, independent AI and
  explicit generation/cooldown: retain 002/007 tests without weakening assertions.
- **P1-F:** strict types, workspace regression, Expo compatibility/native exports:
  required commands and actual outcomes in the consolidated
  [UI verification record](../testing/UI_REDESIGN.md).

Manual cases (pending until recorded on device): **D1** 320-point width, larger
accessibility text, keyboard, scrolling and no clipped controls; **D2** VoiceOver/
TalkBack reading order, labels, selected/loading/disabled states and contrast;
**D3** map rendering/gestures, marker replacement, route fit and visible native
attribution; **D4** real planning, retry, editing during requests and retained AI
behavior. Record platform/device/OS/Expo version and results separately. Automated
map doubles and bundle exports cannot establish these results. No paid AI request
is needed for styling verification.

### Reference adaptation and exclusions

Home supplies the forest header and restrained card hierarchy; Route Details
supplies prominent real statistics and grouped facts; Map supplies legibility and
route emphasis; Preparation supplies readable sections and source distinctions.
Do not copy unsupported catalogue/search/favorites, reviews/accounts, GPS/progress/
turn instructions, SOS/location sharing, offline maps/export, safety certification,
departure advice, difficulty/risk scores or safety approval. No fabricated routes,
weather, POIs, route photos or trail metadata. Existing AI UI remains untouched
in Phase 1. No backend/shared-contract/environment changes or Git publication.
