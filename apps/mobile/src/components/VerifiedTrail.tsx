import { useMemo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import MapView, { Marker, Polyline } from 'react-native-maps';
import { formatHikingDistance, formatHikingDuration, formatSlovenianNumber, type HomeRoute, type VerifiedTrail } from '@walkie/shared';
import { routeRegion } from '../planning';
import { EndPin, StartPin } from './MapPins';
import { Icon } from './ui';
import { colors, elevation, radii, spacing, typography } from '../theme';

// F6 verified trails (read-only). Measured figures come only from the trail's own geometry
// and verified elevation; published figures stay labelled "po viru". No hiking time is
// calculated for a trail until the time rule is approved (F6 D12).

export const TRAIL_COPY = {
  badge: 'Preverjena trasa',
  meaning: 'Črta markirane poti iz OpenStreetMap se ujema z objavljenim opisom: začetek, cilj, ključne točke in dolžina. ' +
    'To ne pomeni, da je pot varna, odprta ali trenutno prehodna.',
  elevationPending: 'Višina te trase še ni preverjena, zato vzpona in profila ne prikazujemo.',
  timeNote: 'Čas je naveden po viru. Walkie časa za preverjene trase še ne računa.',
  explore: 'Zemljevid in 3D prikazujeta preverjeno traso objavljenega opisa.',
  planner: '»Uredi pot« v načrtovalniku izračuna novo povezavo med točkama (ORS). Ta ni preverjena trasa.',
} as const;

export const trailMapCoordinates = (trail: VerifiedTrail) =>
  trail.geometry.coordinates.map(([longitude, latitude]) => ({latitude, longitude}));
const verifiedDate = (trail: VerifiedTrail) => trail.provenance.verifiedAt.split('-').reverse().map(Number).join('. ');
const ascentText = (meters: number) => `↑ ${formatSlovenianNumber(meters)} m`;
export function publishedDurationText(route: HomeRoute) {
  return route.durationUpperSeconds === undefined ? `≈ ${formatHikingDuration(route.durationSeconds)}`
    : `≈ ${formatSlovenianNumber(route.durationSeconds / 60)}–${formatSlovenianNumber(route.durationUpperSeconds / 60)} min`;
}

export function VerifiedTrailBadge({trail}: {trail: VerifiedTrail}) {
  return <View testID="verified-trail-badge" accessible style={styles.badge}
    accessibilityLabel={`${TRAIL_COPY.badge}: OpenStreetMap, preverjeno ${verifiedDate(trail)}`}>
    <Icon name="shield-check" size={15} color={colors.primary} />
    <Text style={styles.badgeText}>{TRAIL_COPY.badge}</Text>
  </View>;
}

type Figure = {label: string; a11y: string; value: string};
function FigureRow({kicker, figures, testID}: {kicker: string; figures: Figure[]; testID: string}) {
  return <View testID={testID} style={styles.figureRow}>
    <Text style={styles.kicker}>{kicker}</Text>
    <View testID={`${testID}-values`} style={styles.figures}>
      {figures.map(figure => <View key={figure.a11y} accessible accessibilityLabel={`${figure.a11y}: ${figure.value}`} style={styles.figure}>
        <Text style={styles.figureValue}>{figure.value}</Text>
        <Text style={styles.figureLabel}>{figure.label}</Text>
      </View>)}
    </View>
  </View>;
}

/** "Na trasi" (measured) next to "Po viru" (published), never merged. */
export function TrailFigures({trail, route}: {trail: VerifiedTrail; route: HomeRoute}) {
  const measured: Figure[] = [
    {label: 'Dolžina', a11y: 'Dolžina na trasi', value: formatHikingDistance(trail.stats.distanceMeters)},
    ...(trail.stats.ascentMeters === null ? [] : [{label: 'Vzpon', a11y: 'Vzpon na trasi', value: ascentText(trail.stats.ascentMeters)}]),
    ...(trail.stats.maxElevationMeters === null ? [] : [{label: 'Najvišje', a11y: 'Najvišja točka trase', value: `${formatSlovenianNumber(trail.stats.maxElevationMeters)} m`}]),
  ];
  const published: Figure[] = [
    {label: 'Čas', a11y: 'Čas po viru', value: publishedDurationText(route)},
    ...(route.distanceMeters === undefined ? [] : [{label: 'Dolžina', a11y: 'Dolžina po viru', value: formatHikingDistance(route.distanceMeters)}]),
    ...(route.ascentMeters === undefined ? [] : [{label: 'Vzpon', a11y: 'Vzpon po viru', value: ascentText(route.ascentMeters)}]),
  ];
  return <View testID="trail-figures" style={styles.figuresCard}>
    <FigureRow testID="trail-figures-measured" kicker="Na trasi · izmerjeno" figures={measured} />
    {trail.elevation.status === 'pending' && <Text testID="trail-elevation-pending" style={styles.fine}>{TRAIL_COPY.elevationPending}</Text>}
    <View style={styles.rule} />
    <FigureRow testID="trail-figures-published" kicker={`Po viru · ${route.source.name.split(' · ')[0]}`} figures={published} />
    <Text style={styles.fine}>{TRAIL_COPY.timeNote}</Text>
  </View>;
}

const PROFILE_BARS = 48;
/** Plain-View elevation profile (no chart dependency). Rendered only for verified elevation. */
export function ElevationProfile({trail}: {trail: VerifiedTrail}) {
  const bars = useMemo(() => {
    const profile = trail.profile;
    if (!profile) return null;
    const total = profile.at(-1)![0];
    return Array.from({length: PROFILE_BARS}, (_, i) => {
      const target = total * (i + 0.5) / PROFILE_BARS;
      return profile.reduce((best, point) => Math.abs(point[0] - target) < Math.abs(best[0] - target) ? point : best)[1];
    });
  }, [trail]);
  if (!bars || trail.stats.minElevationMeters === null || trail.stats.maxElevationMeters === null) return null;
  const min = trail.stats.minElevationMeters, max = trail.stats.maxElevationMeters, span = Math.max(1, max - min);
  const summary = `Višinski profil: od ${formatSlovenianNumber(min)} m do ${formatSlovenianNumber(max)} m na ${formatHikingDistance(trail.stats.distanceMeters)}` +
    (trail.stats.ascentMeters === null ? '' : `, vzpon ${formatSlovenianNumber(trail.stats.ascentMeters)} m`);
  return <View testID="elevation-profile" accessible accessibilityLabel={summary} style={styles.profileCard}>
    <View style={styles.profileHeader}>
      <Text style={styles.kicker}>Višinski profil</Text>
      <Text style={styles.profileRange}>{formatSlovenianNumber(min)}–{formatSlovenianNumber(max)} m</Text>
    </View>
    <View style={styles.profileChart}>
      {bars.map((value, i) => <View key={i} style={[styles.profileBar, {height: `${12 + 88 * (value - min) / span}%`}]} />)}
    </View>
    <View style={styles.profileAxis}>
      <Text style={styles.axisText}>0 km</Text>
      {trail.keyPoints.length > 0 && <Text style={[styles.axisText, styles.axisMiddle]} numberOfLines={1}>
        {trail.keyPoints.map(point => point.label).join(' · ')}</Text>}
      <Text style={styles.axisText}>{formatHikingDistance(trail.stats.distanceMeters)}</Text>
    </View>
    <Text style={styles.fine}>Višine: {trail.elevation.status === 'verified' ? trail.elevation.dataset : ''} · zglajeno, brez šuma pod 10 m.</Text>
  </View>;
}

/** Compact map of the verified trail; same geometry as the 3D view. */
export function TrailMapCard({trail, active = true, onOpen3D}: {trail: VerifiedTrail; active?: boolean; onOpen3D: () => void}) {
  const coordinates = useMemo(() => trailMapCoordinates(trail), [trail]);
  const stats = [formatHikingDistance(trail.stats.distanceMeters), ...(trail.stats.ascentMeters === null ? [] : [ascentText(trail.stats.ascentMeters)])];
  return <View style={[styles.mapCard, elevation.card]} testID="details-trail-map">
    <View style={styles.mapClip} pointerEvents="none">
      {active && <MapView style={styles.map} initialRegion={routeRegion(coordinates)} accessibilityLabel="Zemljevid preverjene trase"
        scrollEnabled={false} zoomEnabled={false} rotateEnabled={false} pitchEnabled={false} showsPointsOfInterests={false}>
        <Polyline coordinates={coordinates} strokeColor="rgba(255,255,255,0.95)" strokeWidth={8} lineCap="round" lineJoin="round" />
        <Polyline testID="trail-line" coordinates={coordinates} strokeColor={colors.route} strokeWidth={4.5} lineCap="round" lineJoin="round" />
        <Marker coordinate={coordinates[0]!} anchor={{x: 0.5, y: 0.5}} tracksViewChanges={false}><StartPin /></Marker>
        <Marker coordinate={coordinates[coordinates.length - 1]!} anchor={{x: 0.5, y: 0.5}} tracksViewChanges={false}><EndPin /></Marker>
      </MapView>}
    </View>
    <Pressable accessibilityRole="button" accessibilityLabel="Odpri preverjeno traso v 3D pogledu" onPress={onOpen3D}
      style={({pressed}) => [styles.mapExpand, elevation.floating, pressed && {opacity: 0.8}]}>
      <Icon name="rotate-3d-variant" size={19} color={colors.primary} />
    </Pressable>
    <View style={styles.mapFooter} accessible accessibilityLabel={`Preverjena trasa: ${stats.join(', ')}`}>
      <Text style={styles.mapStatText}>{stats.join('  ·  ')}</Text>
      <View style={styles.sourceChip}><Icon name="shield-check" size={12} color={colors.primary} /><Text style={styles.sourceChipText}>{TRAIL_COPY.badge}</Text></View>
    </View>
    <Text style={styles.mapNote}>Markirana pot po OpenStreetMap · enaka v 3D pogledu.</Text>
  </View>;
}

/** Plain-language list of the recorded checks for the sources disclosure. */
export function TrailVerificationDetails({trail}: {trail: VerifiedTrail}) {
  return <View testID="trail-verification" style={{gap: spacing.sm}}>
    <Text style={typography.body}>{TRAIL_COPY.meaning}</Text>
    {trail.checks.map(check => <View key={check.id} style={styles.checkRow} accessible accessibilityLabel={`${check.label}: izpolnjeno`}>
      <Icon name="check-circle" size={16} color={colors.leaf} />
      <Text style={[typography.caption, {flex: 1}]}>{check.label}</Text>
    </View>)}
    {trail.trimmedStartMeters > 0 && <Text style={typography.caption}>Trasa se začne pri izhodišču objavljenega opisa; prvih {formatSlovenianNumber(trail.trimmedStartMeters)} m označene poti skozi naselje ni vključenih.</Text>}
    <Text style={typography.caption}>Preverjeno {verifiedDate(trail)} · primerjava z opisom in OpenStreetMap, ne terenski ogled. Pred odhodom preveri trenutno stanje poti.</Text>
  </View>;
}

const styles = StyleSheet.create({
  badge: {flexDirection: 'row', alignSelf: 'flex-start', alignItems: 'center', gap: 5, paddingHorizontal: 9, paddingVertical: 5,
    borderRadius: radii.pill, backgroundColor: colors.mint},
  badgeText: {fontSize: 11, lineHeight: 15, fontWeight: '800', letterSpacing: 0.2, color: colors.forest},
  figuresCard: {gap: spacing.md, padding: spacing.lg, borderRadius: radii.card, backgroundColor: colors.surface,
    borderWidth: 1, borderColor: colors.divider},
  figureRow: {gap: spacing.sm},
  kicker: {...typography.overline, color: colors.leaf},
  figures: {flexDirection: 'row', flexWrap: 'wrap', columnGap: spacing.xl, rowGap: spacing.sm},
  figure: {gap: 1, minWidth: 72},
  figureValue: {...typography.metric, fontSize: 21, lineHeight: 27},
  figureLabel: {fontSize: 10, lineHeight: 13, fontWeight: '600', letterSpacing: 0.3, color: colors.muted, textTransform: 'uppercase'},
  rule: {height: 1, backgroundColor: colors.divider},
  fine: {...typography.caption, fontSize: 12, lineHeight: 17},
  profileCard: {gap: spacing.sm, padding: spacing.lg, borderRadius: radii.card, backgroundColor: colors.soft},
  profileHeader: {flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: spacing.sm},
  profileRange: {...typography.caption, fontWeight: '700', color: colors.forest},
  profileChart: {height: 96, flexDirection: 'row', alignItems: 'flex-end', gap: 2},
  profileBar: {flex: 1, borderTopLeftRadius: 3, borderTopRightRadius: 3, backgroundColor: colors.leaf, opacity: 0.85},
  profileAxis: {flexDirection: 'row', justifyContent: 'space-between', gap: spacing.sm},
  axisText: {fontSize: 11, lineHeight: 15, color: colors.muted, fontVariant: ['tabular-nums']},
  axisMiddle: {flexShrink: 1, textAlign: 'center'},
  mapCard: {borderRadius: 20, backgroundColor: colors.soft, gap: 12, overflow: 'hidden'},
  mapClip: {borderRadius: radii.card - 6, overflow: 'hidden'},
  map: {height: 280},
  mapExpand: {position: 'absolute', top: spacing.md, right: spacing.md, width: 48, height: 48, borderRadius: 24,
    backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center'},
  mapFooter: {flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm, paddingHorizontal: spacing.sm, flexWrap: 'wrap'},
  mapStatText: {...typography.metric, fontSize: 15, lineHeight: 20},
  sourceChip: {flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: spacing.sm, paddingVertical: 3, borderRadius: radii.pill, backgroundColor: colors.mint},
  sourceChipText: {fontSize: 10, lineHeight: 13, fontWeight: '800', letterSpacing: 0.3, color: colors.forest},
  mapNote: {...typography.caption, fontSize: 11, lineHeight: 15, paddingHorizontal: spacing.sm, paddingBottom: 14},
  checkRow: {flexDirection: 'row', alignItems: 'center', gap: spacing.sm},
});
