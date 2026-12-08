import { useEffect, useMemo, useRef } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import MapView, { Marker, Polyline, type Region } from 'react-native-maps';
import { clusterPoints, decodePolyline, regionForPoints, SLOVENIA_REGION, type MapRegion, type RouteSummary } from '@walkie/shared';
import { difficultyOf, HOLD_TEXT, measuredFigures, routeTitleLine, UNREVIEWED_LABEL } from '../catalogue/catalogue-format';
import { colors, elevation, radii, spacing, typography } from '../theme';
import { DifficultyBadge } from './DifficultyBadge';
import { Icon } from './ui';

// F6C C5: the catalogue on a map (Raziskuj → Zemljevid). Every route is a pin at its start, coloured by its tagged difficulty
// (grey = not rated: the colour never claims a level the data does not have). Pins merge into counted clusters when zoomed out
// (shared `clusterPoints`); tapping a cluster zooms into it, tapping a pin previews the route and draws its line.
const LEVEL_COLOR: Record<RouteSummary['difficulty']['level'], string> = {easy: colors.leaf, demanding: '#c98a12', 'very-demanding': colors.error, unknown: '#7d8b80'};

function Pin({level, selected, suggested}: {level: RouteSummary['difficulty']['level']; selected: boolean; suggested: boolean}) {
  return <View style={[styles.pin, {backgroundColor: LEVEL_COLOR[level]}, suggested && styles.pinSuggested, selected && styles.pinSelected]}>
    <Icon name="terrain" size={selected ? 17 : 14} color={colors.onForest} /></View>;
}
function ClusterBubble({count}: {count: number}) {
  return <View style={[styles.cluster, elevation.card]}><Text style={styles.clusterText}>{count}</Text></View>;
}

export type MapPreviewProps = {
  route: RouteSummary; reason?: string | undefined; favorite: boolean; favoritesBusy: boolean; distanceLabel?: string | undefined;
  onOpen: (id: string) => void; onToggleFavorite: (id: string) => void; onClose: () => void;
};
function PreviewCard({route, reason, favorite, favoritesBusy, distanceLabel, onOpen, onToggleFavorite, onClose}: MapPreviewProps) {
  const figures = measuredFigures(route).filter(f => f.key === 'distance' || f.key === 'ascent');
  const held = route.holds[0];
  return <View testID="map-preview" style={[styles.preview, elevation.floating]}>
    <View style={styles.previewHead}>
      <View style={{flex: 1, gap: 2}}>
        <Text style={styles.previewTitle} numberOfLines={2}>{route.name}</Text>
        <Text style={typography.caption} numberOfLines={1}>{routeTitleLine(route)}{distanceLabel ? ` · ${distanceLabel}` : ''}</Text>
      </View>
      <Pressable accessibilityRole="button" accessibilityLabel="Zapri predogled poti" onPress={onClose} style={styles.close}><Icon name="close" size={20} color={colors.text} /></Pressable>
    </View>
    <View style={styles.previewMeta}>
      {figures.map(f => <View key={f.key} accessible accessibilityLabel={`${f.label}: ${f.value}`}><Text style={styles.figure}>{f.value}</Text></View>)}
      <DifficultyBadge difficulty={difficultyOf(route)} />
      <View style={styles.chip}><Text style={styles.chipText}>{UNREVIEWED_LABEL}</Text></View>
    </View>
    {reason && <View style={styles.reason}><Icon name="star-four-points-outline" size={13} color={colors.leaf} /><Text style={styles.reasonText}>{reason}</Text></View>}
    {held && <View style={styles.hold}><Icon name="alert-circle-outline" size={14} color={colors.amber} /><Text style={styles.holdText}>{HOLD_TEXT[held]} Ne predlagamo je, dokler je nihče ne pregleda.</Text></View>}
    <View style={styles.previewActions}>
      <Pressable accessibilityRole="button" accessibilityLabel={`${favorite ? 'Odstrani iz priljubljenih' : 'Dodaj med priljubljene'}: ${route.name}`}
        accessibilityState={{selected: favorite, disabled: favoritesBusy, busy: favoritesBusy}} disabled={favoritesBusy} onPress={() => onToggleFavorite(route.id)} style={styles.heart}>
        {favoritesBusy ? <ActivityIndicator size="small" color={colors.primary} /> : <Icon name={favorite ? 'heart' : 'heart-outline'} size={24} color={colors.forest} />}</Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel={`Odpri podrobnosti: ${route.name}`} onPress={() => onOpen(route.id)} style={styles.open}>
        <Text style={styles.openText}>Podrobnosti</Text><Icon name="chevron-right" size={20} color={colors.onForest} /></Pressable>
    </View>
  </View>;
}

