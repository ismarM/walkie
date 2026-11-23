# Route planning development guide

## Standard phone workflow: one command, two tunnels

Wi-Fi device isolation prevents direct LAN access in the confirmed development
setup. The default workflow therefore reproduces the working three-terminal
setup automatically: the local API, a Cloudflare API tunnel, and Expo Go with an
ngrok Metro tunnel. The API calls openrouteservice; ORS is not a separate local
process. The two tunnels serve different purposes and are both needed.

Use **Node.js 24.22.2**, pinned in `.nvmrc`, root package engines and CI.
With nvm installed, run `nvm install` and `nvm use`, then:

```sh
npm ci --include=dev
```

Ensure `cloudflared` is installed and on PATH (`cloudflared --version`). Expo's
optional ngrok helper must also be installed if Expo prompts for it. These are the
same tools used by the previously working setup; no new repository dependencies
are added.

Configure `apps/api/.env` privately once, without overwriting an existing file:

```dotenv
NODE_ENV=development
PORT=3000
ORS_API_KEY=replace-with-your-private-key
```

Replace the placeholder in your editor. Never put the key in a mobile file.
The existing locally modified API `.env.example` is preserved and must not be
copied or committed while it contains a real credential. Scripts never load it.
Shell variables override API `.env` values. `dev:api` loads this file explicitly
before imports, also on watch restarts. Restart after changing configuration.
Production startup still uses its process environment.

Stop your previous manually launched API, Cloudflare and Expo terminals, then run:

```sh
npm run dev
```

The launcher:

1. Checks Node and API configuration, and selects free API/Expo ports. If a
   preferred port is occupied, it reports and uses the next available port.
2. Starts the API and waits for local `/api/health`.
3. Starts `cloudflared tunnel --url http://127.0.0.1:<selected API port>`.
4. Captures the new HTTPS URL and waits for public API health.
5. Passes that URL to Expo as EXPO_PUBLIC_API_URL for this session and starts
   `expo start --go --clear --tunnel ngrok`.

Scan the new Expo QR code. No LAN address, Cloudflare URL copying, mobile `.env`
editing or second/third terminal is needed. `npm run dev -- --tunnel` is an
explicit alias for the same flow. Ctrl+C stops all session processes. If a child
process exits, the launcher stops the session; fix the cause and rerun the command
rather than continuing with a stale URL. Tunnel startup can take several seconds.

On POSIX systems, SIGINT/Ctrl+C and SIGTERM wait for the exact process groups
created by that launcher. Cleanup sends SIGTERM, allows 1.5 seconds for graceful
exit, then sends SIGKILL to any surviving owned groups and checks them for another
second. Repeated signals during cleanup are absorbed. Exited group leaders do not
hide remaining backend/ngrok descendants. No process-name, port-owner or saved-PID
search is used to terminate processes, so other development sessions are preserved.
An OS refusal or surviving group is reported as a shutdown failure. SIGKILL of the
launcher itself cannot run cleanup. Previously orphaned sessions are not adopted
or automatically killed by a new launcher. Windows native shutdown acceptance
remains pending.

The generated API URL overrides old mobile `.env` settings for this session only.
No `.env` file is rewritten. Raw Cloudflare logs and generated API URLs are not
printed by the launcher; Expo still prints its own QR/connection URL as usual.
A private local `.expo/walkie-dev.json` stores the active API URL and process ID
for the checker; it is ignored by Git and removed on normal shutdown. It contains
no API key. If interrupted uncleanly, a dead process ID makes the checker ignore it.

In a second terminal, optionally run:

```sh
npm run dev:check
```

The checker uses the active session URL automatically. It validates required
configuration, local API health and the public API health response with bounded
requests and without printing values. It does not validate ORS key permissions or
prove phone connectivity. Select a real route in Expo to verify the complete
mobile-to-API-to-provider flow. Milestone 003 manual cases remain pending.

## Troubleshooting

- Port occupied: the launcher selects a free port automatically and leaves existing
  processes running. PORT sets the preferred API port (default 3000), and
  WALKIE_EXPO_PORT sets the preferred Expo port (default 8081). Each search checks
  at most 100 port numbers, without exceeding 65535. The selected API port is used
  by the backend, Cloudflare and session checker; no environment edits are needed.
  Stop old sessions when convenient to avoid unnecessary resource use.
- Cloudflared missing: install it using the provider's supported instructions and
  ensure it is on PATH. No account is required for a temporary Quick Tunnel.
