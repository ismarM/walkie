# Home Screen redesign — proposed implementation

Date: 2026-11-13. Status: **Home visual design approved on a physical iPhone, 2026-11-15; approved appearance frozen for finalization.**
Baseline: `87f527c`, on `feat/home-screen-redesign`.
The user approved Home implementation and the adaptations below on 2026-11-13.
The 2026-11-15 finalization instruction authorizes scoped commits and pushing this
feature branch only. No main merge, later-screen implementation or paid Mistral call.
The sections below retain the approved implementation plan; actual results are
recorded in `docs/testing/UI_REDESIGN.md`.

## Phase 1C amendment

Preserve Phase 1B composition, photos, badges, favorites and navigation. The user
requested only a route-data/interaction audit and necessary corrections. Published
statistics now remain visibly separate from the generated two-point ORS connection;
the planner's time is labelled as a provider estimate, with visible time/ascent
limitations. No backend duration/elevation formula, API or Mistral behavior changes.
Date edits preserve published-preset context; manual endpoint edits clear it.
Map instructions describe selected points/replacement. Compact cards omit unknown
statistics and retain missing-data explanations in source details and accessibility
values. Header text can shrink/wrap within narrow screens. All image bytes remain
unchanged. See [the route-data audit](../testing/HOME_ROUTE_DATA_REVIEW.md) for
provider limitations, primary sources, Expo Tools-button identification and pending
device checks. No route identity, hiking-time realism or terrain accuracy is certified.

## Phase 1B amendment

The user rejected Phase 1's native appearance and authorized fixing this Home,
not starting another screen. Persisted favorites and a catalogue favorites filter
now supersede the earlier no-favorites adaptation. Only versioned stable route IDs
are stored locally using the already installed Expo FileSystem module, now a direct
dependency. No account, remote store, full-plan persistence or profile is introduced.
Native image dimensions/clipping, hero contrast, white information panels, photo
cropping, source-backed difficulty and explicit missing fields are required fixes.
The exact Storžič itinerary supplies checked distance/ascent and a maintainer
difficulty classification. Summit values stay in source details, separate from
ascent. Regional Show all now filters the regional collection. Read/save failures
and retries are explicit; a failed save does not change the stored favorite state.
The shared header's deprecated ImageBackground is replaced, with the same texture,
opacity, styles and clipping. API/provider/preparation behavior remains unchanged.

Additional files: `src/favorites.ts`, `src/favorite-storage.ts`, `src/use-favorites.ts`,
`src/components/DifficultyBadge.tsx`, `test/favorites.test.ts` under `apps/mobile`;
the existing Home source/tests/assets, shared header primitive, manifest/lockfile
and design/verification/source records are updated. See the consolidated verification
record for the exact Phase 1B file list and actual gates. No commit or push.

## Reference and current architecture

All four original PNGs were inspected. `Walkie-home.png` is the Home target;
`Walkie-Detailed.png` depicts route details, `Walkie-Map.png` active navigation,
and `Walkie-detail-profile.png` hiking preparation. Preserve those images.

The Home reference uses a forest contour header, large mountain wordmark, search
pill, prominent photographic featured card with an inset statistics strip,
two recommendation cards, a horizontal regional card and a rounded bottom bar.
White/soft-green surfaces, dark-green headings, generous image crops, thin icons
and restrained shadows carry the hierarchy. Use relative proportions at phone
width, rather than treating the PNG's pixel dimensions as layout points.

Currently `App.tsx` starts in the planner. It owns inputs, the plan, request
versions, map readiness, plan revisions and local planner/preparation navigation.
Two retained ScrollViews preserve preparation requests, checklist/disclosure
state and scroll position. Factual route details are `HikingResults` within the
planner; a separate Route Details screen does not exist. `PreparationPanel`
remounts on plan invalidation, not ordinary navigation. Android Back is local.

