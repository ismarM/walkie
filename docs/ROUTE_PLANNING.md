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
validated provider responses, and no retry/fallback. The client waits 15 seconds.
ORS codes 2009 and 2010 with HTTP 404 map to ROUTE_NOT_FOUND; other provider
failures are ROUTING_UNAVAILABLE. Elevation coordinates are reduced to lon/lat.

Sources:
- https://github.com/GIScience/openrouteservice-docs/blob/master/API%20V2/swagger.json
- https://github.com/GIScience/openrouteservice/blob/main/ors-engine/src/main/java/org/heigit/ors/routing/RoutingErrorCodes.java
- https://docs.expo.dev/versions/latest/sdk/map-view/

## Manual acceptance (pending)

On Android and iOS, verify initial map rendering, marker replacement, invalid date
and identical-point prevention, loading, real route rendering and statistics,
route fit after layout, input changes during requests, network failure and retry.
Check visible map/provider attribution. Record each platform's actual result.
A real route requires a privately configured ORS key and must not use a test fixture.
Automated mocked tests and bundle exports cannot establish device acceptance.

Weather, POIs, GPS, PDF, and LLM remain later work. No claims of route safety are made.