export function DiscoverMap({routes, suggested, selectedId, region, fitKey, user, userRadiusKm, active, onRegion, onSelect, preview}: {
  routes: readonly RouteSummary[]; suggested: ReadonlySet<string>; selectedId: string | null; region: MapRegion; fitKey: string;
  user: {latitude: number; longitude: number} | null; userRadiusKm: number; active: boolean;
  onRegion: (region: MapRegion) => void; onSelect: (id: string | null) => void; preview: MapPreviewProps | null;
}) {
  const map = useRef<MapView>(null);
  const byId = useMemo(() => new Map(routes.map(r => [r.id, r])), [routes]);
  const clusters = useMemo(() => clusterPoints(routes.map(r => ({id: r.id, latitude: r.start.latitude, longitude: r.start.longitude})), region), [routes, region]);
  const line = useMemo(() => {
    const route = selectedId ? byId.get(selectedId) : null;
    return route ? decodePolyline(route.overview).map(([longitude, latitude]) => ({latitude, longitude})) : [];
  }, [selectedId, byId]);
  // The result set changed (filters, search, near me): frame it. Panning and zooming by hand never triggers this.
  const framed = useRef('');
  useEffect(() => {
    if (!active || framed.current === fitKey) return;
    framed.current = fitKey;
    const points = user ? [...routes.map(r => r.start), {latitude: user.latitude, longitude: user.longitude}] : routes.map(r => r.start);
    const next = regionForPoints(points) ?? SLOVENIA_REGION;
    onRegion(next);
    (map.current as {animateToRegion?: (r: Region, ms: number) => void} | null)?.animateToRegion?.(next as Region, 350);
  }, [fitKey, active]);
  function zoomInto(ids: readonly string[]) {
    const next = regionForPoints(ids.map(id => byId.get(id)!.start), 1.5, 0.012)!;
    onRegion(next);
    (map.current as {animateToRegion?: (r: Region, ms: number) => void} | null)?.animateToRegion?.(next as Region, 350);
  }
  if (!active) return <View testID="discover-map-suspended" style={styles.map} />;
  return <View style={styles.wrap} testID="discover-map">
    <MapView ref={map} style={styles.map} initialRegion={region as Region} accessibilityLabel="Zemljevid poti iz kataloga" showsPointsOfInterests={false}
      showsUserLocation={user !== null} rotateEnabled={false} pitchEnabled={false} toolbarEnabled={false}
      onRegionChangeComplete={next => onRegion(next as MapRegion)} onPress={() => onSelect(null)}>
      {line.length > 1 && <>
        <Polyline coordinates={line} strokeColor="rgba(255,255,255,0.95)" strokeWidth={8} lineCap="round" lineJoin="round" />
        <Polyline testID="map-selected-line" coordinates={line} strokeColor={colors.route} strokeWidth={4.5} lineCap="round" lineJoin="round" />
      </>}
      {clusters.map(cluster => cluster.count > 1
        ? <Marker key={cluster.id} testID={`map-cluster-${cluster.id}`} accessibilityLabel={`${cluster.count} poti, približaj`} coordinate={cluster} anchor={{x: 0.5, y: 0.5}}
            tracksViewChanges={false} onPress={() => zoomInto(cluster.ids)}><ClusterBubble count={cluster.count} /></Marker>
        : (() => {
          const route = byId.get(cluster.id)!;
          const selected = cluster.id === selectedId;
          return <Marker key={`${cluster.id}:${selected}`} testID={`map-pin-${cluster.id}`} accessibilityLabel={`${route.name}`} coordinate={cluster} anchor={{x: 0.5, y: 0.5}}
            tracksViewChanges={false} zIndex={selected ? 10 : suggested.has(cluster.id) ? 5 : 1} onPress={() => onSelect(cluster.id)}>
            <Pin level={route.difficulty.level} selected={selected} suggested={suggested.has(cluster.id)} /></Marker>;
        })())}
    </MapView>
    {preview && <View style={styles.previewDock} pointerEvents="box-none"><PreviewCard {...preview} /></View>}
  </View>;
}

const styles = StyleSheet.create({
  wrap: {flex: 1}, map: {flex: 1},
  pin: {width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center', borderWidth: 2.5, borderColor: colors.surface},
  pinSuggested: {borderColor: colors.mint, borderWidth: 3.5}, pinSelected: {width: 38, height: 38, borderRadius: 19, borderColor: colors.forest},
  cluster: {minWidth: 40, height: 40, borderRadius: 20, paddingHorizontal: 8, backgroundColor: colors.forest, borderWidth: 3, borderColor: colors.surface, alignItems: 'center', justifyContent: 'center'},
  clusterText: {fontSize: 14, lineHeight: 18, fontWeight: '800', color: colors.onForest, fontVariant: ['tabular-nums']},
  previewDock: {position: 'absolute', left: 0, right: 0, bottom: 0, padding: spacing.md},
  preview: {gap: 8, padding: spacing.md, borderRadius: radii.card, backgroundColor: colors.surface},
  previewHead: {flexDirection: 'row', alignItems: 'flex-start', gap: 8}, previewTitle: {fontSize: 18, lineHeight: 23, fontWeight: '800', letterSpacing: -0.4, color: colors.forest},
  close: {minWidth: 48, minHeight: 48, alignItems: 'center', justifyContent: 'center', marginTop: -8, marginRight: -8},
  previewMeta: {flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 10}, figure: {fontSize: 13, lineHeight: 18, color: colors.text, fontVariant: ['tabular-nums']},
  chip: {paddingHorizontal: 8, paddingVertical: 4, borderRadius: 18, backgroundColor: colors.canvas}, chipText: {fontSize: 11, lineHeight: 15, fontWeight: '700', color: colors.muted},
  reason: {flexDirection: 'row', alignItems: 'center', gap: 4}, reasonText: {fontSize: 12, lineHeight: 17, fontWeight: '700', color: colors.leaf, flexShrink: 1},
  hold: {flexDirection: 'row', gap: 4}, holdText: {fontSize: 12, lineHeight: 17, color: colors.amber, flexShrink: 1},
  previewActions: {flexDirection: 'row', alignItems: 'center', gap: 10},
  heart: {minWidth: 48, minHeight: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.canvas},
  open: {flex: 1, minHeight: 48, borderRadius: 24, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4, backgroundColor: colors.primary},
  openText: {fontSize: 15, lineHeight: 20, fontWeight: '700', color: colors.onForest},
});