Existing reusable pieces: `ForestHeader` and `assets/topo.png`, `Icon`, `Badge`,
`Button`, `Card`, `SectionHeader`, `InlineStatus`, safe-area handling, theme
tokens, `RouteSummary` and shared Slovenian formatters. Existing dependencies
already provide icons and safe areas. No navigation framework is proposed.

## Data and imagery

There is no verified production route catalogue, photographic route asset set,
catalogue endpoint or saved-route store in the repository. The API fixture and
mobile fixtures are synthetic tests; mockup names, photos, route statistics,
difficulty and weather are not verified route records.

Propose a small bundled, source-attributed editorial catalogue. Before adding a
real entry, verify its named itinerary, endpoints and any displayed statistics
against a primary tourism/trail source; record source URL, retrieval date and
whether figures describe a loop or a one-way itinerary. Verify and license each
photograph separately, including credits. Do not extract mockup photography or
use an unrelated mountain photo as a named route. Candidate names from the Home
image are Pohorje, Storžič, Ojstrica and Piramida; inclusion depends on verification.

Published figures must be labelled as source estimates and kept separate from
the existing backend's calculated route. Two endpoints do not reproduce a
published loop: do not claim ORS generates that exact itinerary. Unsupported
metadata is omitted. If a candidate cannot be verified, use a clearly labelled
demonstration entry for review, including its statistics; never pass synthetic
geometry/weather/POIs into the real planning flow. Demo entries cannot open a
purported real route. No fixture fallback on provider failure.

Home should display bundled cards immediately without backend availability or
startup routing requests. Selecting a verified route offers its verified endpoint
preset in the existing planner; explicit planning uses `requestPlan` and displays
the real map/results with normal loading, retry and partial-enrichment behavior.
Clearly distinguish the generated point-to-point plan from a published itinerary.
No preparation request occurs on startup, selection or planning.

## Proposed composition and interactions

- `HomeScreen`: scrollable composition and responsive section layout.
- `HomeHeader`: existing forest texture, mountain wordmark and functional local
  catalogue search, matching name/region. No external geocoding or broad search.
- `FeaturedRouteCard` and `HomeRouteCard`: verified photo, name/region, available
  sourced metrics, source/demo distinction and a labelled route-selection action.
  Reuse icons and number/duration formatters; wrap the metric strip as needed.
- Recommendation section: editorial suggestions, without claiming personalization.
  “Prikaži vse” expands the local collection; search has a clear action and empty state.
- Regional section: label “Okolica Maribora” for curated regional entries. Do not
  claim “Blizu tebe / do 20 km” without a real location and tested distance filter.
- `HomeNavigation`: propose two working destinations, Domov and Načrtuj pot,
  styled after the reference's rounded bottom bar. Both preserve the active plan.
  Existing preparation retains its contextual forward/back actions.

Do not render profile/avatar, GPS navigation, favorites or a current-weather
pill as inert controls. Recommend omitting them in this phase. The current API
provides route daily maxima, not current city weather or a condition icon.
Difficulty needs a verified classification source and its meaning; never derive
it from distance/elevation or copy a mockup value. These adaptations require
approval alongside the plan because the reference depicts more product scope.

## Navigation and state

Extend local screen state to `home | planner | preparation`, initially `home`.
Keep planner and preparation mounted with hidden-view accessibility exclusion.
Navigating Home/back must preserve inputs, map/plan, in-flight request ownership,
preferences, checklist and disclosures. Android Back: preparation → planner,
planner → Home, Home → normal OS behavior. Announce screen changes.

A deliberate route-preset selection changes planning inputs and therefore uses
the existing invalidation/version mechanism; ordinary navigation never does.
Do not replace an active plan on mere card exposure/search. Once a real plan
loads, expose its existing factual results and preparation CTA. Do not extract
or restyle Route Details, Route Planner or preparation during this phase.

## Exact proposed file scope

Modify:

- `apps/mobile/App.tsx`: Home entry, local navigation, presets and Back/state ownership.
- `apps/mobile/src/strings.ts`: Home copy, labels, source/demo/error messages.
- `apps/mobile/test/App.ui.test.tsx`: enter the planner explicitly in existing
  scenarios; retain every planning/preparation assertion and add navigation coverage.
