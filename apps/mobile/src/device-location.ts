import * as Location from 'expo-location';
import { inPlaceBounds, type GeoPoint } from '@walkie/shared';

/** Why "Uporabi mojo lokacijo" produced no point. */
export type LocationFailure = 'denied' | 'blocked' | 'services_off' | 'timeout' | 'outside' | 'unavailable';
export type LocationResult = {ok: true; point: GeoPoint} | {ok: false; reason: LocationFailure};

/** One foreground position fix, requested only on an explicit tap. Nothing is watched or kept: there is no subscription,
 * no background mode, and the coordinates stay on the device until the user saves a plan. */
export async function currentPoint(timeoutMs = 10000): Promise<LocationResult> {
  try {
    if (!await Location.hasServicesEnabledAsync()) return {ok: false, reason: 'services_off'};
    let permission = await Location.getForegroundPermissionsAsync();
    if (!permission.granted) {
      // Never ask again after "don't ask again": the system dialog would not appear.
      if (permission.status === 'denied' && !permission.canAskAgain) return {ok: false, reason: 'blocked'};
      permission = await Location.requestForegroundPermissionsAsync();
      if (!permission.granted) return {ok: false, reason: permission.canAskAgain ? 'denied' : 'blocked'};
    }
    const fix = await Promise.race([
      Location.getCurrentPositionAsync({accuracy: Location.Accuracy.Balanced}),
      new Promise<null>(resolve => setTimeout(() => resolve(null), timeoutMs)),
    ]);
    if (!fix) return {ok: false, reason: 'timeout'};
    const point = {latitude: fix.coords.latitude, longitude: fix.coords.longitude};
    return inPlaceBounds(point) ? {ok: true, point} : {ok: false, reason: 'outside'};
  } catch { return {ok: false, reason: 'unavailable'}; }
}
export const openSettings = () => import('react-native').then(({Linking}) => Linking.openSettings());
