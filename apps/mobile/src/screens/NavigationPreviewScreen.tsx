import { useEffect, useMemo, useRef, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import MapView, { Polyline, Marker, type Camera } from 'react-native-maps';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ROUTE_FIGURE_LABELS, formatHikingDistance, formatHikingDuration, formatSlovenianNumber, routeFigures, type PacePreset } from '@walkie/shared';
import { mapCoordinates, routeRegion } from '../planning';
import { EndPin, StartPin, ViaPin } from '../components/MapPins';
import { Icon, type IconName } from '../components/ui';
import { colors, elevation, radii, spacing, typography } from '../theme';
import type { GeoPoint, HikePlanResponse, HomeRoute, VerifiedTrail } from '@walkie/shared';
import { publishedDurationText, trailMapCoordinates } from '../components/VerifiedTrail';
import { TerrainExperimentScreen } from './TerrainExperimentScreen';
import { OfflinePacksDevScreen } from '../offline/dev/OfflinePacksDevScreen';
import { OfflineSpikeScreen } from '../offline-spike/OfflineSpikeScreen';

// Preview camera target when no route is calculated: the Julian Alps around Triglav.
// This is a map viewpoint only, never presented as route or location data.
const previewCenter = {latitude: 46.3783, longitude: 13.8367};

// Apple MapKit's flyover modes render the real 3D terrain mesh with satellite
// imagery and honour camera pitch. Android has no flyover; hybrid is the closest.
const terrainMapType = Platform.OS === 'ios' ? 'hybridFlyover' : 'hybrid';

function metersPerDegree(latitude: number) {
  return {lat: 111_320, lon: 111_320 * Math.cos((latitude * Math.PI) / 180)};
}

// MapKit does not reliably draw ground overlays in flyover modes: the 3D terrain
// mesh occludes or skips polylines rendered on the base map plane. Annotations do
// render above terrain, so in 3D the route is additionally shown as a sampled
// chain of dot markers taken from the exact computed geometry (never synthesized).
const maxRouteDots = 70;
function sampleRouteDots<T>(points: T[]): T[] {
  if (points.length <= 2) return [];
  const step = Math.max(1, Math.ceil(points.length / maxRouteDots));
  const dots: T[] = [];
  for (let index = step; index < points.length - 1; index += step) dots.push(points[index]);
  return dots;
}

export type CataloguePreviewLine = {coordinates: {latitude: number; longitude: number}[]; metrics: [IconName, string, string][]; caption: string; sheetTitle: string; note: string};

