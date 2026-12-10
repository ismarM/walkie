import { useEffect, useMemo, useRef } from 'react';
import { StyleSheet, View } from 'react-native';
import MapView, { Circle, Marker, Polyline } from 'react-native-maps';
import { pointOnLine, vertexAtOrAfter, type HikeState, type NavLine } from '@walkie/shared';
import { EndPin, StartPin } from '../components/MapPins';
import { routeRegion } from '../planning';
import { colors } from '../theme';

// F7-3 2D map (Apple MapKit via react-native-maps, `standard`, never flyover). The map never changes any figure: it only draws the
// plan's own line, the part walked, and the last accepted position with its accuracy circle. Mounted only while the screen is active.
type Pt = {latitude: number; longitude: number};
const toPt = ([longitude, latitude]: readonly [number, number]): Pt => ({latitude, longitude});

export type HikeMapHandle = {recenter(): void; fit(): void; showPoint(point: Pt): void};
export function HikeMap({line, state, along, follow, mapRef, interactive = true, height}: {
  line: NavLine; state: HikeState | null; along: number | null; follow: boolean; mapRef: React.MutableRefObject<HikeMapHandle | null>; interactive?: boolean; height?: number;
}) {
  const map = useRef<MapView>(null);
  const all = useMemo(() => line.coordinates.map(toPt), [line]);
  const region = useMemo(() => routeRegion(all), [all]);
  const walked = useMemo(() => {
    if (along === null || along <= 0) return [];
    const i = vertexAtOrAfter(line, along);
    return [...all.slice(0, i), pointOnLine(line, along)];
    // The walked line is redrawn at most every 10 m of progress to keep map work low.
  }, [line, all, along === null ? null : Math.floor(along / 10)]);  // eslint-disable-line react-hooks/exhaustive-deps
  const shown = state?.lastShown ?? null;
  const out = line.turnaroundAlongMeters !== null;
  const turn = out ? toPt(line.coordinates[vertexAtOrAfter(line, line.turnaroundAlongMeters!)]!) : null;
  useEffect(() => {
    mapRef.current = {
      recenter: () => { if (shown) map.current?.animateCamera({center: {latitude: shown.latitude, longitude: shown.longitude}}, {duration: 300}); },
      fit: () => map.current?.fitToCoordinates(all, {edgePadding: {top: 80, right: 40, bottom: 260, left: 40}, animated: true}),
      showPoint: point => map.current?.animateCamera({center: point}, {duration: 300}),
    };
  });
  // Follow only when the position moved by a few metres (no camera churn from GPS noise).
  const lastCentre = useRef<Pt | null>(null);
  useEffect(() => {
    if (!follow || !shown) return;
    const last = lastCentre.current;
    if (last && Math.hypot((shown.latitude - last.latitude) * 111_000, (shown.longitude - last.longitude) * 76_000) < 5) return;
    lastCentre.current = {latitude: shown.latitude, longitude: shown.longitude};
    map.current?.animateCamera({center: lastCentre.current}, {duration: 400});
  }, [follow, shown?.t]);  // eslint-disable-line react-hooks/exhaustive-deps
  return <View style={[styles.map, height ? {height, flex: undefined} : null]} testID="hike-map">
    <MapView ref={map} style={StyleSheet.absoluteFill} mapType="standard" initialRegion={region} rotateEnabled={false} pitchEnabled={false} showsUserLocation={false}
      showsCompass={false} toolbarEnabled={false} scrollEnabled={interactive} zoomEnabled={interactive}>
      <Polyline coordinates={all} strokeColor={colors.route} strokeWidth={5} lineCap="round" lineJoin="round" />
      {walked.length > 1 && <Polyline coordinates={walked} strokeColor={colors.forestDeep} strokeWidth={6} lineCap="round" lineJoin="round" />}
      <Marker coordinate={all[0]!} anchor={{x: 0.5, y: 0.5}} tracksViewChanges={false} accessibilityLabel="Začetek poti"><StartPin /></Marker>
      {turn && <Marker coordinate={turn} anchor={{x: 0.5, y: 0.5}} tracksViewChanges={false} accessibilityLabel="Obračališče"><EndPin /></Marker>}
      <Marker coordinate={all.at(-1)!} anchor={{x: 0.5, y: 0.5}} tracksViewChanges={false} accessibilityLabel="Konec poti"><EndPin /></Marker>
      {shown && <>
        <Circle center={shown} radius={Math.max(5, shown.accuracyM)} strokeColor="rgba(31,122,61,0.55)" fillColor="rgba(31,122,61,0.12)" strokeWidth={1}
          lineDashPattern={shown.cls === 'poor' ? [6, 6] : undefined} />
        <Marker coordinate={shown} anchor={{x: 0.5, y: 0.5}} tracksViewChanges={false} accessibilityLabel="Vaš približni položaj" testID="hike-position"><PositionDot hollow={state?.lastUsableT !== shown.t} /></Marker>
      </>}
    </MapView>
  </View>;
}
function PositionDot({hollow}: {hollow: boolean}) {
  return <View style={[styles.dot, hollow && styles.dotHollow]}><View style={[styles.dotCore, hollow && styles.dotCoreHollow]} /></View>;
}
const styles = StyleSheet.create({
  map: {flex: 1, backgroundColor: colors.mint},
  dot: {width: 26, height: 26, borderRadius: 13, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: colors.route},
  dotHollow: {borderStyle: 'dashed'},
  dotCore: {width: 14, height: 14, borderRadius: 7, backgroundColor: colors.route}, dotCoreHollow: {backgroundColor: 'transparent'},
});
