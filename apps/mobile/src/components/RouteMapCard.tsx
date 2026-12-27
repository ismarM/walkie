import { useMemo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import MapView, { Marker, Polyline } from 'react-native-maps';
import { formatHikingDistance, formatSlovenianNumber } from '@walkie/shared';
import { routeRegion } from '../planning';
import type { RouteLine, RouteProfile } from '../route-info';
import { detailsStrings as t } from '../strings';
import { colors, elevation, radii, spacing, typography } from '../theme';
import { EndPin, StartPin } from './MapPins';
import { Button, Icon, InlineStatus } from './ui';

/** What the map card shows: the route's line, or why there is none. */
export type RouteMapState = {kind: 'line'; line: RouteLine} | {kind: 'loading'; message: string} | {kind: 'none'; message: string}
  | {kind: 'error'; message: string; onRetry: () => void};

/** UI5 §3.1: the map with "3D" and the height profile in one card. The map itself is a still picture; 3D opens the movable one. */
export function RouteMapCard({map, active, onOpen3D}: {map: RouteMapState; active: boolean; onOpen3D: () => void}) {
  if (map.kind !== 'line') return <View testID="route-map-state" style={[styles.card, styles.padded, elevation.card]}>
    <InlineStatus kind={map.kind === 'none' ? 'info' : map.kind} message={map.message} />
    {map.kind === 'error' && <Button title={t.retry} icon="refresh" variant="secondary" onPress={map.onRetry} />}
  </View>;
  return <LineCard line={map.line} active={active} onOpen3D={onOpen3D} />;
}
function LineCard({line, active, onOpen3D}: {line: RouteLine; active: boolean; onOpen3D: () => void}) {
  const {coordinates} = line;
  return <View testID="route-map" style={[styles.card, elevation.card]}>
    <View>
      <View style={styles.map} pointerEvents="none">
        {/* One native map at a time: it is released while this screen is hidden. */}
        {active && <MapView style={styles.map} initialRegion={routeRegion(coordinates)} accessibilityLabel={line.calculated ? `${t.map}, ${t.calculated.toLowerCase()}` : t.map}
          scrollEnabled={false} zoomEnabled={false} rotateEnabled={false} pitchEnabled={false} showsPointsOfInterests={false}>
          <Polyline coordinates={coordinates} strokeColor="rgba(255,255,255,0.95)" strokeWidth={8} lineCap="round" lineJoin="round" />
          <Polyline testID="details-line" coordinates={coordinates} strokeColor={colors.route} strokeWidth={4.5} lineCap="round" lineJoin="round" />
          <Marker coordinate={coordinates[0]!} anchor={{x: 0.5, y: 0.5}} tracksViewChanges={false}><StartPin /></Marker>
          <Marker coordinate={coordinates.at(-1)!} anchor={{x: 0.5, y: 0.5}} tracksViewChanges={false}><EndPin /></Marker>
        </MapView>}
      </View>
      <Pressable accessibilityRole="button" accessibilityLabel={t.view3D} onPress={onOpen3D} style={({pressed}) => [styles.threeD, elevation.floating, pressed && styles.pressed]}>
        <Icon name="rotate-3d-variant" size={19} /><Text style={styles.threeDText}>3D</Text>
      </Pressable>
    </View>
    <View style={styles.below}>
      {line.calculated && <View testID="route-calculated" style={styles.group}>
        <Text style={typography.heading}>{t.calculated}</Text><Text style={styles.figures}>{line.calculated}</Text><Text style={typography.caption}>{t.calculatedNote}</Text>
      </View>}
      {line.profile && <Profile profile={line.profile} />}
      {line.missing && <Text testID="route-heights-missing" style={typography.caption}>{line.missing}</Text>}
      <Text testID="route-map-credit" style={styles.credit}>{line.credit}</Text>
    </View>
  </View>;
}

const BARS = 60;
function Profile({profile}: {profile: RouteProfile}) {
  const {points, min, max, distanceMeters} = profile, span = Math.max(1, max - min);
  const bars = useMemo(() => {
    const total = points.at(-1)![0];
    return Array.from({length: BARS}, (_, i) => {
      const target = total * (i + 0.5) / BARS;
      return points.reduce((best, point) => Math.abs(point[0] - target) < Math.abs(best[0] - target) ? point : best)[1];
    });
  }, [points]);
  const low = `${formatSlovenianNumber(Math.round(min))} m`, high = `${formatSlovenianNumber(Math.round(max))} m`, length = formatHikingDistance(distanceMeters);
  return <View testID="route-profile" accessible accessibilityLabel={`${t.profile}: od ${low} do ${high} na ${length}`} style={styles.group}>
    <View style={styles.chart}>{bars.map((value, i) => <View key={i} style={[styles.bar, {height: `${8 + 92 * Math.min(1, Math.max(0, (value - min) / span))}%`}]} />)}</View>
    <View style={styles.axis}><Text style={typography.caption}>najnižje {low}</Text><Text style={typography.caption}>najvišje {high}</Text></View>
  </View>;
}
const styles = StyleSheet.create({
  card: {borderRadius: radii.card, backgroundColor: colors.surface}, padded: {padding: spacing.lg, gap: spacing.md},
  map: {height: 240, borderTopLeftRadius: radii.card, borderTopRightRadius: radii.card, overflow: 'hidden', backgroundColor: colors.mint},
  threeD: {position: 'absolute', right: spacing.md, bottom: spacing.md, minHeight: 48, minWidth: 48, paddingHorizontal: spacing.lg, borderRadius: radii.pill, backgroundColor: colors.surface,
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6},
  threeDText: {...typography.heading}, pressed: {opacity: 0.8},
  below: {padding: spacing.lg, gap: spacing.md}, group: {gap: spacing.xs}, figures: {...typography.body, fontVariant: ['tabular-nums']},
  chart: {height: 72, flexDirection: 'row', alignItems: 'flex-end'}, bar: {flex: 1, backgroundColor: colors.leaf},
  axis: {flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', columnGap: spacing.sm},
  credit: {...typography.caption, fontSize: 11, lineHeight: 15},
});
