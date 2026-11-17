import { useMemo } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { routeRegion } from '../planning';
import { Icon } from '../components/ui';
import { colors, elevation, radii, spacing, typography } from '../theme';

// Isolated expo-maps feasibility experiment (development-only entry).
//
// Goal: verify on a physical device whether SwiftUI MapKit (expo-maps) renders a
// CONTINUOUS polyline draped over realistic 3D terrain — the capability MKMapView
// flyover overlays lack. It uses the exact calculated geometry passed in; nothing
// is synthesized. Known caveats found in the typings before any device test:
// - camera control is coordinates + zoom only (no programmatic pitch/heading);
//   tilt comes from user gestures in REALISTIC elevation mode,
// - requires iOS 17+ and a development build (native module absent in Expo Go).
//
// `import 'expo-maps'` calls requireNativeModule at module scope and throws when
// the native module is missing, so it must be loaded lazily and guarded.
type ExpoMapsModule = typeof import('expo-maps');
function loadAppleMaps(): ExpoMapsModule['AppleMaps'] | null {
  if (Platform.OS !== 'ios') return null;
  try {
    return (require('expo-maps') as ExpoMapsModule).AppleMaps;
  } catch {
    return null;
  }
}

export function TerrainExperimentScreen({coordinates, onClose}: {
  coordinates: {latitude: number; longitude: number}[]; onClose: () => void;
}) {
  const insets = useSafeAreaInsets();
  const AppleMaps = useMemo(loadAppleMaps, []);
  const center = coordinates.length ? routeRegion(coordinates) : {latitude: 46.3783, longitude: 13.8367};
  return <View style={styles.root}>
    {AppleMaps ? <AppleMaps.View style={StyleSheet.absoluteFill}
      properties={{mapType: AppleMaps.MapType.IMAGERY, elevation: AppleMaps.MapStyleElevation.REALISTIC,
        isTrafficEnabled: false, selectionEnabled: false}}
      uiSettings={{compassEnabled: true, scaleBarEnabled: true, togglePitchEnabled: true}}
      cameraPosition={{coordinates: {latitude: center.latitude, longitude: center.longitude}, zoom: 13}}
      polylines={coordinates.length > 1 ? [
        {id: 'casing', coordinates, color: 'rgba(255,255,255,0.95)', width: 9},
        {id: 'route', coordinates, color: colors.route, width: 5},
      ] : []}
      markers={coordinates.length > 1 ? [
        {coordinates: coordinates[0], title: 'Izhodišče', tintColor: colors.route},
        {coordinates: coordinates[coordinates.length - 1], title: 'Cilj', tintColor: colors.forest},
      ] : []} />
      : <View style={[styles.fallback, {paddingTop: insets.top + spacing.xxl}]}>
        <Icon name="cube-scan" size={40} color={colors.leaf} />
        <Text style={typography.section}>expo-maps ni na voljo</Text>
        <Text style={styles.fallbackText}>
          Ta poskus potrebuje razvojno gradnjo (development build) z vključenim modulom expo-maps
          in iOS 17+. V Expo Go nativni modul ni prisoten, zato primerjava tu ni mogoča.
        </Text>
      </View>}
    <Pressable accessibilityRole="button" accessibilityLabel="Zapri poskus"
      onPress={onClose} style={({pressed}) => [styles.close, elevation.floating,
        {top: insets.top + spacing.sm}, pressed && {opacity: 0.75}]}>
      <Icon name="close" size={22} color={colors.forest} />
    </Pressable>
    <View style={[styles.banner, {bottom: insets.bottom + spacing.lg}]} pointerEvents="none">
      <Text style={styles.bannerText}>Poskus: expo-maps · realistični 3D teren · ista izračunana geometrija</Text>
    </View>
  </View>;
}

const styles = StyleSheet.create({
  root: {flex: 1, backgroundColor: colors.forestDeep},
  fallback: {flex: 1, alignItems: 'center', gap: spacing.md, paddingHorizontal: spacing.xl},
  fallbackText: {...typography.body, textAlign: 'center', color: colors.onForestMuted},
  close: {position: 'absolute', right: spacing.lg, width: 44, height: 44, borderRadius: 22,
    alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surface},
  banner: {position: 'absolute', left: spacing.lg, right: spacing.lg, alignItems: 'center'},
  bannerText: {fontSize: 11, lineHeight: 15, fontWeight: '700', color: colors.onForest,
    backgroundColor: 'rgba(25,61,41,0.8)', paddingHorizontal: spacing.md, paddingVertical: 6,
    borderRadius: radii.pill, overflow: 'hidden', textAlign: 'center'},
});
