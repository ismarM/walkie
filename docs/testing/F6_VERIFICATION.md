# F6 — Verified trails (read-only display): verification record

Date: 2026-12-06 · Branch `feat/f6-verified-trails` (from `main` @ `9aa4254`) · Specification
[F6_VERIFIED_GPX.md](../product/F6_VERIFIED_GPX.md) rev. 3 (§16) · Evidence [F6A_SOURCE_INVESTIGATION.md](F6A_SOURCE_INVESTIGATION.md)
· Status: **Merged into `main` via PR #20 (regular merge commit, 2026-12-06) after both CI runs passed.** Physical iPhone verification was **not** explicitly confirmed by the user and is not recorded as passed. Environment: Linux, Node 24.22.2.

## Automated checks (executed for this record)

| Command | Result |
|---|---|
| `npm run verify` (gRPC codegen, **trails:check**, typecheck all workspaces, dev-script tests, all workspace tests, API build) | **exit 0**. Dev scripts 43/43, API 168/168, mobile unit 102/102, mobile UI 22 suites / 219 tests, shared 73/73 |
| `npx expo install --check` (apps/mobile) | Dependencies are up to date (no dependency added) |
| `npm run mobile:check` (this worktree, no tunnel) | Node + dependencies OK; FAIL on missing private `apps/mobile/.env` names and `EXPO_PUBLIC_API_URL` — expected in a fresh worktree; `npm run device` copies the `.env` files from the main checkout and supplies the tunnel URL. Not a code failure. |
| `npm run test:rules` | Not run — no Firestore rules or persisted data shape changed |
| GitHub CI (PR #20, `automated`, 2 runs) | **pass** (3 m 26 s, 4 m 13 s) at `8227370`; re-run on the final docs head before merge |
| `npm run verify` re-run before merge | **exit 0**, same counts |

Trail build output (`npm run trails:build`), every check passed:
- `lovrenska-jezera`: V2 32 ways → one line; V3 start 15 m from the Hribi.net trailhead (trimmed 504 m), end 5 m from the
  lakes' wetland outline; V4 Vrelenk 6 m, Planinka 28 m; V5 10 214 m vs 10 420 m (−2.0 %); V8 486 vertices; V9 max 25 m step
  7.7 m, spot heights 482/493, 1165/1165, 1388/1391 m; V6 ascent 1 053 m vs 1 050 m (+0.3 %). Spot heights were fixed in
  `config.json` before the elevation fetch.
- `storzic`: V2 11 ways → one line; V3 start 79 m, end 6 m; V4 Planina Jesenje 24 m, Škarjev rob 6 m, Vrh Žrela 665 m away;
  V5 3 539 m vs 3 590 m (−1.4 %); V8 211 vertices. Elevation pending (no V6/V9; D14).

New tests:
- `packages/shared/test/f6-trails.test.ts` (8): chaining/reversal and never bridging gaps; trimming never extends;
  densify keeps vertices, threshold ascent ignores noise; committed modules equal the deterministic build of the committed
  sources; broken sources fail (gap → V2, pinned version, avoid point → V4, wrong destination → V3, stale or spiky
  elevation → V9); registry contains only Lovrenška and Storžič; Storžič carries no elevation/ascent/profile/duration and
  the schema rejects adding them; Lovrenška trimmed and within the approved bounds.
- `apps/mobile/test/VerifiedTrailDetails.ui.test.tsx` (5): Lovrenška measured vs published figures, profile, trail map,
  no ORS preview request, no calculated time, ORS planner note; verification/licence/attribution and links; Storžič has
  no measured ascent, profile, elevation attribution, calculated time or descent/return wording; Ojstrica and Piramida
  unchanged; figures wrap at 320 pt with large text.
- `apps/mobile/test/NavigationPreview.ui.test.tsx`: Lovrenška Details → 3D shows the trail with measured distance/ascent and
  "Čas po viru", no ORS request; Storžič 3D shows only its trail, "Ni preverjen" ascent, published time, no "~" estimate.

Changed existing tests (behaviour changed by the approved spec, assertions not weakened):
- Storžič/Lovrenška Details previously asserted "no published geometry" or the ORS auto-preview. They now assert the
  verified trail (`published-geometry-verified`) and, additionally, that a user's own ORS figures never appear in the
  trail map or trail figures (`RouteDetailsScreen`, `App`, `Catalogue` tests).
- The ORS auto-preview, cache and late-response race tests (`Premium D1/D2`, `Polish` map affordance, `M2C C2` strip
  layout) moved to **Piramida**, the remaining catalogue route with presets and no trail; their assertions are unchanged
  except route-specific values. D2's retry part became its own test.

All provider calls are mocked in automated tests. Trail sources were fetched once during curation (Overpass, OpenTopoData)
and are committed; the app makes no trail-related network request.

## iPhone device test (EAS development build — no native change, the current build is sufficient)

Start (repository root of this worktree):

```sh
git switch feat/f6-verified-trails   # or open the PR worktree
nvm use && npm install --include=dev
npm run device                       # copies missing .env from the main checkout, preflight, API + tunnels + Metro, QR
```

Scan the **new** QR with the iPhone camera and open it in the Walkie development build (not Expo Go). Then:

1. **Lovrenška jezera — Details.** Home → "Lovrenška jezera".
   - Under the hero, a white card shows **"Na trasi · izmerjeno"**: 10,2 km · ↑ 1.053 m · 1.524 m. Below it, after a
     divider, **"Po viru · Hribi.net"**: ≈ 3 h 35 min · 10,4 km · ↑ 1.050 m, with the note that the time is from the source.
   - A green **"Preverjena trasa"** badge sits next to the difficulty badge.
   - Expected: no "Samodejni izračun predogleda poti …" loading state. The map card shows the trail immediately, also in
     flight mode. Footer: "10,2 km · ↑ 1.053 m" and a "Preverjena trasa" chip.
2. **Elevation profile.** Below the map: "Višinski profil", range 482–1.524 m, a rising bar chart from 0 km to 10,2 km,
   with "Vrelenk · Planinka" on the axis. Check readability in light mode and with large text.
3. **3D.** Tap the map's 3D button and "Ogled v 3D". The header subtitle reads "Preverjena trasa · OpenStreetMap". The sheet
   is titled "Preverjena trasa" with Razdalja 10,2 km · Vzpon ↑ 1.053 m · Čas po viru ≈ 3 h 35 min. The line runs from
   the Hribi.net trailhead in Lovrenc to the lakes' boardwalk. Back returns to the same Details scroll position.
4. **Sources.** Open "Zemljevid in točke". It should show the meaning of "preverjena trasa" (not safe/open/passable), six
   ticked checks, the 504 m trimming note and "ne terenski ogled". Open "Viri in podatki" and tap "Trasa: OpenStreetMap
   relacija 1675080" (opens OSM) and "Licenca trase · ODbL 1.0". The footer shows the OSM/ODbL and Copernicus attribution.
5. **Storžič — geometry only.** Home → "Storžič".
   - "Na trasi" shows only **3,5 km**, plus the note "Višina te trase še ni preverjena …". There is no measured ascent, no
     highest point and no elevation profile.
   - "Po viru" still shows ≈ 3 h 5 min · 3,6 km · ↑ 1.015 m.
   - In 3D: Vzpon "Ni preverjen" and Čas po viru ≈ 3 h 5 min. The line goes via Planina Jesenje and the Škarjev rob ridge,
     **not** through Žrelo.
   - Confirm there is no descent or "return the same way" suggestion anywhere.
6. **Unverified routes.** Ojstrica and Piramida look exactly as before: published strip, no badge. Piramida still shows
   the automatic ORS preview (needs the API tunnel).
7. **ORS planning preserved.** On Lovrenška, tap "Uredi pot" and read the note above it ("… izračuna novo povezavo … (ORS).
   Ta ni preverjena trasa."). Tap "Načrtuj pot" in the Planner and check that a calculated route appears as before. Then
   open 3D from the **Planner**: it shows the calculation, not the trail. Save the plan, reopen it from "Moje poti" and
   check that it is unchanged.
8. **Regression spot checks.** Favorites heart on Details, "Poti s spleta" → Storžič (same trail), Create route, Profile
   and onboarding are unchanged. VoiceOver on the figures card reads e.g. "Dolžina na trasi: 10,2 km" and "Čas po viru:
   ≈ 3 h 35 min"; the badge reads "Preverjena trasa: OpenStreetMap, preverjeno 6. 12. 2026".

## Not verified here

The device checklist above has **not** been confirmed by the user; the merge was approved without a recorded iPhone result.
Physical-device rendering of the map, profile, 3D flyover line and VoiceOver; Android; the trail's current condition and
on-the-ground waymarking (desk review only); D12 walking-time validation (not started); GURS lidar for Storžič (D13).