- Cloudflare URL/public health fails: check internet access and retry the session.
  The launcher will not start Expo with a failed/stale API tunnel.
- Expo ngrok fails: check Expo's reported error and the installed ngrok helper.
  Cloudflare and ngrok availability remain outside the app's control.
- Stale tsx preload error: remove stale NODE_OPTIONS in your terminal. On POSIX
  shells, `env -u NODE_OPTIONS npm run dev` preserves the previous workaround.
- Health works but planning fails: verify your private ORS key/quota and restart
  after changing it. Health is not a live routing check.
- Scan the current QR after restarting. Both tunnels are publicly reachable only
  while running; stop the session when finished.

## Optional direct LAN / simulator workflows

LAN is optional and does not fix Wi-Fi isolation. Use it only on a network where
the phone can reach the computer directly:

```sh
npm run dev -- --lan
npm run dev:check -- --lan
```

On Linux, the launcher prefers the system-route IPv4 address, ignoring unrelated
VMware/Docker interfaces. If selection is unavailable or a VPN chooses the wrong
route, use WALKIE_DEV_HOST with the local IPv4 address reachable by your phone.

For a separately managed stable API address or simulator, configure
EXPO_PUBLIC_API_URL in mobile `.env`, then run `npm run dev -- --configured`.
This starts local API plus Expo in LAN mode without creating Cloudflare.
Android emulator uses `http://10.0.2.2:3000`; iOS simulator uses
`http://127.0.0.1:3000`. The configured-URL mode is not the default phone workflow.

Separate `npm run dev:api` and `npm run dev:mobile` commands remain available.
The combined launcher supplies the selected API URL explicitly and disables Expo
dotenv loading to prevent a stored URL overriding it. Other mobile file settings
are not loaded by this launcher. Separate Expo startup uses standard file priority:
`.env`, `.env.development`, `.env.local`, `.env.development.local`, then shell
variables override files. Never add private credentials to EXPO_PUBLIC variables.

## Maps and attribution

react-native-maps is installed using Expo's dependency resolver to support native
map selection and polylines. It is the only new direct dependency. Native provider
attribution stays visible. Routing attribution links to openrouteservice; map data
credits OpenStreetMap contributors.

Expo Go requires no extra map setup. Android standalone/development binaries
need a restricted Google Maps SDK key and native configuration before testing;
follow https://docs.expo.dev/versions/latest/sdk/map-view/ . iOS uses Apple Maps
by default. This milestone does not configure standalone distribution.

Routing uses `https://api.heigit.org/openrouteservice/v2/directions/foot-hiking/geojson`, a 20-second timeout,
validated provider responses, and no retry/fallback. The client waits 35 seconds, including parallel weather/POI enrichment.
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

### Catalogue RPC development

M3B uses the existing API origin and Cloudflare tunnel for binary gRPC-Web; there
is no extra service port or environment-file change. The real catalogue exposes all
four actions; see [the assignment demonstration guide](../specs/008-grpc-catalogue/spec.md). Normal
planning and AI Preparation configuration and behavior remain unchanged.

The real mobile catalogue is available through Home -> Prikaži vse -> Poti s spleta
without any developer flag. Existing `npm run dev -- --tunnel` and Expo Go workflow
is unchanged. See the [M3C physical-iPhone checklist](../specs/008-grpc-catalogue/M3C.md#physical-iphone-acceptance-checklist)
for all four actions and offline choices; the assignment guide also documents the
Node message probe. The temporary developer panel/flag has been removed.

### Development build launcher

Run `npm run dev -- --dev-client` for an already installed Walkie development
build that registers the `walkie` URL scheme. The default remains Expo Go.
The launcher starts the API, waits for its Cloudflare tunnel, then starts Metro
with `--dev-client --scheme walkie --tunnel ngrok`. Once Metro is ready it prints
a separate QR and `walkie://expo-development-client/?url=…` deep link containing
Metro's actual bundle URL. Scan that QR with the device camera. This command does
not build or install the native client; rebuild it if its native modules or scheme
change. The Expo QR is suppressed in this mode to show only the requested deep link.

`apps/api/.env` must exist; missing files produce an explicit error before any
child starts, even when shell credentials exist. Files are never created or edited
by the launcher. Development-client mode refuses an occupied API port (3000 by
default), so an old backend cannot silently be hidden by port fallback. Stop the
old process yourself and retry; no unowned process is killed. Metro retains the
existing free-port selection. Optional `--lan` or `--configured` networking flags
can be combined with `--dev-client`; omitting them uses both tunnels.
