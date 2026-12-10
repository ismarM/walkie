# Walkie – Project Brief (Product Direction 2.0)

Revised 2026-12-06 for Product Direction 2.0. The original MVP brief (two-point planner, no accounts, no AI
chatbot) is kept in Git history; its scope is delivered or superseded. The roadmap is in
[product/ROADMAP.md](product/ROADMAP.md). The plan for removing generative AI is in
[product/AI_REMOVAL_PLAN.md](product/AI_REMOVAL_PLAN.md). This brief sets direction only. Each milestone still needs
its own approved specification before anyone implements it.

## 1. Vision

**Walkie is a complete hiking companion that helps users discover, plan, prepare for, navigate and save their hikes.**

Walkie gives hikers in Slovenia one connected flow: find the right route, turn it into a concrete plan, prepare for
that exact plan, follow it on the trail and keep a record of it afterwards. Every figure has a source. Walkie does not
invent route, time, weather or POI data.

## 2. Product pillars

| Pillar | What the user gets | Built today (2026-12-06) | Next |
|---|---|---|---|
| **Discover** | A large, varied, personalized route catalogue | 4 editorial routes. 2 have verified trails (F6). F5P profile ranks Home. Location search (F5S). | Much larger catalogue with sources and filters, personalized by profile |
| **Plan** | Accurate trail geometry, waypoints, rest stops, elevation | Planner, Create (2–10 points), POI stops and breaks (F4), verified trail display (F6) | Planning on verified trails (F6b, needs D12) |
| **Prepare** | Weather along the route at arrival times, ETAs, clothing advice, packing checklist | Schedule and ETAs, hourly weather at each ETA, sunrise/sunset warnings (F5). Equipment advice currently comes from AI. | Deterministic clothing and packing rules that explain themselves (replaces AI) |
| **Navigate** | Live GPS, offline maps, later 3D terrain navigation | 3D *preview* only. No GPS navigation. | Live GPS navigation (F7, done), then offline maps with fully offline interactive 3D navigation and a 2D fallback (F8) |
| **Save** | Saved plans, favorites, completed-hike history | Saved plans and favorites synced to Firestore (F2) | Completed hikes and personal history |
| **Share** (later) | Public routes, friends, following, shared activities | Nothing. Firestore rules block all cross-user access. | Only after the pillars above, with a privacy specification |

## 3. Problem

Planning a hike means juggling a route catalogue, a map or router, a weather forecast, hut and water information,
timing and a packing list, and then a separate app on the trail. Walkie connects these around one selected route, so
the forecast, timings and checklist always match the route the user will actually walk.

## 4. Target users

Recreational hikers in Slovenia, from beginners to experienced hikers. The app targets iOS and Android smartphones and
is developed and verified mainly on iPhone with the EAS development build.

## 5. Primary user journey

1. **Discover:** open Walkie, browse or search the catalogue, which is ordered by the hiker profile.
2. **Review:** open Route Details to see published and measured figures, the verified trail and a 3D preview.
3. **Plan:** adopt or adjust the route, add waypoints, stops and breaks, and set the departure.
4. **Prepare:** check the ETA timeline, weather at each ETA, warnings, clothing advice and the packing checklist.
5. **Navigate:** start the hike, follow live GPS on the planned route, keep working without signal, end the hike.
6. **Save:** keep the plan and record the completed hike in personal history.

## 6. Product principles

- **No generative AI in the active product.** Preparation advice comes from transparent, deterministic, tested rules.
  Each suggestion shows the reason that triggered it, for example "forecast 3 °C at the summit at 11:40".
- **Provenance over polish.** Keep published, measured and calculated figures apart. "Verified" means the geometry
  matches its source. It never means the route is safe.
- **No fabricated data.** A failed provider shows as unavailable or partial. Walkie never substitutes invented values.
- **Privacy by default.** Plans, tracks and locations stay private unless the user explicitly chooses to share.
  Start points can reveal a home address.
- **Keep the F5P design direction.** New screens follow the approved F5P onboarding and Profile visual language and
  the approved Home and Route Details presentation.
- **Honest capability.** Previews are not navigation. A screenshot or map export is not offline navigation.

## 7. Scope boundaries

In direction, each item delivered only through its own approved milestone:

- Firebase accounts and profile (already in place, superseding the original "no auth")
- Large catalogue and backend catalogue storage
- Foreground GPS navigation, offline maps and offline routes, completed-hike history
- 3D terrain navigation (a requirement of F8: fully offline, interactive, with a 2D fallback; architecture decided by the F8-0 spike)
- Social features: public routes, friends, following, shared activities (after navigation and offline)

Excluded until separately approved:

- Generative AI or LLM features of any kind
- Background GPS tracking other than the session-scoped tracking of an active hike approved in the [F7 specification](product/F7_LIVE_GPS_NAVIGATION.md) (D1, 2026-12-08)
- SOS or emergency functionality, voice-guided turn-by-turn navigation, automatic rerouting
- Payments, smartwatch support

## 8. Success criteria (direction level)

- **Discover:** the catalogue covers clearly more Slovenian hikes than today. Every route has a recorded source and
  licence, and the catalogue can be filtered and personalized.
- **Plan and prepare:** a user can plan a route, see weather at each ETA and get a clothing and packing checklist with
  a stated reason for every item, without any AI service configured.
- **Navigate:** a user can follow a planned route with foreground GPS on a physical device, including in a declared
  offline mode.
- **Save:** a user can find completed hikes in their history across devices.

## 9. Project boundaries

Walkie provides hiking planning, information and navigation assistance. It is not a certified emergency or safety
navigation solution. Users stay responsible for checking conditions, official forecasts and their own ability.
