# Route planning development guide

## Standard local workflow

Use **Node.js 24.22.2**, pinned in `.nvmrc`, root package engines and CI.
With nvm installed, run `nvm install` then `nvm use` from the repository root.
Other version managers may install the exact version in `.nvmrc`.

```sh
npm ci --include=dev
```

Configure `apps/api/.env` privately, without overwriting an existing file:

```dotenv
NODE_ENV=development
PORT=3000
ORS_API_KEY=replace-with-your-private-key
```

Replace the placeholder in your editor. Never put the key in a mobile file.
The existing locally modified API `.env.example` is deliberately preserved and
must not be copied or committed while it contains a real credential. The committed
template is a reference; the dev scripts never load `.env.example`.

### One command for a phone on shared Wi-Fi

```sh
npm run dev -- --lan
```

This starts the API, waits for its health endpoint, and starts Expo Go in LAN mode.
On Linux it selects the IPv4 address used by the system route (ignoring unrelated
VMware/Docker addresses), then supplies the matching public API URL to
Expo for this session. Existing `.env` files are not rewritten. This explicit mode
overrides any stored mobile API URL for this session only. Ctrl+C stops both child
processes. Stop existing API/Expo processes before using the combined launcher.

If route detection is unavailable and multiple addresses exist, or a VPN selects
a route your phone cannot reach, select the
computer address reachable by the phone:

```sh
WALKIE_DEV_HOST=192.168.1.20 npm run dev -- --lan
```

That address must belong to a local interface. Windows PowerShell users can set
`$env:WALKIE_DEV_HOST` first. Phone and computer must share a reachable network;
allow API port 3000 (or configured PORT) and Expo's port through the firewall.
LAN discovery is not a connectivity guarantee. Scan the Expo QR code on Android
or iOS using Expo Go compatible with the installed SDK.

In another terminal:

```sh
npm run dev:check -- --lan
```

Use the same WALKIE_DEV_HOST override if needed. This checks the exact Node
version, non-placeholder ORS key presence, port, local API health and chosen mobile
API URL health with a three-second request deadline. It prints no configuration
values or credentials. Failure exits nonzero. It does not contact ORS or validate
key permissions, and computer connectivity does not establish phone connectivity.
Open the chosen API address followed by `/api/health` in the phone browser too.
Expected response: `{"status":"ok"}`.

### Preserve a configured URL or use a simulator

For a stable backend address, set EXPO_PUBLIC_API_URL in `apps/mobile/.env` (create
only if absent). Android emulator uses `http://10.0.2.2:3000`; iOS simulator uses
`http://127.0.0.1:3000`. Then run:

```sh
npm run dev
npm run dev:check
```

Run the checker in a second terminal once startup finishes. The combined launcher
uses only the configured public API URL from mobile environment files. It disables
Expo dotenv loading and passes that URL explicitly, so an existing tunnel URL
cannot override the chosen session URL. Other mobile file settings are not loaded
by this launcher; use the separate Expo command if additional settings are needed.
Restart the development session after changing configuration.

### Separate processes remain supported

```sh
npm run dev:api
npm run dev:mobile
```

`dev:api` explicitly loads `apps/api/.env` with Node's environment-file support
before importing the API, including on watch restarts. Shell variables take
precedence; the file is optional when configuration is already exported. This is
a development command; production `npm start -w @walkie/api` still relies on the
process environment. The combined launcher/checker apply the same API precedence.
Mobile file priority is `.env`, `.env.development`, `.env.local`, then
`.env.development.local`, with shell variables overriding files.

The separate Expo command retains Expo's standard environment-file behavior.
Neither health nor a configured key guarantees a successful live route. Without
an ORS key the separately started API still serves health but returns routing 503;
the combined launcher/checker fail early on missing configuration.

## Restricted networks: tunnel fallback

LAN may fail on campus Wi-Fi due to device isolation. Expo's tunnel exposes Metro,
not the API: these are two independent connections. Keep the API Cloudflare tunnel
in a second terminal:

```sh
cloudflared tunnel --url http://127.0.0.1:3000
```

