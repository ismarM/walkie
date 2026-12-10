/**
 * Background hike tracking gate (F7-4, production-ready structure in F7-6). It is offered only when ALL of these hold:
 *  - the JS bundle was built with `EXPO_PUBLIC_F7_BACKGROUND=1` (set only by an EAS profile that is approved for it; `production` is not),
 *  - the native build contains the background location mode (`WALKIE_F7_BACKGROUND=1` and a profile in `BACKGROUND_PROFILES` of
 *    `app.config.js`; checked at runtime in `device-background.ts`), and
 *  - the user switches it on for that hike.
 * Enabling it for the store build therefore needs two reviewed edits (`app.config.js` allowlist and the profile env in `eas.json`), never one
 * leaked variable. Until that approval a normal, preview or production build cannot offer, request or start it.
 */
export function isBackgroundGateOpen(flag: string | undefined = process.env.EXPO_PUBLIC_F7_BACKGROUND): boolean {
  return flag === '1';
}