- `docs/design/README.md`: approved Home scope and explicit reference adaptations.
- `docs/DEVELOPMENT_PLAN.md`: approved screen-by-screen roadmap, with prior evidence retained.
- `docs/testing/UI_REDESIGN.md`: acceptance mapping and actual verification results.
- This plan: approved decisions and acceptance status.

Add:

- `apps/mobile/src/screens/HomeScreen.tsx`.
- `apps/mobile/src/components/HomeRouteCard.tsx` (featured and regular variants).
- `apps/mobile/src/components/HomeNavigation.tsx`.
- `apps/mobile/src/home-routes.ts` (local typed catalogue and search/preset helpers).
- `apps/mobile/assets/routes/`: individually verified/licensed route photographs.
- `apps/mobile/assets/routes/README.md`: photo and catalogue provenance/credits.
- `apps/mobile/test/home-routes.test.ts` and `apps/mobile/test/HomeScreen.ui.test.tsx`.

Reuse existing theme/UI primitives without global restyling. No backend/shared
wire contract, environment file, dependency, university assignment or other-screen
redesign changes are proposed. A local catalogue type does not change shared APIs.

## Acceptance and verification

- H1: Home opens first with featured/default cards; no startup planning/AI calls.
- H2: Search, clear, expand, cards and navigation have observable actions; search
  empty states and missing images/metadata remain readable.
- H3: Every production fact/photo has recorded provenance; demonstration content
  is explicit; failed real requests never display synthetic route results.
- H4: Verified presets preserve coordinate order, validate through shared schemas,
  invalidate old work deliberately and retain real planning errors/retry behavior.
- H5: Home/planner/preparation/back transitions preserve existing state and
  in-flight freshness protection; hidden views are absent from accessibility.
- H6: 320/375/390/430-point widths, landscape and large text use wrapping/stacked
  cards, scalable type, 48-point controls, safe insets and unobscured final content.
- H7: Compare physical-iPhone screenshots with the reference at matched logical
  width: header/search proportions, hero crop/height, typography, spacing, radii,
  metric strip, recommendation grid, regional card and bottom bar. Record deliberate
  scope adaptations. Review VoiceOver, keyboard/search, scroll and every control.

Map H1–H6 to the new Home unit/UI cases and retained App regression scenarios.
Props/native-map doubles do not establish pixel fidelity or physical gestures.
Run root `npm run verify`, independent `npm run typecheck`, mobile Expo dependency
check and Android/iOS exports, plus `git diff --check`. Record device/iOS/Expo Go,
font settings, screenshots and outcomes for H7; keep pending checks explicit.
Visual approval of Home is required before starting the next screen. No paid
Mistral requests, commits, pushes or merges are authorized.

## Implemented content decisions

Four genuine entries are bundled with individually identified, licensed photos;
there is no demo route or fabricated missing metric. See the definitive
[asset/source record](../../apps/mobile/assets/routes/README.md).
Lovrenška jezera uses one authored itinerary's 10.42 km / 3 h 35 min / 1050 m
ascent, not the differing tourism variant. Storžič, Ojstrica and Piramida show
published time and summit altitude where distance/ascent are not established.
Summit altitude is explicitly labelled “Vrh”, never shown as ascent. Only the
featured source's explicit path classification is retained; other badges describe
the named approach rather than inventing a difficulty grade.

Three checked endpoint pairs populate the planner. Ojstrica opens manual map
selection because no exact pair was verified; it explains the missing preset.
Selecting another route deliberately invalidates old planning/preparation state;
ordinary navigation preserves it. The planner mounts lazily on first use and
then remains mounted. Map fitting is deferred for results received while hidden,
but returning to an already fitted plan does not reset a user's viewport.

The hero overlay adds a tiny code-generated alpha-ramp PNG; no photograph is
edited. No global theme/shared primitive or backend/shared contract changed.