// Geometry source is resolved by the caller (session plan, associated plan or
// cached route preview); this screen never picks a different route on its own.
export function NavigationPreviewScreen({plan, trail = null, line = null, publishedRoute = null, routeName, subtitle, viaPoints = [], pace = null, active, onBack}: {
  pace?: PacePreset | null;
  // F6: a verified trail is shown as-is (never mixed with a calculation); published figures stay labelled.
  trail?: VerifiedTrail | null; publishedRoute?: HomeRoute | null;
  // F6C: a catalogue route's own line with its own measured figures and honest caption (never labelled "verified").
  line?: CataloguePreviewLine | null;
  plan: HikePlanResponse | null; routeName: string | null; subtitle?: string;
  // F3: the user's ordered intermediate points for this exact plan (never inferred from geometry).
  viaPoints?: GeoPoint[];
  active: boolean; onBack: () => void;
}) {
  const insets = useSafeAreaInsets();
  const map = useRef<MapView>(null);
  const [mode, setMode] = useState<'3d' | '2d'>('3d');
  const [ready, setReady] = useState(false);
  const [experiment, setExperiment] = useState(false);
  const [packsDev, setPacksDev] = useState(false); // F8-2 development harness for the offline pack service (development only)
  const [offlineSpike, setOfflineSpike] = useState(false); // F8-0 throwaway spike (development only)

  const coordinates = useMemo(() => (line ? line.coordinates : trail ? trailMapCoordinates(trail) : plan ? mapCoordinates(plan.route.geometry) : []), [plan, trail, line]);
  const routeDots = useMemo(() => sampleRouteDots(coordinates), [coordinates]);
  const camera = useMemo<Camera>(() => {
    if (coordinates.length === 0) {
      return {center: previewCenter, pitch: mode === '3d' ? 62 : 0, heading: 20, altitude: 7000, zoom: 13};
    }
    const region = routeRegion(coordinates);
    const scale = metersPerDegree(region.latitude);
    const span = Math.max(region.latitudeDelta * scale.lat, region.longitudeDelta * scale.lon);
    const start = coordinates[0], end = coordinates[coordinates.length - 1];
    // Face the camera along the route's overall direction for a natural angle.
    const heading = (Math.atan2((end.longitude - start.longitude) * scale.lon,
      (end.latitude - start.latitude) * scale.lat) * 180) / Math.PI;
    // MapKit clamps pitch towards top-down as camera altitude grows; the immersive
    // 3D frame therefore caps altitude (long routes crop) while 2D fits everything.
    const altitude = mode === '3d' ? Math.min(Math.max(span * 0.9, 1700), 6500) : Math.max(span * 1.4, 2200);
    return {center: {latitude: region.latitude, longitude: region.longitude},
      pitch: mode === '3d' ? 65 : 0, heading: mode === '3d' ? heading : 0, altitude, zoom: 13};
  }, [coordinates, mode]);

  const flyTo = (target: Camera) => map.current?.animateCamera(target, {duration: 900});
  useEffect(() => { if (active && ready) flyTo(camera); }, [camera, active, ready]);

  const title = routeName ?? (trail ? 'Preverjena trasa' : plan ? 'Izračunana pot' : 'Predogled navigacije');
  const metrics: [IconName, string, string][] | null = line ? line.metrics : trail ? [
    ['arrow-left-right', 'Razdalja', formatHikingDistance(trail.stats.distanceMeters)],
    ['terrain', 'Vzpon', trail.stats.ascentMeters === null ? 'Ni preverjen' : `↑ ${formatSlovenianNumber(trail.stats.ascentMeters)} m`],
    ...(publishedRoute ? [['clock-outline', 'Čas po viru', publishedDurationText(publishedRoute)] as [IconName, string, string]] : []),
  ] : plan ? [
    ['arrow-left-right', 'Razdalja', formatHikingDistance(plan.route.distanceMeters)],
    ['clock-outline', ROUTE_FIGURE_LABELS.walkingTime, `~ ${formatHikingDuration(routeFigures(plan.route, pace).walkingSeconds!)}`],
    ['terrain', 'Vzpon', plan.route.elevationGainMeters == null ? 'Ni podatka'
      : `↑ ${formatSlovenianNumber(plan.route.elevationGainMeters)} m`],
  ] : null;

  if (packsDev) return <OfflinePacksDevScreen onClose={() => setPacksDev(false)} />;
  if (offlineSpike) return <OfflineSpikeScreen onClose={() => setOfflineSpike(false)} />;
  if (experiment) return <TerrainExperimentScreen coordinates={coordinates} onClose={() => setExperiment(false)} />;
  return <View style={styles.root}>
    <MapView ref={map} style={StyleSheet.absoluteFill} accessibilityLabel="3D zemljevid poti"
      mapType={mode === '3d' ? terrainMapType : 'standard'}
      initialCamera={camera} onMapReady={() => setReady(true)}
      // Keeps the framed route clear of the floating header and the bottom sheet.
      mapPadding={{top: 110, bottom: 170, left: 8, right: 8}}
      pitchEnabled rotateEnabled zoomEnabled scrollEnabled showsCompass={false}
      showsPointsOfInterests={false} showsBuildings>
      {coordinates.length > 0 && <>
        {/* Casing keeps the line readable over bright satellite terrain. */}
        <Polyline coordinates={coordinates} strokeColor="rgba(255,255,255,0.95)" strokeWidth={9} lineCap="round" lineJoin="round" />
        <Polyline coordinates={coordinates} strokeColor={colors.route} strokeWidth={5} lineCap="round" lineJoin="round" />
        {mode === '3d' && routeDots.map((dot, index) => <Marker key={`dot-${index}`} coordinate={dot}
          anchor={{x: 0.5, y: 0.5}} tracksViewChanges={false} accessible={false}>
          <View style={styles.routeDot} />
        </Marker>)}
        {viaPoints.map((point, index) => <Marker key={`via-${index}`} testID="via-marker" coordinate={point}
          title={`Vmesna točka ${index + 1}`} anchor={{x: 0.5, y: 0.5}}><ViaPin number={index + 1} /></Marker>)}
        <Marker coordinate={coordinates[0]} title="Izhodišče" anchor={{x: 0.5, y: 0.5}}><StartPin /></Marker>
        <Marker coordinate={coordinates[coordinates.length - 1]} title="Cilj" anchor={{x: 0.5, y: 0.5}}><EndPin /></Marker>
      </>}
    </MapView>

    <View style={[styles.header, elevation.floating, {marginTop: insets.top + spacing.sm}]}>
      <Pressable accessibilityRole="button" accessibilityLabel="Nazaj" onPress={onBack}
        style={({pressed}) => [styles.back, pressed && styles.pressed]}>
        <Icon name="arrow-left" size={22} color={colors.forest} />
      </Pressable>
      <View style={styles.headerText}>
        <Text numberOfLines={1} style={styles.headerTitle}>{title}</Text>
        <Text numberOfLines={1} style={styles.headerSubtitle}>
          {subtitle ?? (line ? line.caption : trail ? 'Preverjena trasa markirane poti' : plan ? 'Predogled izračunane povezave' : 'Predogled 3D terena')}
        </Text>
      </View>
      <View style={styles.statusPill}>
        <View style={styles.statusDot} />
        <Text style={styles.statusText}>3D predogled</Text>
      </View>
    </View>

    <View style={[styles.controls, {top: insets.top + 118}]}>
      <MapControl label={mode === '3d' ? 'Preklopi na 2D pogled' : 'Preklopi na 3D pogled'}
        active={mode === '3d'} onPress={() => setMode(current => (current === '3d' ? '2d' : '3d'))}
        caption={mode === '3d' ? '3D' : '2D'} />
      <MapControl icon="crosshairs-gps" label={coordinates.length ? 'Poravnaj pogled na pot' : 'Poravnaj pogled'}
        onPress={() => flyTo(camera)} />
      {__DEV__ && <MapControl icon="flask-outline" label="Odpri poskus expo-maps (razvojno)"
        onPress={() => setExperiment(true)} />}
      {__DEV__ && <MapControl icon="database-outline" label="Open F8-2 offline packs harness (development)"
        onPress={() => setPacksDev(true)} />}
      {__DEV__ && <MapControl icon="cube-scan" label="Open F8-0 offline 3D spike (development)"
        onPress={() => setOfflineSpike(true)} />}
    </View>

    <View style={[styles.bottom, {paddingBottom: insets.bottom + spacing.lg}]} pointerEvents="box-none">
      <View style={[styles.sheet, elevation.floating]}>
        <View style={styles.grabber} />
        {metrics ? <>
          <Text accessibilityRole="header" style={styles.sheetTitle}>{line ? line.sheetTitle : trail ? 'Preverjena trasa' : 'Izračunana povezava'}</Text>
          <View style={styles.metricRow}>
            {metrics.map(([icon, label, value]) => <View key={label} style={styles.metric}>
              <Icon name={icon} size={20} color={colors.leaf} />
              <Text style={styles.metricLabel}>{label}</Text>
              <Text style={styles.metricValue}>{value}</Text>
            </View>)}
          </View>
          <Text style={styles.sheetNote}>{line ? line.note : trail ? `Markirana pot po OpenStreetMap, preverjena glede na objavljeni opis. ${trail.stats.ascentMeters === null
            ? 'Višina trase še ni preverjena. ' : ''}Čas je naveden po viru; Walkie ga za to traso ne računa.` : viaPoints.length
            ? 'Izračun openrouteservice skozi izbrane točke — čas in vzpon sta oceni usmerjevalnika, ne preverjena planinska pot.'
            : 'Izračun openrouteservice med izbranima točkama — čas in razdalja se lahko razlikujeta od objavljenega opisa poti.'}</Text>
        </> : <>
          <Text accessibilityRole="header" style={styles.sheetTitle}>Ni izbrane poti</Text>
          <Text style={styles.sheetNote}>V načrtovalcu izračunaj pot, da se tukaj prikaže njena 3D trasa s podatki. Zemljevid prikazuje Julijske Alpe.</Text>
        </>}
      </View>
    </View>
  </View>;
}

