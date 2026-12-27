import { useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import MapView, { Marker, Polyline } from 'react-native-maps';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { formatHikingDistance, formatHikingDuration, formatSlovenianNumber, labelFromPlace, placeSearchFocus, routeFigures, type GeoPoint, type PlaceCandidate, type PointLabel } from '@walkie/shared';
import { NumberPin } from '../components/MapPins';
import { AboutRouteSheet, LineTapSheet, PointSheet, StopsSheet } from '../components/NewRouteSheets';
import { PlaceSearch } from '../components/PlaceSearch';
import { RoutePointList } from '../components/RoutePointList';
import { ProposalCard, poiIcons } from '../components/RouteStopsPanel';
import { Button, Icon, InlineStatus, type IconName } from '../components/ui';
import { inView, pointUnderTap, tapMeters, type MapRegion } from '../new-route-map';
import { mapCoordinates } from '../planning';
import { useOptionalHikerProfile } from '../profile/HikerProfileProvider';
import { equalNeighbours, pointRole, stopLabel } from '../route-draft';
import { lineTapOptions, SNAP_WARNING_METERS, type InsertionOption } from '../route-stops';
import { newRouteStrings as t, placeStrings, poiCategoryLabels, stopStrings, strings } from '../strings';
import { colors, elevation, radii, spacing, typography } from '../theme';
import { useAutoCalculate } from '../use-auto-calculate';
import { usePlaceSearch } from '../use-place-search';
import type { RouteDraftSession } from '../use-route-draft';

const SLOVENIA = {latitude: 46.15, longitude: 14.8};
type Open = {kind: 'search'} | {kind: 'point'; index: number} | {kind: 'line'; point: GeoPoint; options: InsertionOption[]} | {kind: 'stops'} | {kind: 'about'};
/** Outcome of the last action on the points. It goes away with the next change. */
type Notice = {text: string; beforeEnd?: boolean};

/** "Nova pot" (UI6): pick points, see the route, continue to "Priprava". Routing, undo and saving live in useRouteDraft. */
export function NewRouteScreen({session, active, onBack, onNext, onView3D}: {
  session: RouteDraftSession; active: boolean; onBack: () => void; onNext: () => void; onView3D: () => void;
}) {
  const {draft, status, result, proposal, pending} = session, {points} = draft, count = points.length;
  useAutoCalculate(session, active);
  const insets = useSafeAreaInsets();
  const {height} = useWindowDimensions();
  // F5P D7: a new map starts at the home region of the profile, otherwise it shows all of Slovenia.
  const homeRegion = useOptionalHikerProfile()?.profile?.homeRegion ?? null;
  const map = useRef<MapView>(null);
  const mapHeight = useRef(Math.round(height * 0.5));
  const [initial] = useState<MapRegion>(() => {
    const centre = placeSearchFocus(SLOVENIA, SLOVENIA, homeRegion);
    return centre.latitude === SLOVENIA.latitude && centre.longitude === SLOVENIA.longitude ? {...SLOVENIA, latitudeDelta: 1.6, longitudeDelta: 2.5} : {...centre, latitudeDelta: 0.5, longitudeDelta: 0.7};
  });
  const viewport = useRef<MapRegion>(initial);
  // The camera can move only when the map is ready and has a size; right after it is mounted either can come first.
  const [mapReady, setMapReady] = useState(false), [laidOut, setLaidOut] = useState(false), ready = mapReady && laidOut;
  const [open, setOpen] = useState<Open | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [dragging, setDragging] = useState(false);
  // The point whose new place is being picked, by ID: the list can change meanwhile.
  const [replacingId, setReplacingId] = useState<string | null>(null);
  const [outOfView, setOutOfView] = useState(false);
  const replacing = replacingId === null ? -1 : points.findIndex(entry => entry.id === replacingId);
  const search = usePlaceSearch({focus: () => ({latitude: viewport.current.latitude, longitude: viewport.current.longitude})});
  useEffect(() => { if (!active) { setMapReady(false); setLaidOut(false); setOpen(null); search.reset(); } }, [active]);
  useEffect(() => { if (proposal && open?.kind === 'stops') setOpen(null); }, [proposal]);
  useEffect(() => { setNotice(null); setReplacingId(null); }, [session.schedule.epoch]);

  const name = (index: number) => {
    const entry = points[index];
    const stop = entry && draft.stops.find(value => value.pointId === entry.id), role = pointRole(index, count);
    return entry?.label?.name ?? (stop?.poi && role === 'via' ? stopLabel(stop, index) : role === 'start' ? t.start : role === 'end' ? t.end : t.viaPlain);
  };
  const rows = points.map((entry, index) => {
    const stop = pointRole(index, count) === 'via' ? draft.stops.find(value => value.pointId === entry.id) : undefined;
    const far = stop?.poi?.snapOffsetMeters != null && stop.poi.snapOffsetMeters > SNAP_WARNING_METERS;
    return {id: entry.id, name: name(index), detail: [stop?.poi && poiCategoryLabels[stop.poi.category], far && stopStrings.stopFar,
      stop?.breakMinutes && `${stopStrings.breakLabel}: ${stopStrings.minutes(stop.breakMinutes)}`].filter(Boolean).join(' · ') || null};
  });

  // The line shown is the last calculation; while it does not match the points it is grey and dashed.
  const shown = draft.calculated, current = result !== null;
  const line = useMemo(() => shown ? mapCoordinates(shown.plan.route.geometry) : [], [shown?.plan]);
  const proposed = proposal?.kind === 'ready' ? proposal.calculated : null;
  const proposedLine = useMemo(() => proposed ? mapCoordinates(proposed.plan.route.geometry) : [], [proposed]);
  const target = proposedLine.length ? proposedLine : line;
  const fit = (coordinates: GeoPoint[]) => map.current?.fitToCoordinates(coordinates, {edgePadding: {top: 90, right: 70, bottom: 50, left: 50}, animated: true});
  // §3.2: the whole line is shown when it first appears and when a plan is opened; later only if part of it is out of view.
  const fitted = useRef<number | null>(null), {epoch} = session.schedule;
  useEffect(() => {
    if (!active || !ready || !target.length) { if (!target.length) setOutOfView(false); return; }
    if (fitted.current !== epoch || !inView(target, viewport.current)) fit(target);
    fitted.current = epoch;
  }, [active, ready, target, epoch]);

  function changed(done: boolean, next: Notice | null = null) { setNotice(done ? next : {text: t.limit}); return done; }
  function announce(index: number, label?: PointLabel) {
    AccessibilityInfo.announceForAccessibility(t.added(t.point(index + 1, label?.name ?? (index === 0 ? t.start : t.end))));
  }
  /** Puts a tapped or found place into the route: instead of the point being replaced, or as the new end. */
  function put(point: GeoPoint, label?: PointLabel): boolean {
    if (replacing >= 0) { session.replacePoint(replacing, point, label); setReplacingId(null); setNotice(null); return true; }
    const done = changed(session.addPoint(point, label), label ? {text: t.added(label.name), beforeEnd: count >= 2} : null);
    if (done) announce(count, label);
    return done;
  }
  function tapMap(point: GeoPoint) {
    const within = tapMeters(viewport.current, mapHeight.current);
    if (replacing < 0) {
      const index = pointUnderTap(points, point, within);
      if (index !== null) { setOpen({kind: 'point', index}); return; }
      const options = lineTapOptions(draft, point, within);
      if (options.length) { setOpen({kind: 'line', point, options}); return; }
    }
    put(point);
  }
  function choose(point: GeoPoint, label: PointLabel) {
    if (!put(point, label)) return;
    closeSearch();
    // Before there is a line, a found place is worth a closer look; later the map moves only if the place is out of view.
    if (!line.length || !inView([point], viewport.current)) {
      const zoom = Math.min(viewport.current.latitudeDelta, 0.06);
      map.current?.animateToRegion({...point, latitudeDelta: zoom, longitudeDelta: zoom}, 400);
    }
  }
  function closeSearch() { setOpen(null); search.reset(); }
  function confirmStartOver() {
    Alert.alert(t.startOverTitle, t.startOverBody, [{text: t.cancel, style: 'cancel'}, {text: t.startOver, style: 'destructive', onPress: () => session.startOver()}]);
  }

  const equal = equalNeighbours(draft);
  const figures = shown && count >= 2 ? routeFigures(shown.plan.route, session.schedule.state.pace) : null;
  const route = shown?.plan.route;
  const values = figures && route ? [formatHikingDistance(route.distanceMeters), route.elevationGainMeters == null ? null : `↑ ${formatSlovenianNumber(Math.round(route.elevationGainMeters))} m`,
    figures.walkingSeconds === null ? null : `≈ ${formatHikingDuration(figures.walkingSeconds)}`].filter(value => value !== null) : [];
  const searching = open?.kind === 'search';
  return <View style={styles.screen}>
    <View style={styles.screen} accessibilityElementsHidden={searching} importantForAccessibility={searching ? 'no-hide-descendants' : 'auto'}>
      <View style={styles.map} onLayout={event => { mapHeight.current = event.nativeEvent.layout.height || mapHeight.current; }}>
        {/* One native map at a time: it is released while this screen is hidden. */}
        {active && <MapView ref={map} style={StyleSheet.absoluteFill} accessibilityLabel={t.map} initialRegion={viewport.current} mapPadding={{top: 0, right: 0, bottom: OVERLAP, left: 0}}
          onMapReady={() => setMapReady(true)} onLayout={event => { const {width, height: high} = event.nativeEvent.layout; setLaidOut(width > 0 && high > 0); }} onRegionChangeComplete={region => { viewport.current = region; setOutOfView(target.length > 0 && !inView(target, region)); }}
          onPress={event => { if (event.nativeEvent.action !== 'marker-press') tapMap(event.nativeEvent.coordinate); }}>
          {line.length > 0 && count >= 2 && <Polyline testID="route-line" coordinates={line} strokeWidth={5} lineCap="round" lineJoin="round" strokeColor={current ? colors.route : colors.muted} lineDashPattern={current ? undefined : [8, 8]} />}
          {proposedLine.length > 0 && <Polyline testID="proposal-line" coordinates={proposedLine} strokeWidth={4} lineCap="round" lineJoin="round" strokeColor={colors.amber} lineDashPattern={[10, 6]} />}
          {points.map((entry, index) => <Marker key={`${entry.id}:${index}`} testID="marker" coordinate={entry.point} anchor={{x: 0.5, y: 0.5}} tracksViewChanges={false}
            accessibilityLabel={t.point(index + 1, name(index))} onPress={() => { if (replacing < 0) setOpen({kind: 'point', index}); else if (index !== replacing) put(entry.point, entry.label); }}><NumberPin number={index + 1} /></Marker>)}
          {session.candidates.map(poi => <Marker key={poi.id} testID="poi-marker" coordinate={poi} anchor={{x: 0.5, y: 0.5}} tracksViewChanges={false}
            title={poi.name ?? stopStrings.unnamed} description={`${poiCategoryLabels[poi.category]} · © OpenStreetMap`}>
            <View style={[styles.poiPin, proposal?.poi.id === poi.id && styles.poiPinActive]}><Icon name={poiIcons[poi.category]} size={14} color={proposal?.poi.id === poi.id ? colors.onForest : colors.primary} /></View>
          </Marker>)}
        </MapView>}
        <View pointerEvents="box-none" style={styles.top}>
          <Pressable accessibilityRole="button" accessibilityLabel={t.back} onPress={onBack} style={({pressed}) => [styles.round, elevation.floating, pressed && styles.pressed]}><Icon name="chevron-left" size={26} /></Pressable>
          {replacing >= 0 ? <View style={[styles.field, elevation.floating]}>
            <Text accessibilityLiveRegion="polite" style={[typography.body, styles.flex]}>{t.replacing(name(replacing))}</Text>
            <Pressable accessibilityRole="button" onPress={() => setReplacingId(null)} style={styles.cancel}><Text style={typography.heading}>{t.cancel}</Text></Pressable>
          </View> : <Pressable accessibilityRole="search" accessibilityLabel={t.search} onPress={() => setOpen({kind: 'search'})} style={({pressed}) => [styles.field, elevation.floating, pressed && styles.pressed]}>
            <Icon name="magnify" size={22} /><Text style={[typography.body, styles.flex, styles.placeholder]} numberOfLines={1}>{t.search}</Text>
          </Pressable>}
        </View>
        <View pointerEvents="box-none" style={styles.tools}>
          {session.canUndo && <Tool icon="undo-variant" label={t.undo} onPress={() => { setNotice(null); setReplacingId(null); session.undo(); }} />}
          {outOfView && <Tool icon="fit-to-screen-outline" label={t.fit} onPress={() => fit(target)} />}
          {current && !proposal && <Tool icon="rotate-3d-variant" label={t.view3D} text="3D" onPress={onView3D} />}
          {current && !proposal && <Tool icon="home-roof" label={t.nearby} text={t.nearby} onPress={() => setOpen({kind: 'stops'})} />}
        </View>
        {route && <Text style={styles.credit}>{t.credit}</Text>}
      </View>
      <View testID="new-route-panel" style={[styles.panel, elevation.floating, {maxHeight: Math.round(height * 0.62), paddingBottom: insets.bottom + spacing.md}]}>
        <ScrollView scrollEnabled={!dragging} keyboardShouldPersistTaps="handled" style={{flexGrow: 0, maxHeight: Math.round(height * (proposal ? 0.5 : 0.3))}} contentContainerStyle={styles.content}>
          {proposal ? <ProposalCard session={session} /> : <>
            {draft.origin && <Text style={typography.caption}>{t.editing(draft.origin.name)}</Text>}
            {count === 0 && <Text style={styles.message}>{session.unmappedRoute ? t.unmapped(session.unmappedRoute.name) : t.empty}</Text>}
            {notice && <View style={styles.notice}>
              <Text accessibilityLiveRegion="polite" style={[typography.body, styles.flex]}>{notice.text}</Text>
              {notice.beforeEnd && <Pressable accessibilityRole="button" onPress={() => { setNotice(null); session.movePoint(count - 1, count - 2); }} style={styles.cancel}><Text style={typography.heading}>{t.beforeEnd}</Text></Pressable>}
            </View>}
            <RoutePointList rows={rows} onDragging={setDragging} onOpen={index => setOpen({kind: 'point', index})}
              onMove={(from, to) => { setNotice(null); session.movePoint(from, to); }} onRemove={index => { setNotice(null); session.removePoint(index); }} />
            {count === 1 && <Text style={styles.message}>{t.addEnd}</Text>}
            {equal && <InlineStatus kind="error" message={t.equal(equal[0] + 1, equal[1] + 1)} />}
            {draft.routeId && <Text style={typography.caption}>{t.linked}</Text>}
            {count > 0 && <Button title={t.startOver} variant="ghost" icon="delete-outline" onPress={confirmStartOver} />}
          </>}
        </ScrollView>
        {!proposal && count >= 2 && <View style={styles.footer}>
          {status.kind === 'error' ? <>
            <InlineStatus kind="error" message={status.message} />
            <Button title={t.retry} variant="secondary" icon="refresh" onPress={() => void session.calculate()} />
          </> : pending ? <View style={styles.pending}><ActivityIndicator size="small" color={colors.primary} /><Text accessibilityLiveRegion="polite" style={typography.body}>{t.calculating}</Text></View> : null}
          {values.length > 0 && <Pressable testID="route-figures" accessibilityRole="button" accessibilityLabel={t.figures(values.join(', '))} accessibilityState={{disabled: !current}} disabled={!current}
            onPress={() => setOpen({kind: 'about'})} style={({pressed}) => [styles.figures, !current && styles.pale, pressed && styles.pressed]}>
            {values.map(value => <Text key={value} style={typography.metric}>{value}</Text>)}
            <View style={styles.estimate}><Text style={typography.caption}>{t.estimate}</Text><Icon name="information-outline" size={18} /></View>
          </Pressable>}
          {/* A line whose parts do not add up cannot be prepared; say so instead of a button that never works. */}
          {current && !session.selectedRoute && <InlineStatus kind="error" message={strings.errors.invalidResponse} />}
          <Button title={t.next} disabled={session.selectedRoute === null} onPress={onNext} />
        </View>}
      </View>
    </View>
    {searching && <PlaceSearch search={search} full={replacing < 0 && count >= 10} replacing={replacing >= 0 ? name(replacing) : null} onClose={() => { setReplacingId(null); closeSearch(); }}
      onPickOnMap={replacing >= 0 ? closeSearch : undefined} onChoose={(place: PlaceCandidate) => choose({latitude: place.latitude, longitude: place.longitude}, labelFromPlace(place))}
      onLocate={point => choose(point, {name: placeStrings.myLocationLabel, kind: 'my_location', source: 'device'})} />}
    {active && open?.kind === 'point' && <PointSheet session={session} index={open.index} name={name(open.index)} onClose={() => { setNotice(null); setOpen(null); }}
      onAgain={() => put(points[open.index]!.point, points[open.index]!.label)} onReplace={() => { setReplacingId(points[open.index]!.id); setOpen({kind: 'search'}); }} />}
    {active && open?.kind === 'line' && <LineTapSheet options={open.options} name={name} onClose={() => setOpen(null)} onEnd={() => put(open.point)}
      onInsert={index => changed(session.insertPoint(index, open.point))} />}
    {active && open?.kind === 'stops' && <StopsSheet session={session} onClose={() => setOpen(null)} />}
    {active && open?.kind === 'about' && <AboutRouteSheet session={session} name={name} onClose={() => setOpen(null)} />}
  </View>;
}

function Tool({icon, label, text, onPress}: {icon: IconName; label: string; text?: string; onPress: () => void}) {
  return <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={({pressed}) => [styles.tool, elevation.floating, pressed && styles.pressed]}>
    <Icon name={icon} size={21} />{text && <Text style={typography.heading} maxFontSizeMultiplier={1.4}>{text}</Text>}
  </Pressable>;
}
/** How far the rounded panel covers the bottom of the map. */
const OVERLAP = 24;
const styles = StyleSheet.create({
  screen: {flex: 1, backgroundColor: colors.canvas}, flex: {flex: 1}, pressed: {opacity: 0.75},
  map: {flex: 1, minHeight: 180, backgroundColor: colors.mint},
  top: {position: 'absolute', top: spacing.md, left: spacing.md, right: spacing.md, flexDirection: 'row', alignItems: 'center', gap: spacing.sm},
  round: {width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surface},
  field: {flex: 1, minHeight: 48, borderRadius: radii.card, flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingHorizontal: spacing.lg, backgroundColor: colors.surface},
  placeholder: {color: colors.muted}, cancel: {minHeight: 48, justifyContent: 'center'},
  tools: {position: 'absolute', right: spacing.md, bottom: OVERLAP + spacing.md, alignItems: 'flex-end', gap: spacing.sm},
  tool: {minWidth: 48, minHeight: 48, paddingHorizontal: spacing.md, borderRadius: radii.pill, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, backgroundColor: colors.surface},
  credit: {position: 'absolute', left: spacing.md, bottom: OVERLAP + spacing.xl, fontSize: 11, lineHeight: 15, color: colors.text, backgroundColor: 'rgba(255,255,255,0.8)', paddingHorizontal: 6, borderRadius: 6, overflow: 'hidden'},
  panel: {marginTop: -OVERLAP, borderTopLeftRadius: radii.hero, borderTopRightRadius: radii.hero, backgroundColor: colors.surface, paddingTop: spacing.lg},
  content: {paddingHorizontal: spacing.lg, gap: spacing.sm}, message: {...typography.body, paddingVertical: spacing.sm},
  notice: {flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: spacing.md, paddingHorizontal: spacing.md, borderRadius: radii.control, backgroundColor: colors.soft, minHeight: 48},
  footer: {paddingHorizontal: spacing.lg, paddingTop: spacing.sm, gap: spacing.sm},
  pending: {flexDirection: 'row', alignItems: 'center', gap: spacing.sm},
  figures: {flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', columnGap: spacing.md, minHeight: 48}, pale: {opacity: 0.4},
  estimate: {flexDirection: 'row', alignItems: 'center', gap: spacing.xs},
  poiPin: {width: 26, height: 26, borderRadius: 13, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surface, borderWidth: 2, borderColor: colors.leaf},
  poiPinActive: {backgroundColor: colors.amber, borderColor: colors.surface},
});
