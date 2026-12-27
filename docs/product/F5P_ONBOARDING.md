# F5P — Personalized Onboarding & Hiker Profile

Status: **APPROVED (D1–D8), IMPLEMENTED and MERGED — PR #18, `main` @ `c381dfd` (2026-12-06), after the user's iPhone review ("looks and works great", design approved) and passing CI.**
Since [UI7](UI7_VSTOP_IN_PROFIL.md) the questions are one screen, the home region is not asked or used (D7 and AC14 included) and areas without
routes are not offered. The profile format, sync, pace seed and "never block on errors" below still apply.
Rev. 2 records the approvals and clarifications below, and the refinements made during implementation (§13).

Approval clarifications (user, 2026-12-06):
1. Onboarding is shown **once to existing users too**, and stays skippable.
2. Users **outside Slovenia** can skip region selection (an explicit "Živim zunaj Slovenije" answer, or no answer).
3. The home-region search bias applies **only when no more relevant location is known**.
4. **New plans inherit the profile pace; existing saved plans retain their own pace.**
5. If no routes match the user's region, **general recommendations** are shown.
6. Onboarding and Profile UI have full design freedom; keep it beautiful, short and free of technical clutter.
Baseline: `origin/main` @ `b6fcb97` (F5S merged). Milestone ID **F5P** (as reserved in
[F5 §9 / D11](F5_SMART_PREPARATION.md) and [blueprint V3 §7](WALKIE_PRODUCT_BLUEPRINT_V3.md)); F6 stays GPX.

## 1. Goal

A signed-in hiker answers a few light questions once, and Walkie then:

1. orders the Home suggestions around where and how they like to hike, and says *why*;
2. starts every new plan with their usual pace (the F5 `resolvePace` seam);
3. pre-selects their experience level for preparation advice (the existing
   `preferences.experience` field);
4. lets them change any answer later in Profile, or skip all of it, without ever losing
   access to the app.

Non-goals: a social profile, statistics, fitness/health data, an exact home location,
AI-generated recommendations, background location, account deletion (no deletion flow exists
today; out of scope here too).

## 2. What exists today (inspected at `b6fcb97`)

| Area | Current behaviour | Consequence for F5P |
|---|---|---|
| Auth (`apps/mobile/src/auth/AuthProvider.tsx`, `App.tsx` `AuthGate`) | Mandatory Firebase sign-in (Google, e-mail/password). `AuthGate` → `AuthLoading` / `AuthScreen` / app. Per-account providers are keyed by `uid`, so switching accounts remounts everything. | Onboarding gate sits **inside** `AuthGate`, after the user is known, in a new provider keyed by `uid`. |
| Profile (`AuthScreens.tsx` `ProfileScreen`) | Photo, display name (editable, stored in Firebase Auth), e-mail, sign-in method, "Moje poti", password reset, log out. | Add a "Pohodniški profil" section; the display name stays in Firebase Auth (not duplicated in Firestore). |
| Firestore (`firestore.rules`, `saved/cloud.ts`, `saved/use-records.ts`) | Only `users/{uid}/{plans,favorites}/{id}` with an opaque `{id, version, deleted, payload}` envelope; AsyncStorage outbox per `uid`; 12 s deadline; rules tested in `test/firestore.test.mjs` on the emulator. | Profile needs its own typed path and rules (§6). Same offline-cache pattern, no envelope. |
| Pace (`packages/shared/src/pace.ts`, `PreparationPanel.tsx`, `plan-schedule.ts`) | `resolvePace({perHike, profileDefault})` exists; `profileDefault` is always `undefined`. Picking "Običajen" stores `pace: null` ("follow default"). Saved plans store optional `pace`. | With a profile default, `null` becomes ambiguous ("explicitly Standard" vs "follow profile"). Must be resolved — **D4**. |
| Experience | `PreparationPreferencesSchema.experience: 'beginner' \| 'regular' \| 'experienced' \| null`; chosen per session in Preparation; **not saved** with plans (reset to `null` on reopen). | Profile reuses the same enum and seeds the session value. |
| Route discovery (`packages/shared/src/catalogue.ts`, `HomeScreen.tsx`) | 4 editorial `homeRoutes` (Lovrenška jezera, Storžič, Ojstrica, Piramida); free-text `region`; `regional` flag drives a hard-coded "Okolica Maribora" section; "Predlogi zate" shows all routes in fixed order; difficulty from a cited source or `unknown`; published duration. The gRPC "Poti s spleta" catalogue serves the same 4 routes. | Personalization can honestly only **reorder and explain** 4 routes. The catalogue needs structured region/area tags (§7.1). |
| Location search (F5S) | `POST /api/places/search` with optional `focus` (bias only). | Optional: use the home-region centre as the default search focus (§7.4, **D7**). |

