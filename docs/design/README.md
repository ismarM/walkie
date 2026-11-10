# Walkie visual design references

These original images were supplied by the user as the exact target appearance
for the app. Use them as the primary visual reference when specifying and
implementing mobile screens.

- [Home](Walkie-home.png)
- [Route details](Walkie-Detailed.png)
- [Navigation map](Walkie-Map.png)
- [Preparation / profile](Walkie-detail-profile.png)

Preserve the forest-green palette, topographic header texture, rounded light
cards, mountain photography, typography hierarchy, icon styling, spacing and
bottom navigation shown in these references.

The images define the desired appearance. Features depicted in them still need
to follow approved milestone specifications; example route statistics, forecasts
and other pictured values must not become fabricated production data. Any scope
conflicts must be resolved when the relevant screen is specified.

Original PNG files are retained unchanged. Adding these references does not
change the current app UI.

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
4. **AI Preparation (future approval):** separate preparation view and visual alignment;
   retain original plan versus refreshed AI context and all disclosures.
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
Stop after Phase 2A; Phase 2B is not authorized.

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
turn instructions, SOS/location sharing, offline maps/export, equipment completion,
departure advice, difficulty/risk scores or safety approval. No fabricated routes,
weather, POIs, route photos or trail metadata. Existing AI UI remains untouched
in Phase 1. No backend/shared-contract/environment changes or Git publication.
