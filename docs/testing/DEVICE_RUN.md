# Walkie development runbook

Run commands from the intended worktree. Each worktree has its own dependencies,
ignored environment files and Metro session. Use the installed **Walkie EAS
development build**, not Expo Go (native Google Sign-In is required).

## Start and stop

```sh
nvm use
npm install --include=dev
npm run device
```

Keep this terminal running. Scan its **new** QR with the iPhone camera; the same
image is `.expo/walkie-dev-client-qr.png`. Open that Metro session in Walkie,
not a previous entry in the development client's history. Ctrl+C stops the API,
Cloudflare, Metro and its tunnel. An old QR does not keep a session alive.
For a shareable local diagnostic log: `npm run device 2>&1 | tee /tmp/walkie-device.log`.
Do not publish full logs without checking them for sensitive information.

`device` checks Node/dependency freshness and configuration names, starts the API,
verifies public API health, then starts Metro with `--dev-client --tunnel --clear`.
It checks the iOS manifest through the public Metro URL before printing the QR.
It injects the fresh API origin into Metro; no URL editing in `.env` is needed.
Requires `cloudflared` and the installed Expo CLI tunnel support. Stop an old API
occupying port 3000 before starting; do not blindly kill unrelated processes.

## Three separate pieces

| Piece | Purpose | When to restart/rebuild |
|---|---|---|
| EAS development build installed on iPhone | Native app, modules, URL scheme and dev-client launcher | Rebuild for native dependency/plugin/scheme changes; build from `apps/mobile`: `npx eas-cli build --profile development --platform ios`. EAS does not host your API. |
| Metro on your computer, exposed through Expo | Serves the current worktree's JavaScript and bundled `EXPO_PUBLIC_*` configuration | Restart after environment changes; scan fresh QR after tunnel restart. JavaScript fixes usually need no EAS rebuild. |
| Express API on your computer, exposed through Cloudflare | Calls ORS/weather/Overpass and serves catalogue | Must remain running; ORS key is read by this process. Restart after backend environment changes. |

The phone needs **both** public connections: Expo tunnel for Metro, Cloudflare for API.
Firebase is a third, direct mobile connection. A successful Metro bundle or sign-in
says nothing about ORS. `/api/health` proves API reachability only, not routing.

## Private environment files

`device` can copy missing files from the main checkout without overwriting existing
ones. It cannot know whether an existing file has obsolete values. Never commit
`.env`, paste keys into chat/logs, or put private provider keys in `EXPO_PUBLIC_*`.

- `apps/api/.env`: required `ORS_API_KEY`; optional `PORT` (default 3000),
  `OVERPASS_URL` (up to three HTTPS servers, comma-separated; places near the route and the
  roads on the exported map of own routes need one that answers; servers under `mail.ru` are ignored by project decision). `PREPARATION_MODE` and `MISTRAL_API_KEY` are no longer used
  (F5R removed AI); leftover values are ignored and never forwarded to Expo.
- `apps/mobile/.env`: `EXPO_PUBLIC_FIREBASE_API_KEY`,
  `EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN`, `EXPO_PUBLIC_FIREBASE_PROJECT_ID`,
  `EXPO_PUBLIC_FIREBASE_APP_ID`, `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID`,
  `EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID`. `GOOGLE_IOS_URL_SCHEME` is required for the
  native Google plugin when building with EAS. Copy actual values privately from
  the working main checkout / Firebase-OAuth project; see [F1 setup](../auth/F1_SETUP.md).
- Mobile overrides load in this order: `.env`, `.env.development`, `.env.local`,
  `.env.development.local`, then inherited shell variables. Backend shell variables
  override `apps/api/.env`. Check for stale shell overrides without printing values.
- The API URL is an intentional exception to SDK 58 development dotenv HMR:
  `babel.config.js` inlines the launcher-selected origin before Expo transforms
  public variables. Restart the session when this origin changes. Existing stale
  API URL entries in `.env` are not edited and cannot override the session.
- EAS cloud build configuration is separate from local ignored files. Configure its
  public sign-in variables and native scheme as described in F1. Root-level
  `app.json`/`eas.json` are not the mobile project's canonical configuration.

After switching worktrees/branches or pulling lockfile changes, install again.
`npm run device` installs automatically if its dependency check finds stale modules.

## Diagnose in order

1. Check the startup terminal: did the API listen, public health pass, Metro's
   tunnel become ready and a fresh QR print? If a child exits, the launcher stops
   the whole session. Fix the reported stage before testing the app.
2. Run `EXPO_PUBLIC_API_URL=<current-api-origin> npm run mobile:check` from root.
   The current origin is printed at startup and stored in `.expo/walkie-dev.json`.
   This checks from the computer; open `<origin>/api/health` in **iPhone Safari**
   too. Expected HTTP 200: `{"status":"ok"}`.
3. If DNS fails, compare system resolution with a public resolver; a newly issued
   hostname may not yet resolve locally. If the Expo tunnel fails, no valid QR/session
   exists: restart once and inspect the new startup result. Never reuse dead URLs.
4. Reproduce the exact route on the iPhone. Record screen, points/route name, time,
   iOS/build and visible result. In development, the planning client logs API origin,
   HTTP status and `X-Walkie-Request-Id`; match it to `Walkie planning response`
   in the API log. Use React Native DevTools console/network if Metro does not
   forward device console output. No backend response means inspect mobile network
   and bundled origin first. A tunnel HTML/530 response is not an ORS response.
5. `Walkie routing failed` reports safe `reason` and `upstreamStatus`:
   `missing_key` → backend configuration; 401/403 → ORS credentials/access;
   429 → quota; 5xx → provider response; `timeout` → 20 s ORS deadline;
   `network` → API-to-ORS connection; `invalid_response` → response validation.
   Preserve actual evidence; the generic Slovenian message alone cannot distinguish
   these. Do not log Authorization headers or raw provider bodies.
6. An HTTP 200 plan with unavailable weather/POIs is successful routing with
   degraded enrichment. Diagnose F4 discovery separately via `/api/hikes/pois`;
   Overpass failure must preserve the route.

Device acceptance: sign in → select start/end → calculate → confirm line and
statistics → edit/add via → recalculate → confirm new line → save → reopen.
Record actual results; a computer request through the tunnel does not prove this
physical-device flow. Use `npm run verify`, `npm run test:rules`, and
`cd apps/mobile && npx expo install --check` for the separate automated gates.

The launcher uses `--tunnel expo` (the installed SDK 58 CLI provider), replacing
the previously forced legacy ngrok service after a recorded timeout/disconnect.
A startup manifest check is a point-in-time check, not a guarantee of continued
connectivity. If the tunnel later disconnects, restart and scan the new QR.