Change the port if configured. Copy its generated HTTPS origin into your local
mobile `.env` as EXPO_PUBLIC_API_URL, without `/api`, credentials or query strings.
Then use the combined command:

```sh
npm run dev -- --tunnel
```

This starts API plus Expo with the previously working explicit ngrok tunnel mode.
Install the optional Expo ngrok helper only if Expo requests it. Cloudflared remains
an external prerequisite; no tunnel dependency is added to the repository.

Quick Tunnel URLs change when the tunnel restarts, so update the local URL and
restart Expo in that case. For fewer changes without new infrastructure, prefer
LAN auto-selection. A stable named tunnel is an optional separately managed setup;
this task does not configure accounts, DNS or hosting. Tunnels publicly expose
these development services while running; stop them when finished.

Run `npm run dev:check` and open the API `/api/health` URL on the phone. Successful
local checks cannot prove the phone can reach either tunnel. Stop the external
tunnel separately with Ctrl+C.

## Troubleshooting

- Wrong Node: run `nvm use` or install the exact `.nvmrc` version.
- Missing dependencies: stop processes and run `npm ci --include=dev` at root.
- Multiple LAN addresses: supply WALKIE_DEV_HOST as above.
- Stale tsx preload error: remove the stale NODE_OPTIONS setting in the terminal;
  on POSIX shells use `env -u NODE_OPTIONS npm run dev -- --lan`. Scripts do not
  silently discard Node options you may intentionally need.
- Health works but planning fails: verify the private ORS key and provider quota;
  restart the API after environment changes.
- URL changes: restart Expo and reload the app; no local files are auto-overwritten.
- Port occupied: stop the prior service before starting the combined launcher.

## Maps and attribution

react-native-maps is installed using Expo's dependency resolver to support native
map selection and polylines. It is the only new direct dependency. Native provider
attribution stays visible. Routing attribution links to openrouteservice; map data
credits OpenStreetMap contributors.

Expo Go requires no extra map setup. Android standalone/development binaries
need a restricted Google Maps SDK key and native configuration before testing;
follow https://docs.expo.dev/versions/latest/sdk/map-view/ . iOS uses Apple Maps
by default. This milestone does not configure standalone distribution.

Routing uses the fixed ORS foot-hiking GeoJSON endpoint, a 10-second timeout,
validated provider responses, and no retry/fallback. The client waits 25 seconds, including parallel weather/POI enrichment.
ORS codes 2009 and 2010 with HTTP 404 map to ROUTE_NOT_FOUND; other provider
failures are ROUTING_UNAVAILABLE. Elevation coordinates are reduced to lon/lat.

Sources:
- https://github.com/GIScience/openrouteservice-docs/blob/master/API%20V2/swagger.json
- https://github.com/GIScience/openrouteservice/blob/main/ors-engine/src/main/java/org/heigit/ors/routing/RoutingErrorCodes.java
- https://docs.expo.dev/versions/latest/sdk/map-view/

## Manual acceptance (partially confirmed by user)

The user confirmed the app loads, the tunneled health endpoint works on the
phone, and the app works after setup. Phone OS and individual acceptance checks
were not recorded. Full Android/iOS verification remains pending.

On Android and iOS, verify initial map rendering, marker replacement, invalid date
and identical-point prevention, loading, real route rendering and statistics,
route fit after layout, input changes during requests, network failure and retry.
Check visible map/provider attribution. Record each platform's actual result.
A real route requires a privately configured ORS key and must not use a test fixture.
Automated mocked tests and bundle exports cannot establish device acceptance.

Weather and POIs are implemented under specification 003. Both use public APIs
without additional keys, with independent eight-second deadlines after routing.
Forecasts cover today through six days ahead in Europe/Ljubljana; other dates
still produce routes. POIs use a 500m corridor, limited to 500 route vertices and
100km. Provider failure preserves the route and displays unavailable information.
See specs/003-weather-and-pois for policies and pending manual cases.
GPS, PDF, warnings and LLM remain later work. No route safety claims are made.
