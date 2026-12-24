import { useEffect, useMemo, useRef, type ReactNode, type RefObject } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import MapView, { Marker, Polyline, type Region } from 'react-native-maps';
import { clusterPoints, decodePolyline, regionForPoints, SLOVENIA_REGION, verifiedTrail, type DifficultyLevel, type ListedRoute, type MapRegion } from '@walkie/shared';
import { allRoutesStrings as t } from '../strings';
import { colors, elevation } from '../theme';
import { Icon } from './ui';

// UI4 §3.6: the results of "Vse poti" on a map. Every route is a pin at its start, coloured by its tagged difficulty (grey = not rated:
// the colour never claims a level the data does not have). Pins merge into counted groups when zoomed out (shared `clusterPoints`).
// A route that is not in a group also shows its line, so an area can be read like a trail map; the selected line is darker and thicker.
const LEVEL_COLOR: Record<DifficultyLevel, string> = {easy: colors.leaf, demanding: '#c98a12', 'very-demanding': colors.error, unknown: '#7d8b80'};
type Point = {latitude: number; longitude: number};
type Mapped = ListedRoute & {start: Point};
export const isMapped = (route: ListedRoute): route is Mapped => route.start !== null;
/** How many of the nearest routes the first view after "Blizu mene" shows. */
const NEAR_IN_VIEW = 8;

function lineOfRoute(route: ListedRoute): Point[] {
  const points = route.overview ? decodePolyline(route.overview) : verifiedTrail(route.id)?.geometry.coordinates ?? [];
  return points.map(([longitude, latitude]) => ({latitude, longitude}));
}

export function DiscoverMap({routes, selectedId, region, fitKey, framed, user, active, onRegion, onSelect, children}: {
  routes: readonly Mapped[]; selectedId: string | null; region: MapRegion; fitKey: string;
  /** The results the view was last fitted to. The screen keeps it, so list ⇄ map and Details do not move the map. */
  framed: RefObject<string>;
  user: Point | null; active: boolean; onRegion: (region: MapRegion) => void; onSelect: (id: string | null) => void; children?: ReactNode;
}) {
  const map = useRef<MapView>(null);
  const byId = useMemo(() => new Map(routes.map(route => [route.id, route])), [routes]);
  const clusters = useMemo(() => clusterPoints(routes.map(route => ({id: route.id, latitude: route.start.latitude, longitude: route.start.longitude})), region), [routes, region]);
  // Each line is decoded once and keeps its identity, so zooming does not send unchanged lines to the native map again.
  const lines = useRef(new WeakMap<ListedRoute, Point[]>());
  const line = (id: string) => {
    const route = byId.get(id);
    if (!route) return [];
    const points = lines.current.get(route) ?? lineOfRoute(route);
    lines.current.set(route, points);
    return points;
  };
  function moveTo(next: MapRegion) {
    onRegion(next);
    (map.current as {animateToRegion?: (r: Region, ms: number) => void} | null)?.animateToRegion?.(next as Region, 350);
  }
  // The result set changed (filters, search, near me): frame it. Panning and zooming by hand never triggers this.
  useEffect(() => {
    if (!active || framed.current === fitKey) return;
    framed.current = fitKey;
    moveTo(regionForPoints(user ? [user, ...routes.slice(0, NEAR_IN_VIEW).map(route => route.start)] : routes.map(route => route.start)) ?? SLOVENIA_REGION);
  }, [fitKey, active]);
  if (!active) return <View testID="discover-map-suspended" style={styles.map} />;
  const selectedLine = selectedId ? line(selectedId) : [];
  return <View style={styles.map} testID="discover-map">
    <MapView ref={map} style={styles.map} initialRegion={region as Region} accessibilityLabel={t.mapLabel} showsPointsOfInterests={false}
      showsUserLocation={user !== null} rotateEnabled={false} pitchEnabled={false} toolbarEnabled={false}
      onRegionChangeComplete={next => onRegion(next as MapRegion)} onPress={() => onSelect(null)}>
      {clusters.filter(cluster => cluster.count === 1 && cluster.id !== selectedId && line(cluster.id).length > 1).map(cluster =>
        <Polyline key={`line:${cluster.id}`} testID={`map-line-${cluster.id}`} coordinates={line(cluster.id)} strokeColor={colors.leaf} strokeWidth={3} lineCap="round" lineJoin="round" />)}
      {selectedLine.length > 1 && <>
        <Polyline key="selected-casing" coordinates={selectedLine} strokeColor="rgba(255,255,255,0.95)" strokeWidth={9} lineCap="round" lineJoin="round" zIndex={2} />
        <Polyline key="selected" testID="map-selected-line" coordinates={selectedLine} strokeColor={colors.forest} strokeWidth={5.5} lineCap="round" lineJoin="round" zIndex={3} />
      </>}
      {clusters.map(cluster => {
        if (cluster.count > 1) return <Marker key={cluster.id} testID={`map-cluster-${cluster.id}`} accessibilityLabel={t.cluster(cluster.count)} coordinate={cluster} anchor={{x: 0.5, y: 0.5}}
          tracksViewChanges={false} onPress={() => moveTo(regionForPoints(cluster.ids.map(id => byId.get(id)!.start), 1.5, 0.012)!)}>
          <View style={[styles.cluster, elevation.card]}><Text style={styles.clusterText}>{cluster.count}</Text></View></Marker>;
        const route = byId.get(cluster.id)!, selected = cluster.id === selectedId;
        return <Marker key={`${cluster.id}:${selected}`} testID={`map-pin-${cluster.id}`} accessibilityLabel={route.name} coordinate={cluster} anchor={{x: 0.5, y: 0.5}}
          tracksViewChanges={false} zIndex={selected ? 10 : 5} onPress={() => onSelect(cluster.id)}>
          <View style={[styles.pin, {backgroundColor: LEVEL_COLOR[route.level]}, selected && styles.pinSelected]}><Icon name="terrain" size={selected ? 17 : 14} color={colors.onForest} /></View></Marker>;
      })}
    </MapView>
    {children}
  </View>;
}

const styles = StyleSheet.create({
  map: {flex: 1},
  pin: {width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center', borderWidth: 2.5, borderColor: colors.surface},
  pinSelected: {width: 38, height: 38, borderRadius: 19, borderColor: colors.forest},
  cluster: {minWidth: 40, height: 40, borderRadius: 20, paddingHorizontal: 8, backgroundColor: colors.forest, borderWidth: 3, borderColor: colors.surface, alignItems: 'center', justifyContent: 'center'},
  clusterText: {fontSize: 14, lineHeight: 18, fontWeight: '800', color: colors.onForest, fontVariant: ['tabular-nums']},
});