// Renders either an icon or a short text caption, never both, so the 2D/3D
// toggle shows a single clear label instead of a doubled "3D 3D".
function MapControl({icon, label, caption, active = false, onPress}: {
  icon?: IconName; label: string; caption?: string; active?: boolean; onPress: () => void;
}) {
  return <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{selected: active}}
    onPress={onPress} style={({pressed}) => [styles.control, elevation.floating,
      active && styles.controlActive, pressed && styles.pressed]}>
    {icon ? <Icon name={icon} size={22} color={active ? colors.onForest : colors.forest} />
      : <Text style={[styles.controlCaption, active && styles.controlCaptionActive]}>{caption}</Text>}
  </Pressable>;
}

const styles = StyleSheet.create({
  root: {flex: 1, backgroundColor: colors.forestDeep},
  header: {flexDirection: 'row', alignItems: 'center', gap: spacing.md, marginHorizontal: spacing.lg,
    paddingHorizontal: spacing.md, paddingVertical: spacing.sm + 2, borderRadius: radii.card,
    backgroundColor: 'rgba(25,61,41,0.94)', borderWidth: 1, borderColor: colors.glassLine},
  back: {width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center',
    backgroundColor: colors.surface},
  headerText: {flex: 1, gap: 1},
  headerTitle: {fontSize: 18, lineHeight: 23, fontWeight: '800', letterSpacing: -0.3, color: colors.onForest},
  headerSubtitle: {fontSize: 12, lineHeight: 16, fontWeight: '600', color: colors.onForestMuted},
  statusPill: {flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: spacing.sm + 2,
    paddingVertical: 5, borderRadius: radii.pill, backgroundColor: colors.glass,
    borderWidth: 1, borderColor: colors.glassLine},
  statusDot: {width: 7, height: 7, borderRadius: 4, backgroundColor: '#8fd6a2'},
  statusText: {fontSize: 11, lineHeight: 14, fontWeight: '700', color: colors.onForest},
  controls: {position: 'absolute', right: spacing.lg, gap: spacing.sm, alignItems: 'flex-end'},
  control: {minWidth: 48, height: 48, borderRadius: 24, paddingHorizontal: 13, flexDirection: 'row',
    alignItems: 'center', justifyContent: 'center', gap: 5, backgroundColor: 'rgba(255,255,255,0.95)'},
  controlActive: {backgroundColor: colors.primary},
  controlCaption: {fontSize: 15, fontWeight: '800', letterSpacing: 0.3, color: colors.forest},
  controlCaptionActive: {color: colors.onForest},
  routeDot: {width: 7, height: 7, borderRadius: 4, backgroundColor: colors.route,
    borderWidth: 1.5, borderColor: 'rgba(255,255,255,0.9)'},
  bottom: {position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: spacing.lg},
  sheet: {backgroundColor: 'rgba(255,255,255,0.96)', borderRadius: radii.hero, padding: spacing.md,
    gap: spacing.sm, alignItems: 'stretch'},
  grabber: {alignSelf: 'center', width: 44, height: 5, borderRadius: 3, backgroundColor: colors.divider,
    marginBottom: 2},
  sheetTitle: {...typography.heading, fontSize: 17, lineHeight: 22},
  metricRow: {flexDirection: 'row', gap: spacing.sm},
  metric: {flex: 1, gap: 3, padding: spacing.sm + 2, borderRadius: radii.control, backgroundColor: colors.soft},
  metricLabel: {...typography.overline, fontSize: 10, letterSpacing: 0.7},
  metricValue: {...typography.metric, fontSize: 16, lineHeight: 21},
  sheetNote: {...typography.caption, fontSize: 11, lineHeight: 15},
  pressed: {opacity: 0.75},
});
