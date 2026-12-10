# F8-0 — exact iPhone test instructions

Throwaway spike (`spike/f8-0-offline-3d-feasibility`, draft PR). It tests ONE question on your iPhone: **can a MapLibre GL JS page inside a WKWebView show interactive
3D terrain, a draped route and a moving marker from local files only, fast enough and cool enough?** Nothing here touches a real hike: the marker is driven by a replay of
fixture fixes run through a private copy of the F7 engine. Allow about 60 minutes (30 of them for the soak).

## 0. Build prerequisites (once)

1. `git fetch && git checkout spike/f8-0-offline-3d-feasibility` in your worktree, then `npm install --include=dev` in the repository root.
2. `node scripts/f8-spike/build-viewer-assets.mjs` — inlines MapLibre GL JS into a git-ignored generated file (without it the screen reports "engine unavailable" and shows only the line-only fallback).
3. **A new EAS development build is required**: the spike adds the native module `react-native-webview` (Expo-pinned 14.0.1), which your installed development build does not contain (to be confirmed: if the screen says `mode line-only (no-engine)` the module is missing).
   `cd apps/mobile && npx eas-cli build --profile development --platform ios`, install it. Background tracking stays OFF (this is the normal `development` profile).
4. `EXPO_PUBLIC_API_URL=<tunnel-url> npm run mobile:check`, then `npm run device` (AGENTS.md / `docs/testing/DEVICE_RUN.md`). Open the freshly printed QR in Walkie.

## 1. Reach the spike screen

Home → any route → **route details** → tap the map card's **3D** → in the preview, the right-hand button column has a flask (existing expo-maps experiment) and a **cube** button
(`Open F8-0 offline 3D spike (development)`). Tap the cube. (Dev builds only: `__DEV__`.)

## 2. Get the test pack (needs network, once)

Choose `lovrenska-jezera` (Pohorje, 10 km, 482→1524 m, verified elevation) and tap **Download test pack**: 49 tiles, about 5.6 MB. Then `storzic` (Alps, 3.5 km up to 2132 m): about 2.6 MB.
The header must read `pack: ready`. Both packs stay on the phone (Documents/walkie-spike-f8).

## 3. Go offline

Turn **Airplane mode ON** and Wi-Fi off (Control Center), screen stays in the spike. Metro disconnects; that is expected: do **not** reload the JS bundle.
(A true cold start offline needs a Release/preview build; that is a gate for F8-4, not for this spike.)

## 4. Checks (record each as PASS/FAIL + number in the sheet)

| # | Action | Expected |
|---|---|---|
| T1 | Header shows `mode 3d (ok)`; the 3D terrain appears with the orange route draped on it | Terrain visible in under 5 s; route continuous, no gaps, no flicker/z-fighting while rotating |
| T2 | Press **Play**, speed `x10` | White-orange dot moves along the route, the dark "walked" line grows, `remaining … m` decreases; no network error in the log |
| T3 | Two-finger rotate, pinch zoom, tilt with two-finger drag; then the buttons rotate±, zoom±, pitch±, recenter | All work; the buttons work without any gesture (VoiceOver path) |
| T4 | Watch `fps` and `worst frame` in the header while rotating and while the replay runs | Targets §A of the report: median ≥ 30 fps, no sustained < 15 fps |
| T5 | **Switch to 2D** and back | 2D shows flat hillshade + route + dot; 3D restores; `terrain` returns |
| T6 | **Force engine failure** | `mode line-only (engine-failure)`, native line canvas with the dot still moving; replay unaffected |
| T7 | **Re-enable 3D (manual)** | Back to 3D only by this button |
| T8 | **Force thermal serious** | `mode 2d (thermal-pressure)` |
| T9 | **Turn Airplane mode OFF first** (a development build cannot relaunch without Metro), while in 3D swipe the app away (kill), relaunch, reopen the spike. Also check the opposite: close the spike normally and reopen — it must start in 3D | Log shows `previous session ended while 3D was active -> starting in 2D`; mode `2d (unclean-exit)` until you press Re-enable |
| T10 | With 3D showing, background the app 10 s and return | 3D still works or recovers; note what happens (the page should not keep rendering in the background) |
| T11 | Rotate fast over `storzic` | Note visible terracing/banding and any holes at the pack edge; screenshot |
| T12 | Delete nothing; check Settings → General → iPhone Storage → Walkie | Note the app size growth (expected ≈ pack sizes) |

## 5. 30-minute soak (3D, replay x10 on loop, brightness 50 %, Low Power Mode OFF, Airplane mode ON)

Record at 0, 10, 20, 30 min: `fps`, `worst frame`, battery % (Settings → Battery or Control Center), how warm the phone feels (cool / warm / hot), any fallback in the log.
For the baseline repeat 30 min on the existing F7 hike screen (2D MapKit) with the same brightness: **battery delta of 3D minus 2D is the number that matters.**
Memory and thermal state need Xcode (the page cannot read them): connect the iPhone, Xcode → Debug → Attach to Process → Walkie, Debug navigator → **Memory** gauge (record peak of
the app and, in Instruments → *Activity Monitor* / *Allocations*, the **WebContent** process) and **Energy** gauge (thermal state). Without Xcode, record only fps, battery and warmth.

## 6. Send me

Screenshots of the header at T1 and at 30 min, the log text (the on-screen list), the sheet below, device model + iOS version.

```
device: ______ iOS: ____  Walkie dev build: ____   brightness 50%  LPM off
            T1  T2  T3  T4(fps med/worst)  T5  T6  T7  T8  T9  T10  T11  T12
lovrenska   _   _   _   ____/____          _   _   _   _   _   _    _    ____
storzic     _   _   _   ____/____          _   _   _   _   _   _    _    ____
soak 3D:   0min fps__ batt__%  10min fps__ batt__%  20min fps__ batt__%  30min fps__ batt__% warmth____ fallback? ____
soak 2D F7 baseline: batt start __% end __%
Xcode: app peak MB ____  WebContent peak MB ____  thermal max ____ (nominal/fair/serious)
```

## What I could NOT test for you (so these are the open risks): WKWebView loading an inline 1 MB page, WebGL2 in WebContent, the base64 bridge speed, real fps/memory/thermal/battery,
VoiceOver behaviour, background/lock-screen behaviour. Every one of those is a line in the table above.
