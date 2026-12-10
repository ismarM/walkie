/**
 * F7-4 development gate. Background hike tracking is unverified on a physical iPhone (F7-0 has not been run), so it exists only when
 * ALL of these hold:
 *  - a development build (`__DEV__`), and
 *  - `EXPO_PUBLIC_F7_BACKGROUND=1` in the Metro/JS environment, and
 *  - the native build contains the background location mode (checked at runtime in `device-background.ts`; it is added only by
 *    building with `WALKIE_F7_BACKGROUND=1`, see `app.config.js` and the `development-background` EAS profile).
 * A normal build, a preview build and every production build therefore never offer, request or start it.
 */
export function isBackgroundGateOpen(env: {dev: boolean; flag: string | undefined} = {dev: typeof __DEV__ !== 'undefined' && __DEV__, flag: process.env.EXPO_PUBLIC_F7_BACKGROUND}): boolean {
  return env.dev && env.flag === '1';
}