## 3. Principles

- **Never a wall.** Every onboarding screen can be skipped; a failure to load or save the
  profile never blocks Home, planning or saved plans.
- **Few questions, no typing.** Max four question screens, each answerable with one or two taps;
  every question has a "no preference" answer.
- **Honest personalization.** Recommendations reorder real catalogue routes using only fields
  the catalogue actually has (sourced region, published duration, sourced difficulty). No
  invented routes, no "safe for you" or "perfect match %" claims, `unknown` difficulty is never
  treated as easy. When nothing matches, say so.
- **Coarse, minimal data.** A region, not coordinates. No age, gender, health or fitness data.
- **Home region is never used for time zones, ETAs or weather** (F5 P5 stays in force).
- **Saved plans never change silently** because a profile answer changed (**D4**).

## 4. Profile content

| # | Question (indicative SL copy) | Answers | Used for |
|---|---|---|---|
| Q1 | *Kje si doma?* | one of the 12 Slovenian statistical regions, "Živim zunaj Slovenije", or no answer ("Raje ne povem") | "Near you" section and ranking; optional default search focus (D7) |
| Q2 | *Kje najraje hodiš?* | up to 3 hiking areas (multi-select, §4.1), or "Kjerkoli" | Ranking |
| Q3 | *Koliko izkušenj imaš s pohodi?* | Začetnik / Redni pohodnik / Izkušen pohodnik / "Ne želim povedati" | Ranking (difficulty), Preparation default |
| Q4 | *Tvoj običajni tempo?* + *Kako dolge pohode imaš najraje?* (one screen, two small groups) | Pace: Počasen / Običajen / Hiter (existing labels + approximate note). Length: Krajši (do 2 h) / Pol dneva (2–5 h) / Cel dan (5 h+) / "Vseeno" | Pace: default for new plans. Length: ranking against **published** duration |

Q1+Q2 may be combined on one screen if the designer prefers (§9); content and order of
meaning stay fixed. Interests such as "lakes / summits / huts" are **deferred**: the catalogue
has no structured field for them, so they could not be used honestly (**D6**).

### 4.1 Region and area vocabularies (fixed IDs, SL display labels)

`HomeRegion` — the 12 statistical regions (SURS): `pomurska, podravska, koroska, savinjska,
zasavska, posavska, jugovzhodna, osrednjeslovenska, gorenjska, primorsko-notranjska, goriska,
obalno-kraska`. Unambiguous, stable and familiar for "where I live".

`HikingArea` (proposal, **D3**): `julijske-alpe` (Julijske Alpe), `karavanke` (Karavanke),
`kamnisko-savinjske-alpe` (Kamniško-Savinjske Alpe), `pohorje-kozjak` (Pohorje in Kozjak),
`predalpsko-hribovje` (Predalpsko hribovje — Škofjeloško, Cerkljansko, Polhograjsko, Posavsko),
`primorska-kras` (Primorska, Kras in Notranjska), `dolenjska-bela-krajina` (Dolenjska, Kočevsko
in Bela krajina), `severovzhod` (Haloze, Slovenske gorice in Goričko).

IDs are the contract; labels/order may be refined by the designer without a contract change.

## 5. User flows

