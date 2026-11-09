# Route planning development guide

Specification 002 replaces the development mock endpoint with real routing.
M1 device acceptance remains pending; user authorized proceeding with M2.

## Run

Run npm ci in the repository root. Configure ORS_API_KEY privately in the API
process environment, then run npm run dev:api. The server does not auto-load .env.
Never put this key in an EXPO_PUBLIC variable or commit it.

Set EXPO_PUBLIC_API_URL in apps/mobile/.env to your computer's LAN URL, including
port 3000, then run npm run dev:mobile. Phone and computer must share a network.
Android emulator can use http://10.0.2.2:3000. Restart Expo after configuration changes.

Without an ORS key, health still returns 200 but valid planning requests return
503. Test the UI by selecting Start, tapping the map, selecting Destination,
tapping again, entering a valid date, and pressing Plan hike. Input edits clear
the old route and ignore any obsolete pending response. Fit route shows the full
polyline. No location permission is requested.

## Confirmed phone setup with tunnels

The user confirmed this setup works. Keep three terminals running: the API,
Cloudflare tunnel, and Expo. Expo's tunnel delivers the app; the separate
Cloudflare tunnel lets the phone reach the backend.

### First-time setup — repository root

Requirements: Node.js matching root package.json engines (Node 24.22.2 was used),
Expo Go compatible with SDK 58, an [ORS API key](https://account.heigit.org/),
and [cloudflared](https://developers.cloudflare.com/tunnel/get-started/quick-tunnels/).

```sh
npm ci --include=dev
cp apps/mobile/.env.example apps/mobile/.env
```

Copy the template only if the mobile .env does not already exist. Stop development
processes before reinstalling dependencies. Run installation from the repository
root, where the package.json includes the apps and packages workspaces.

### Terminal 1 — backend, from repository root

Configure ORS_API_KEY privately in this terminal's environment using your local
secret manager or shell configuration, then start the API:

```sh
env -u NODE_OPTIONS npm run dev:api
```

Wait for `Walkie API listening on port 3000`. Keep it running. The server does
not load apps/api/.env automatically; apps/api/.env.example is only a reference.
Never put this private key in apps/mobile/.env or commit it.

In another terminal, verify:

```sh
curl --fail http://127.0.0.1:3000/api/health
```

Expected: `{"status":"ok"}`. Health does not check the ORS key.

### Terminal 2 — backend tunnel, from any directory

```sh
cloudflared tunnel --url http://localhost:3000
```

Keep it running and copy its generated HTTPS trycloudflare.com URL. Open that
URL followed by `/api/health` in the phone browser; confirm status ok.

Edit **apps/mobile/.env**:

```dotenv
EXPO_PUBLIC_API_URL=https://YOUR-GENERATED-NAME.trycloudflare.com
```

Replace the example with the actual generated URL. Do not append /api or
/api/health. Quick Tunnel URLs can change after restarting; update this file and
restart Expo whenever the URL changes. This publicly exposes the development API
while the tunnel runs.

### Terminal 3 — Expo, from apps/mobile

Starting from the repository root:

```sh
cd apps/mobile
env -u NODE_OPTIONS node ../../node_modules/expo/bin/cli start --go --tunnel ngrok --clear
```

Accept the @expo/ngrok installation if prompted. Wait for the tunnel and new QR
code, then scan it with Expo Go. The relative CLI path above requires apps/mobile
as the working directory. To launch directly from the repository root instead:

```sh
env -u NODE_OPTIONS node node_modules/expo/bin/cli start apps/mobile --go --tunnel ngrok --clear
```

The explicit ngrok tunnel worked when the default connection did not. Removing
NODE_OPTIONS for these processes avoids the observed stale tsx preload error.
Restart Expo after changing the mobile .env.

### Troubleshooting and shutdown

- Missing tsx or node types: stop development processes and run
  `npm ci --include=dev` from the repository root.
- Missing tsx/preflight.cjs: use the commands with `env -u NODE_OPTIONS` above.
- Missing expo/bin/cli: use the correct working directory and matching CLI path.
- Expo Go cannot open Walkie: check Terminal 3's tunnel output and scan its current QR.
- Walkie fails to fetch: keep terminals 1 and 2 running, verify the public health
  URL on the phone, check the base URL in apps/mobile/.env, and restart Expo.
- Health works but routing is unavailable: confirm the ORS key is configured in
  the backend process environment and usable with the provider; restart the API
  after changing its environment.
- No route found: choose different points near mapped hiking paths.

Select endpoints and a valid date, then press Plan hike. Use Fit route to see the
complete polyline. Stop the session with Ctrl+C in all three terminals.

Direct LAN access remains an alternative when the phone can reach port 3000.
Campus Wi-Fi, device isolation, or a firewall can block this even when local curl
succeeds. A hotspot changes your IP; update the mobile URL accordingly.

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
