> Historical Specification 001 setup. For the supported Node version, real routing,
> automatic API .env loading and phone workflow, use [the current guide](ROUTE_PLANNING.md).

# Specification 001 development guide

## Scope and decisions

Only the foundation is implemented. The three university assignments remain independent and unchanged. No routing, weather, POI, navigation, export, authentication, database, or deployment integrations are included.

The specification review found no blocking conflicts. Implementation choices left open by the documents:

- npm workspaces include only `apps/*` and `packages/*`; one root lockfile provides reproducible installation.
- Shared source is consumed directly by Metro and tsx. esbuild bundles shared contracts into the deployable backend, leaving Express as a runtime dependency. Type checking is separate from bundling.
- Expo 58 and React/React Native versions follow the official Expo blank TypeScript template, checked using `expo install --check`.
- Zod provides runtime boundary validation and inferred shared types. Express serves the API. TypeScript checks types; tsx runs development code and Node's test runner; Supertest tests HTTP behavior without external services. esbuild produces the standalone backend bundle.
- The mock is enabled only when NODE_ENV is `development` (the local default). Other environments return 503 / ROUTING_UNAVAILABLE. There is no production mock fallback.
- `X-Walkie-Data-Source: development-mock` identifies successful fixture responses without changing the documented JSON body. The mobile screen labels all values synthetic and the client requires that header.
- Mock geometry joins request endpoints in GeoJSON order. Distance and duration are fixed synthetic numbers, not route calculations. Weather and POIs are unavailable; no warnings are generated.
- The proposed contract did not enumerate POI type identifiers or warning severities. Shared types use `mountain_hut`, `drinking_water`, `shelter`, `viewpoint`, and `info`/`warning`; review these vocabulary choices before activating those future features. No warning codes or thresholds are activated.

## Install and run

Use Node 22.13+, 24.3+, or 26 and npm. From the repository root:

```sh
npm ci
npm run dev:api
```

The API binds to `0.0.0.0:3000`. It requires no secrets. `apps/api/.env.example` documents the supported environment variables; shell variables configure the backend (the server does not automatically load .env).

```sh
NODE_ENV=development PORT=3000 npm run dev:api
curl http://localhost:3000/api/health
```

In another terminal:

```sh
cp apps/mobile/.env.example apps/mobile/.env
# Edit EXPO_PUBLIC_API_URL to your computer's LAN address, including port 3000.
npm run dev:mobile
```

Use a compatible Expo Go on Android/iOS or a development build. Scan the QR code with the device on the same network. Android emulator uses `http://10.0.2.2:3000`; iOS simulator can use `http://localhost:3000`. A physical phone's localhost is the phone, not the development computer. Allow the API port through the local firewall. Restart Expo after changing its environment file.

EXPO_PUBLIC values are bundled into the mobile application and must contain no secrets. Plain HTTP is for trusted local development with Expo Go; custom native builds may require platform network security configuration. HTTPS and production hosting are outside this milestone.

## Checks

```sh
npm run typecheck
npm test
npm run build:api
npm start -w @walkie/api
cd apps/mobile
npx expo install --check
npx expo export --platform android --output-dir /tmp/walkie-android-export
```

Automated tests cover shared calendar and coordinate rules, HTTP validation/error responses, development gating, response contracts, and the mobile client's mocked success/error/timeout behavior. No automated test calls an external hiking service.

## Manual device acceptance

1. Start API and Expo using the configuration above.
2. Confirm the initial empty state and visible mock warning.
3. Tap Load development mock plan; observe loading and then 5.2 km / 120 minutes with unavailable weather and POIs.
4. Stop the API and tap again; observe a network error and enabled retry button.
5. Restart the API and retry successfully.

A successful Metro bundle does not verify rendering or physical-device connectivity. Device verification is required before the milestone can be fully accepted. See `specs/001-project-foundation/verification.md` for this execution's actual results.

Specification 002 requires user review and approval. No commits or pushes are made by this task.