### 5.1 First sign-in (and first launch after F5P for existing accounts — D2)

```
AuthGate (user known) → HikerProfileProvider(uid) loads profile
  ├─ loading ≤ 4 s → existing AuthLoading
  ├─ doc does not exist (definitive "not found") and no local record → Onboarding
  ├─ doc exists (completed or skipped)                                → App (Home)
  └─ read failed / timed out and no local record                     → App (Home), no onboarding now;
                                                                        retried next launch (§8 E3)
Onboarding: Welcome → Q1 → Q2 → Q3 → Q4 → Done ("Tvoji predlogi" preview) → Home
```

- **Welcome**: greets by display name if present, one sentence of value ("Prilagodimo predloge
  in tempo tebi. Traja pol minute."), primary "Začni", secondary "Preskoči".
- **Each question**: Back, "Preskoči" (skips the rest), and Next. Unanswered = `null`.
- **Done**: short summary of answers + up to 3 personalized suggestions (real routes with their
  reasons), "Na Domov". Also states: "Odgovore lahko kadarkoli spremeniš v Profilu."
- **Skip anywhere** saves the answers given so far with `onboarding.status = 'skipped'`, then Home.
- Finishing saves with `onboarding.status = 'completed'`.
- Onboarding is **never shown automatically again** for that account once a record exists
  (completed or skipped), on any device.
- Killed mid-flow: no record was written → onboarding shows again next launch, starting at
  Welcome (no partial-draft persistence; the flow is short).

### 5.2 After skipping

Home's "Predlogi zate" header offers a quiet inline action "Prilagodi predloge" (not a modal,
not a banner that blocks content) while no answer is set. It opens the same question flow.
Profile always has the entry.

### 5.3 Editing in Profile

Profile → "Pohodniški profil" card listing the five answers ("Ni izbrano" when null). Tapping a
row opens that single question (same component as onboarding) with Save/Cancel; "Ponovi uvodna
vprašanja" opens the full flow pre-filled. "Ponastavi personalizacijo" (confirm dialog) sets all
answers to `null`, keeps the record (so no automatic re-prompt). Changes apply immediately to
Home ordering and to **new** plans only (D4).

### 5.4 Using the profile elsewhere

- **New plan** (Planner, Create, Home preset → Planner): the session starts with
  `pace = profile.pace ?? 'standard'` and `preferences.experience = profile.experience`. A small
  caption in the pace control: "Privzeto iz profila" while the value equals the profile default.
- **Reopened saved plan**: keeps its stored pace (legacy absent = Standard, as today). Experience
  is seeded from the profile (it is not stored on plans).
- **Account switch / logout**: provider remounts per `uid`; the previous account's profile is
  never visible or used.

## 6. Data contract and persistence

### 6.1 Shared schema (`packages/shared/src/hiker-profile.ts`)

```ts
HomeRegionSchema     = z.enum([...12 ids])
HikingAreaSchema     = z.enum([...8 ids])
ExperienceSchema     = PreparationPreferencesSchema.shape.experience   // same enum, nullable
HikeLengthSchema     = z.enum(['short', 'half-day', 'full-day'])
OnboardingStatus     = z.enum(['completed', 'skipped'])

HikerProfileSchema = z.strictObject({
  schemaVersion: z.literal(1),
  onboarding: z.strictObject({status: OnboardingStatus, version: z.literal(1), at: z.string().datetime()}),
  homeRegion: HomeRegionSchema.or(z.literal('outside-slovenia')).nullable(),
  preferredAreas: z.array(HikingAreaSchema).max(3),          // unique; [] = anywhere
  experience: ExperienceSchema,                              // null = not told
  pace: PacePresetSchema.nullable(),                         // null = not told → 'standard'
  hikeLength: HikeLengthSchema.nullable(),
  updatedAt: z.string().datetime(),
})
```

