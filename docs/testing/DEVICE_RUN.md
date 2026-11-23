# Running Walkie on a physical iPhone (development build)

Walkie requires sign-in (Firebase Auth + native Google Sign-In), so it cannot run
in Expo Go. Use the installed EAS development build ("Walkie" dev client).

## Common failures and their cause

| Symptom | Cause | Fix |
|---|---|---|
| `PluginError: Failed to resolve plugin for module "expo-dev-client"` | `node_modules` older than `package-lock.json` (new worktree / pulled branch) | `npm install --include=dev` in repository root |
| App opens, but sign-in always fails | `apps/mobile/.env` lacks `EXPO_PUBLIC_FIREBASE_*` / `EXPO_PUBLIC_GOOGLE_*` | Copy the private values into `apps/mobile/.env` (names in `docs/auth/F1_SETUP.md`), restart Metro with `--clear` |
| Routes/weather fail on the phone | Tunnel URL stale or API not running | Restart `cloudflared`, pass the new URL, re-run `mobile:check` |
| Google Sign-In crashes / redirect fails after a native change | Dev build lacks the new native code or URL scheme | New `eas build --profile development --platform ios` (requires `GOOGLE_IOS_URL_SCHEME`) |

Each git worktree has separate `node_modules` and `.env` files; a worktree that
worked yesterday does not mean a new one is configured.

## Steps

1. Repository root: `nvm use` and `npm install --include=dev`.
2. Terminal 1: `cd apps/api && npm run dev`
3. Terminal 2: `cloudflared tunnel --url http://localhost:3000` — copy the URL.
4. Repository root: `EXPO_PUBLIC_API_URL=<tunnel-url> npm run mobile:check` — all items must be `OK`.
5. Terminal 3: `cd apps/mobile && EXPO_PUBLIC_API_URL=<tunnel-url> npx expo start --dev-client --tunnel --clear`
   (a `⚠️ Walkie: sign-in will fail` banner here means step 4 was skipped or failed).
6. On the iPhone open the Walkie dev build (not Expo Go) and pick the server / scan the QR code.

A new EAS development build is needed only when native dependencies or native
config (plugins, URL schemes) change; tell the user when that happens.
