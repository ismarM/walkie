import { useMemo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import MapView, { Marker, Polyline } from 'react-native-maps';
import { catalogueWalkingSeconds, formatHikingDistance, formatHikingDuration, formatSlovenianNumber, type RouteDetail } from '@walkie/shared';
import { catalogueCoordinates } from '../catalogue/preview-line';
import { ELEVATION_MISSING, measuredFigures, UNREVIEWED_LABEL } from '../catalogue/catalogue-format';
import { routeRegion } from '../planning';
import { EndPin, StartPin } from './MapPins';
import { Icon } from './ui';
import { colors, elevation, radii, spacing, typography } from '../theme';

// F6C C3: the catalogue route's own map, figures and profile. Same visual language as the verified-trail cards, but every
// caption says "iz kataloga · nepregledano": the line is OSM's, assembled by a program, not checked by a person.

export function CatalogueFigures({detail}: {detail: RouteDetail}) {
  const figures = measuredFigures(detail), seconds = catalogueWalkingSeconds(detail);
  return <View testID="catalogue-figures" style={styles.card}>
    <Text style={styles.kicker}>Na trasi · izmerjeno</Text>
    <View style={styles.figures}>
      {figures.map(figure => <View key={figure.key} accessible accessibilityLabel={`${figure.label} na trasi: ${figure.value}`} style={styles.figure}>
        <Text style={styles.figureValue}>{figure.value}</Text><Text style={styles.figureLabel}>{figure.label}</Text></View>)}
      {seconds !== null && <View accessible accessibilityLabel={`Čas hoje: približno ${formatHikingDuration(seconds)}`} style={styles.figure}>
        <Text style={styles.figureValue}>≈ {formatHikingDuration(seconds)}</Text><Text style={styles.figureLabel}>Čas hoje</Text></View>}
    </View>
    {detail.ascentMeters === null && <Text testID="catalogue-elevation-missing" style={styles.fine}>{ELEVATION_MISSING}</Text>}
    {seconds !== null && <Text style={styles.fine}>Čas je ocena {detail.loop ? 'za cel krog' : 'v eno smer'} brez odmorov.</Text>}
  </View>;
}

const BARS = 48;
export function CatalogueProfile({detail}: {detail: RouteDetail}) {
  const bars = useMemo(() => {
    const profile = detail.profile;
    if (!profile) return null;
    const total = profile.at(-1)![0];
    return Array.from({length: BARS}, (_, i) => {
      const target = total * (i + 0.5) / BARS;
      return profile.reduce((best, point) => Math.abs(point[0] - target) < Math.abs(best[0] - target) ? point : best)[1];
    });
  }, [detail]);
  if (!bars || detail.minElevationMeters === null || detail.maxElevationMeters === null) return null;
  const min = detail.minElevationMeters, max = detail.maxElevationMeters, span = Math.max(1, max - min);
  return <View testID="catalogue-profile" accessible style={styles.profileCard}
    accessibilityLabel={`Višinski profil: od ${formatSlovenianNumber(min)} m do ${formatSlovenianNumber(max)} m na ${formatHikingDistance(detail.distanceMeters)}`}>
    <View style={styles.profileHeader}><Text style={styles.kicker}>Višinski profil</Text>
      <Text style={styles.range}>{formatSlovenianNumber(min)}–{formatSlovenianNumber(max)} m</Text></View>
    <View style={styles.chart}>{bars.map((value, i) => <View key={i} style={[styles.bar, {height: `${12 + 88 * (value - min) / span}%`}]} />)}</View>
    <View style={styles.axis}><Text style={styles.axisText}>0 km</Text><Text style={styles.axisText}>{formatHikingDistance(detail.distanceMeters)}</Text></View>
    <Text style={styles.fine}>Višine: GURS DMV 5 m · zglajeno, brez šuma pod 10 m.</Text>
  </View>;
}

export function CatalogueMapCard({detail, active = true, onOpen3D}: {detail: RouteDetail; active?: boolean; onOpen3D: () => void}) {
  const coordinates = useMemo(() => catalogueCoordinates(detail), [detail]);
  return <View style={[styles.mapCard, elevation.card]} testID="catalogue-map">
    <View style={styles.mapClip} pointerEvents="none">
      {active && <MapView style={styles.map} initialRegion={routeRegion(coordinates)} accessibilityLabel="Zemljevid poti iz kataloga"
        scrollEnabled={false} zoomEnabled={false} rotateEnabled={false} pitchEnabled={false} showsPointsOfInterests={false}>
        <Polyline coordinates={coordinates} strokeColor="rgba(255,255,255,0.95)" strokeWidth={8} lineCap="round" lineJoin="round" />
        <Polyline testID="catalogue-line" coordinates={coordinates} strokeColor={colors.route} strokeWidth={4.5} lineCap="round" lineJoin="round" />
        <Marker coordinate={coordinates[0]!} anchor={{x: 0.5, y: 0.5}} tracksViewChanges={false}><StartPin /></Marker>
        <Marker coordinate={coordinates[coordinates.length - 1]!} anchor={{x: 0.5, y: 0.5}} tracksViewChanges={false}><EndPin /></Marker>
      </MapView>}
    </View>
    <Pressable accessibilityRole="button" accessibilityLabel="Odpri pot iz kataloga v 3D pogledu" onPress={onOpen3D}
      style={({pressed}) => [styles.expand, elevation.floating, pressed && {opacity: 0.8}]}>
      <Icon name="rotate-3d-variant" size={19} color={colors.primary} />
    </Pressable>
    <View style={styles.footer}><View style={styles.chip}><Icon name="map-marker-path" size={12} color={colors.primary} />
      <Text style={styles.chipText}>{UNREVIEWED_LABEL}</Text></View></View>
    <Text style={styles.mapNote}>Označena pot po OpenStreetMap · enaka v 3D pogledu.</Text>
  </View>;
}

const styles = StyleSheet.create({
  card: {gap: spacing.md, padding: spacing.lg, borderRadius: radii.card, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.divider},
  kicker: {...typography.overline, color: colors.leaf},
  figures: {flexDirection: 'row', flexWrap: 'wrap', columnGap: spacing.xl, rowGap: spacing.sm},
  figure: {gap: 1, minWidth: 72},
  figureValue: {...typography.metric, fontSize: 21, lineHeight: 27},
  figureLabel: {fontSize: 10, lineHeight: 13, fontWeight: '600', letterSpacing: 0.3, color: colors.muted, textTransform: 'uppercase'},
  fine: {...typography.caption, fontSize: 12, lineHeight: 17},
  profileCard: {gap: spacing.sm, padding: spacing.lg, borderRadius: radii.card, backgroundColor: colors.soft},
  profileHeader: {flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: spacing.sm},
  range: {...typography.caption, fontWeight: '700', color: colors.forest},
  chart: {height: 96, flexDirection: 'row', alignItems: 'flex-end', gap: 2},
  bar: {flex: 1, borderTopLeftRadius: 3, borderTopRightRadius: 3, backgroundColor: colors.leaf, opacity: 0.85},
  axis: {flexDirection: 'row', justifyContent: 'space-between'},
  axisText: {fontSize: 11, lineHeight: 15, color: colors.muted, fontVariant: ['tabular-nums']},
  mapCard: {borderRadius: 20, backgroundColor: colors.soft, gap: 12, overflow: 'hidden'},
  mapClip: {borderRadius: radii.card - 6, overflow: 'hidden'},
  map: {height: 280},
  expand: {position: 'absolute', top: spacing.md, right: spacing.md, width: 48, height: 48, borderRadius: 24, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center'},
  footer: {flexDirection: 'row', paddingHorizontal: spacing.sm},
  chip: {flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: spacing.sm, paddingVertical: 3, borderRadius: radii.pill, backgroundColor: colors.mint},
  chipText: {fontSize: 10, lineHeight: 13, fontWeight: '800', letterSpacing: 0.3, color: colors.forest},
  mapNote: {...typography.caption, fontSize: 11, lineHeight: 15, paddingHorizontal: spacing.sm, paddingBottom: 14},
});