- **Tolerant read**: when parsing data from Firestore, each preference field falls back to its
  "not told" value if it is unknown or invalid (`.catch(null)` / filter unknown areas), so a doc
  written by a newer app version never breaks an older one. A doc whose `onboarding` cannot be
  parsed counts as an existing, **skipped** record (never re-prompts, never crashes).
- **Strict write**: the app only writes values that pass the strict schema.
- `resolvePace({perHike, profileDefault: profile?.pace})` becomes the single seeding function.

### 6.2 Firestore

Path: **`users/{uid}/profile/hiker`** (one fixed document; **D5**). Typed fields (not the F2
opaque `payload` envelope), so rules can validate enums. `updatedAt`/`onboarding.at` are written
as ISO strings by the client; rules check type and size (server timestamps are not needed for
last-write-wins between one person's devices).

Rules (added as a separate `match` block; the existing plans/favorites block is unchanged):

- read, create, update, delete only if `request.auth.uid == uid` and the doc id is `hiker`;
- `keys().hasOnly([...the 8 top-level fields])` and `hasAll` of them;
- `schemaVersion == 1`; `onboarding` map with exactly `status in ['completed','skipped']`,
  `version == 1`, `at is string && size <= 40`;
- `homeRegion == null || homeRegion in [12 ids, 'outside-slovenia']`; same pattern for `experience`, `pace`,
  `hikeLength`;
- `preferredAreas is list && size() <= 3 && every element in [8 ids]` (rules check
  `hasOnly(allowedIds)` on the list);
- `updatedAt is string && size() <= 40`;
- no other path under `users/{uid}` becomes writable.

Concurrency: **last write wins per document** (preferences, one person). Status never regresses:
the client never writes a record without `onboarding`, and "Ponastavi" keeps the existing status.

### 6.3 Mobile state (`apps/mobile/src/profile/`)

- `HikerProfileProvider` (keyed by `uid`, mounted in `AuthGate` around the existing providers)
  exposes `{status: 'loading' | 'needs-onboarding' | 'ready' | 'unknown', profile, save, reset}`.
- Firestore I/O in `profile/cloud.ts` (no Firestore calls in UI components), 12 s deadline as in
  F2, AsyncStorage cache at `walkie-f5p:{encodeURIComponent(uid)}:profile` holding
  `{profile, pending: boolean}`.
- Startup: read cache → if present, use it immediately (no onboarding) and refresh from
  Firestore in the background; remote newer `updatedAt` wins unless a local write is pending.
- Save: write cache with `pending: true` → update UI immediately → push → clear `pending`.
  Pending writes are retried on next launch and when the app returns to foreground.
- Logout leaves the per-`uid` cache (like F2 plans) but it is only ever read for that `uid`.

### 6.4 API

**No backend change.** The profile never leaves the client except to Firestore. The
Preparation request keeps sending only `experience` (as today); no identifiers, region or other
profile data are added to API or Mistral requests. If D7 is approved, only the coarse region
centre is sent as the existing optional `focus` of place search.

## 7. Personalized recommendations

### 7.1 Catalogue data (shared `homeRoutes`)

Tags live in a separate map `ROUTE_PROFILE_TAGS` (route id → `{homeRegion, areas}`) next to `homeRoutes`, so the
published `HomeRoute` record and its gRPC wire form stay unchanged. `homeRegion` = statistical region of the
**start point's municipality**; `areas` = hiking area of the destination. Implemented values (comments in `catalogue.ts`):

| Route | homeRegion | areas |
|---|---|---|
| Lovrenška jezera | podravska (Lovrenc na Pohorju) | pohorje-kozjak |
| Storžič | gorenjska | kamnisko-savinjske-alpe |
| Ojstrica (Bled) | gorenjska | julijske-alpe (Lake Bled lies in the Julian Alps) |
| Piramida (Maribor) | podravska | none (range not sourced) |

Unsourced assignments stay `null` / `[]` and simply earn no match. The gRPC catalogue is not changed.

### 7.2 Ranking (pure function in `packages/shared`, `rankHomeRoutes(routes, profile)`)

Deterministic, explainable, no I/O. For each route, collect **reasons**:

- `area` — route `areas` ∩ `preferredAreas` non-empty → "Območje, ki ga imaš rad: Julijske Alpe";
- `home` — route `homeRegion == profile.homeRegion` → "V tvoji regiji: Gorenjska";
- `length` — published duration band matches `hikeLength` (upper bound when a range is given;
  bands: < 2 h, 2–5 h, ≥ 5 h) → "Objavljen čas ≈ 3 h 35 min ustreza tvoji izbiri";
- `difficulty` — only when difficulty is sourced:
  - beginner: `easy` → reason "Lahka označena pot (po viru)"; `demanding` / `very-demanding` →
    *no reason*, ranked below others and shown with the existing difficulty badge;
  - regular: `very-demanding` ranked lower; experienced: no adjustment;
  - `unknown` → never a positive reason, never treated as easy.

Order: non-demoted routes first (beginner/regular demotion), then by number of positive reasons (area, home,
length, easy-for-beginner), then the existing editorial order as a stable tie-break. **No routes
are hidden**; nothing is scored as a percentage. With no profile answers the order is exactly
today's.

### 7.3 Home presentation

- "Predlogi zate" uses the ranked list; each card may show up to 2 reasons (short chips or one
  line — designer's choice), announced to VoiceOver.
- The hard-coded "Okolica Maribora" section becomes "V tvoji regiji · {region}" listing routes
  with matching `homeRegion` when a home region is set; with no home region it remains as today.
  If the region has no catalogue route, the section keeps the general selection ("Okolica Maribora") with
  the note "V regiji {X} še nimamo preverjenih poti, zato prikazujemo splošne predloge." (clarification 5;
  no fabricated suggestions). Abroad / no home region: the section is unchanged.
- If no route has any positive reason: suggestions keep the editorial order with the note
  "Za tvoje izbire še nimamo ujemajočih se poti — prikazujemo izbor urednikov."
- Search, "Vse poti", favorites and "Poti s spleta" are unchanged (not personalized).

### 7.4 Default search focus (D7, clarification 3)

`placeSearchFocus(viewportCentre, initialCentre, homeRegion)` in `packages/shared`: the seat town of the
home region (`HOME_REGION_CENTRES`) is used as `focus` **only while the Planner/Create map is still at its
untouched initial view** (within 0.02°, because the native map may nudge its first region). Any pan, chosen
point or fitted route moves the map further and wins. Abroad or no region → the current behaviour. Bias only;
results remain Slovenia-wide.

### 7.5 Known limitation

With 4 editorial routes, personalization is mostly reordering and explanation. The contract is
designed so a larger sourced catalogue (F6) improves results without changes.

## 8. Edge cases

| # | Case | Required behaviour |
|---|---|---|
| E1 | Skip on Welcome | Record `{status:'skipped', all null}`; Home; no re-prompt. |
| E2 | Skip on Q3 after answering Q1–Q2 | Q1–Q2 kept, rest null, status `skipped`. |
| E3 | Firestore read fails/times out, no cache | Show Home (status `unknown`), no onboarding now; try again next launch. Never show onboarding on an error. |
| E4 | Save fails at Done | Enter Home immediately; cache keeps `pending`; quiet retry; Profile shows "Shranjeno na napravi, sinhronizacija čaka" until synced. |
| E5 | Offline first launch on a new device, no cache | Same as E3 (cannot know whether completed elsewhere). |
| E6 | Completed on device A, B already open | B picks it up on next foreground/launch; no onboarding on B once the doc exists. |
| E7 | Pending local write vs newer remote | Local pending wins and is pushed (LWW); otherwise remote newer `updatedAt` wins. |
| E8 | Invalid/unknown values in doc | Tolerant read per field; no crash; next save rewrites a valid doc. |
| E9 | Account switch / logout during onboarding | Flow unmounts with the provider; nothing written for the other account; new account starts its own check. |
| E10 | Existing account (pre-F5P), no doc | Onboarding once (D2). Existing plans unaffected. |
| E11 | Profile pace changed | Only new plans use it; saved plans and their forecast/advice fingerprints unchanged (D4). |
| E12 | User picks "Običajen" while profile default is "Hiter" | Stored explicitly as `standard`, not as "follow default" (D4). |
| E13 | Beginner + only demanding routes match area | Routes still shown (badge visible), ranked lower, no "suitable" wording. |
| E14 | Display name missing | Welcome uses neutral greeting. |
| E15 | VoiceOver / large text | All controls labelled, radios/checkboxes expose selected state, progress announced ("Vprašanje 2 od 4"), layout scrolls at max Dynamic Type. |
| E16 | Rules emulator: other user / unauthenticated | All reads/writes denied (tested). |

## 9. Design brief — creative freedom

Fixed by this spec: the content of §4, skip/back on every screen, max four question screens,
no free-text input, the honesty rules of §3/§7, accessibility of E15, and the existing theme
tokens (`colors`, `spacing`, typography) as the base.

Open to the designer: layout, illustrations (e.g. a stylised Slovenia map for regions/areas —
must not imply GPS precision), motion and transitions, whether Q1+Q2 share a screen, card vs
chip styles for reasons, the Done-screen preview, final Slovenian copy and tone, and where the
"Prilagodi predloge" entry sits in Home. Avoid: long intros, permission prompts (onboarding
asks for **no** permissions), technical terms (Firestore, sync IDs, pace factors beyond the
existing "približno +25 % časa" detail).

## 10. Acceptance criteria

**Onboarding**
- AC1 A signed-in account with no profile doc sees Welcome after sign-in; with a doc it lands on Home.
- AC2 Every onboarding screen has working Back (except Welcome) and Skip; Skip saves given answers with `skipped`.
- AC3 Completing writes a valid doc with `completed`; Done shows ≤ 3 real routes with reasons.
- AC4 Onboarding never appears automatically again for that account on any device after a record exists.
- AC5 Read error/timeout without cache never shows onboarding and never blocks Home (E3/E5).
- AC6 Save failure never blocks Home; pending write is retried and eventually synced (E4).

**Profile**
- AC7 Profile lists all five answers; each can be edited individually and saved; "Ponovi uvodna vprašanja" and "Ponastavi personalizacijo" behave per §5.3.
- AC8 Edits update Home ordering immediately and affect new plans only.

**Planning integration**
- AC9 A new Planner/Create plan starts with the profile pace (`standard` when null) and profile experience.
- AC10 Explicit "Običajen" is stored as `standard`; a reopened legacy plan without `pace` stays Standard regardless of profile.
- AC11 Changing the profile pace changes no saved plan's ETA, schedule fingerprint or outdated state.

**Recommendations**
- AC12 `rankHomeRoutes` is deterministic; with an empty profile the order equals today's.
- AC13 Reasons appear only for fields with sourced data; `unknown` difficulty never yields a reason or easy treatment.
- AC14 No route is hidden; empty-match and empty-region states show the honest copy of §7.3.
- AC15 Home region is not used for time zones, ETAs or weather (assertion in tests).

**Security & isolation**
- AC16 Emulator rules tests: owner read/create/update/delete succeed; other user and unauthenticated fail; wrong doc id, extra/missing keys, invalid enums, > 3 or unknown areas, wrong types all fail; existing plans/favorites tests still pass.
- AC17 Account switch shows only the active account's profile; caches are keyed by `uid`.
- AC18 No profile data is sent to the Walkie API or Mistral beyond the existing `experience` field (and the region centre as `focus` only if D7).

**Quality gates**
- AC19 `npm run verify` and `npm run test:rules` pass; Expo compatibility unchanged; no new dependency.
- AC20 iPhone review by the user on the EAS development build (fresh account, existing account, skip path, Profile edit, offline launch).

## 11. Tests and implementation outline (after approval)

Automated (mocks for Firestore/AsyncStorage, no live services):
- shared: schema strict/tolerant parsing; `rankHomeRoutes` table tests (each reason, beginner
  demotion, unknown difficulty, empty profile, tie-break stability); pace seeding incl. E12.
- rules: extend `test/firestore.test.mjs` per AC16.
- mobile: provider state machine (loading, not-found, found, error, timeout, cache-first,
  pending retry, account switch); onboarding UI (skip at each step, back, a11y labels, Done
  preview); Profile edit/reset; Home ordering, reasons, empty states; Planner/Create seeding.

Order of work: shared schema + ranking → rules + tests → provider + cache → onboarding UI →
Profile → Home + planning seeds → docs (`ARCHITECTURE.md`, `API_CONTRACT.md` note "no API
change", `NEXT_STEPS.md`, verification record). Estimated scope: mobile + shared + rules; no API.
No new npm dependency; no native module, so **no new EAS build** is expected (confirm at
implementation time).

## 12. Decisions (approved 2026-12-06)

- **D1 — Scope of questions:** Q1 home region, Q2 up to 3 hiking areas, Q3 experience, Q4 pace +
  preferred hike length. Interests deferred (D6).
- **D2 — Existing accounts:** show onboarding once to existing accounts after the update
  (recommended; skippable) vs only to accounts created after F5P.
- **D3 — Vocabularies:** 12 statistical regions for home; the 8 hiking areas of §4.1; per-route
  assignments sourced during implementation (§7.1).
- **D4 — Pace semantics (recommended: snapshot):** new plans copy the profile pace explicitly;
  saved plans never follow later profile changes; explicit "Običajen" is stored as `standard`
  instead of `null`. Alternative: plans with no override follow the live profile default
  (ETAs/forecast/advice of saved plans would shift and go outdated when the profile changes).
- **D5 — Storage:** Firestore `users/{uid}/profile/hiker`, typed fields validated by rules,
  last-write-wins, AsyncStorage cache per `uid`; no backend change.
- **D6 — Interests (lakes, summits, huts, viewpoints):** defer until the catalogue has structured
  tags (recommended) vs ask now and store unused.
- **D7 — Home region as search focus:** use the region centre as the default place-search bias
  when nothing else is known (sends a coarse point to our API/ORS; recommended yes) vs no.
- **D8 — "Okolica Maribora" section:** replace by "V tvoji regiji" driven by the home region
  (recommended) vs keep it and add personalization only to "Predlogi zate".

## 13. Implementation notes (rev. 2)

- **Pace (D4, clarification 4).** New Planner/Create sessions are seeded with `profile.pace` and
  `profile.experience` (`usePlanSchedule(usePlanSeed())`). Because saved plans never follow the profile,
  `pace: null` on a plan stays unambiguous (= Standard, as before F5P), so the F5 behaviour of storing
  "Običajen" as `null` was kept; no stored plan changes shape. An untouched new session follows later profile
  edits; once the user changes anything or a saved plan is restored, it never does. Reopened plans take
  their own pace and the profile experience (experience is not stored on plans). Preparation shows
  "Tvoj običajni tempo iz profila." when the plan pace equals the profile pace.
- **Gate.** `HikerProfileProvider` (keyed by `uid`) + `ProfileGate` in `App.tsx` `AuthGate`. Loading shows the
  existing `AuthLoading` for at most 4 s. The first-run flow stays mounted until the user leaves Done, even
  though the record is saved when they finish. Edits open the same flow in a full-screen modal.
- **Re-running the questions** from Home or Profile and finishing marks the record `completed`; closing saves
  nothing. A record never regresses from `completed` to `skipped`.
- **Storage.** AsyncStorage `walkie-f5p:{uid}:profile` (`{profile, pending}`), Firestore via
  `profile/cloud.ts` with a 12 s deadline; retried on foreground. No backend change, no new dependency,
  no native module (the existing F5S development build is sufficient).
- **Home.** Featured = best-ranked route (its badge shows the reason); "Predlogi zate" = next two; quiet
  "Prilagodi predloge sebi" entry while no answer is set; honest general-recommendation notes.
