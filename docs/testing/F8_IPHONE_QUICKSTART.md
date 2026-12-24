# F8 on the iPhone — quick start (one build, two checklists)

Branch **`test/f8-device-bundle`** (worktree `~/.t3/worktrees/walkie/f8-device`) = PMTiles reader (#43, which contains the F8-2 downloader #42) + the F8-0 3D spike (#40) + the latest main (Expo patch fix #44) + the Expo patches of PR #45 (2026-12-24). **It is a test bundle: never merge it.** Both dev screens are `__DEV__` only and not reachable in production builds.

## 1. One-time setup (≈ 5 min + EAS build)
```bash
cd ~/.t3/worktrees/walkie/f8-device
npm run f8:prep                         # npm install, inlines MapLibre into the git-ignored generated file, expo version check
# .env files: `npm run device` copies missing ones from the main checkout. Never print/commit them.
cd apps/mobile && npx eas-cli whoami || npx eas-cli login                    # EAS account (once)
npx eas-cli build --profile development --platform ios                       # ~15-25 min in the EAS cloud; install it on the iPhone
```
The EAS cloud build has its **own** environment (the sign-in variables are NOT taken from your local `.env`): see `docs/testing/DEVICE_RUN.md` ("EAS cloud build configuration is separate from local ignored files"). If Google sign-in is dead in the new build, that is the cause; the F8 screens themselves do not need sign-in.
**EAS build is REQUIRED once**, for two native reasons: (a) `react-native-webview` (F8-0) is not in your current build; (b) #44 and #45 bumped native Expo packages (`expo-file-system`, `expo-modules-core`, `expo-dev-launcher`, `expo-task-manager`). If the F8-0 screen says `mode line-only (no-engine)`, you are on the old build. The `development` profile keeps background tracking OFF (unchanged).

## 2. Start the app (every session)
```bash
cd ~/.t3/worktrees/walkie/f8-device
npm run device        # copies missing .env files, runs its own preflight, starts API + tunnels + Metro, prints the tunnel URL and the QR
# in a second terminal, with the tunnel URL it printed (AGENTS.md requires this before device testing):
EXPO_PUBLIC_API_URL=<printed-tunnel-url> npm run mobile:check
```
Open the QR in the Walkie dev build.
Reach both screens: Home → any route → route details → map card **3D** → right-hand button column:
* **database icon** = F8-2/PMTiles pack harness
* **cube icon** = F8-0 offline 3D spike

## 3. Checklist A — F8-2 downloader + PMTiles (≈ 20 min, no Xcode needed)
Open the database screen. Pick a source button first (`AWS terrain (xyz)`, `Mapterhorn terrain (PMTiles)`, `Protomaps basemap (PMTiles)`) and a route (`lovrenska-jezera`, `storzic`).
| # | Do | Expect |
|---|---|---|
| A1 | AWS source, **1 Estimate** → **2 Confirm and download** (Wi-Fi) → **Verify (deep)** | `complete: … tiles`, deep verify `ok=true problems=0`. **Write down the deep-verify ms: that is the real hashing speed (Hermes)** |
| A2 | Mapterhorn source, storžič: Estimate → download → Verify (deep) | ≈13 tiles, ≈2.1 MB (164 kB/tile), ok=true |
| A3 | Protomaps source, storžič: same | fewer than 50 tiles (the screen uses z10–14; the 50-tile / 1.2 MB figure was z10–15), ≈23 kB per tile, ok=true |
| A4 | **Airplane mode ON**, **Verify (deep)**, **Usage**, **List** | all still ok; no network needed |
| A5 | Airplane OFF. Start a bigger download (lovrenska, Mapterhorn), tap **Cancel** at ~50 %, **Estimate** (shows resumable), download again | resumes: the log says `reused` tiles, final verify ok |
| A6 | Start a download and **swipe the app away**; relaunch, reopen the screen, **Reconcile**, download again | reconcile report has no errors; resumes; verify ok |
| A7 | Download the two routes with the same source, **Delete this route pack** for one, **Verify (deep)** the other | the other stays ok; Usage shrinks only by unshared tiles |
| A8 | (optional) Fill the phone to <1 GB free, start a download | stops with `disk-full`/budget message, nothing half-visible in List |
Send: the on-screen log text, device + iOS version, the A1 deep-verify time, any `FAILED` line.

## 4. Checklist B — F8-0 offline 3D spike (≈ 60 min incl. 30 min soak)
Follow `docs/testing/F8_0_IPHONE_TEST.md` (identical steps T1–T12 and the soak; it needs the same build). Shortest useful pass (≈ 15 min): download test pack `lovrenska-jezera` (Wi-Fi) → Airplane ON → **T1** (3D + draped route within 5 s) → **T2** (Play x10, dot moves) → **T4** (read `fps` / `worst frame` while rotating) → **T5** (2D↔3D) → **T6/T7** (forced engine failure → line-only, manual re-enable) → **T10** (background 10 s). Targets: median ≥ 30 fps, no sustained < 15 fps, no crash.
**Note:** checklist B still uses the spike's own AWS 256 px terrain pack (`offline-spike/pack.ts`), so the iPhone does **not** yet render Mapterhorn 512 px WebP tiles in the viewer. That combination is only proven on desktop (`scripts/f8-pmtiles/viewer-from-pack.ts`, see the PR report); on-device wiring is the next integration step after your go.

Decision it feeds: whether MapLibre-in-WKWebView stays a candidate renderer. It is **not** approved as the production renderer.

## 5. If something fails
* Dev screen missing → you are not on this branch/QR, or the build is not a dev build.
* `unsupported-source` on Mapterhorn/Protomaps → you are not on the bundle branch (PMTiles needs #43).
* `integrity` (archive changed) → the vendor replaced the file; delete the pack and retry.
* Protomaps dated URL 404 → the daily build expired (kept ~1 week); tell me and I will bump the registry date. Pinned on 2026-12-24 to build `20261224`, so expect it to stop working around 2026-12-31. This affects only step A3; no new EAS build is needed after a bump.
