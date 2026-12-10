import { sourceFromCreateDraft } from '../hike/start-sources';
import type { HikeSource } from '@walkie/shared';
import { useEffect, useMemo, useRef, useState } from 'react';
import { placeSearchFocus } from '@walkie/shared';
import { useOptionalHikerProfile } from '../profile/HikerProfileProvider';
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View, useWindowDimensions } from 'react-native';
import MapView, { Marker, Polyline, type Region } from 'react-native-maps';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ROUTE_FIGURE_LABELS, formatHikingDistance, formatHikingDuration, formatSlovenianNumber, labelFromPlace, routeFigures, type PlaceCandidate, type PointLabel } from '@walkie/shared';
import { PlaceSearch } from '../components/PlaceSearch';
import { usePlaceSearch } from '../use-place-search';
import { PreparationPanel } from '../PreparationPanel';
import { Button, ForestHeader, Icon, InlineStatus } from '../components/ui';
import { EndPin, StartPin, ViaPin } from '../components/MapPins';
import { colors, elevation, radii, spacing, typography } from '../theme';
import { createStrings as t, placeStrings, poiCategoryLabels, stopStrings, strings } from '../strings';
import { mapCoordinates } from '../planning';
import { MAX_ROUTE_POINTS, pointRole, type PlaceRole, stopLabel, totalBreakMinutes } from '../route-draft';
import { BreakStepper, RouteStopsPanel, poiIcons } from '../components/RouteStopsPanel';
import type { RouteDraftSession } from '../use-route-draft';
import type { PlansStore } from '../saved/PlansStoreProvider';

const INITIAL_CENTRE = {latitude: 46.15, longitude: 14.8};
export function pointLabel(index: number, count: number) {
  const role = pointRole(index, count);
  return role === 'start' ? t.start : role === 'end' ? t.end : t.via(index);
}
const roleOptions = (Object.keys(placeStrings.roles) as PlaceRole[]).map(key => ({key, label: placeStrings.roles[key]}));

// F3 standalone "Ustvari svojo pot". All routing and persistence logic lives in
// useRouteDraft / route-draft; this component only renders and dispatches commands.
export function CreateRouteScreen({session, store, active, suspendMap = false, onView3D, onStartHike}: {
  session: RouteDraftSession; store: PlansStore; active: boolean; suspendMap?: boolean; onView3D: () => void;
  // F7: start a hike on the calculated route; the plan need not be saved.
  onStartHike?: (source: HikeSource | null) => void;
}) {
  const {draft, status, saveState, result, stale, loading} = session;
  const insets = useSafeAreaInsets();
  const {height} = useWindowDimensions();
  const map = useRef<MapView>(null);
  const viewport = useRef<Region>({...INITIAL_CENTRE, latitudeDelta: 1.6, longitudeDelta: 2.5});
  // F5P D7: the home region biases search only while the map is still untouched.
  const homeRegion = useOptionalHikerProfile()?.profile?.homeRegion ?? null;
  const [ready, setReady] = useState(false);
  const [name, setName] = useState(draft.origin?.name ?? t.defaultName);
  useEffect(() => { setName(draft.origin?.name ?? t.defaultName); }, [draft.origin?.id]);
  // F5S: search only offers places; choosing one is an explicit edit of the points and never calculates or saves.
  const search = usePlaceSearch({focus: () => placeSearchFocus({latitude: viewport.current.latitude, longitude: viewport.current.longitude}, INITIAL_CENTRE, homeRegion)});
  const [role, setRole] = useState<PlaceRole>('auto');
  const [replaceIndex, setReplaceIndex] = useState<number | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  function choose(point: {latitude: number; longitude: number}, label: PointLabel) {
    const done = replaceIndex !== null ? session.replacePlace(replaceIndex, point, label) : session.addPlace(point, label, role);
    setNotice(done ? placeStrings.added(label.name) : placeStrings.limit);
    if (!done) return;
    setReplaceIndex(null); search.reset();
    // Looking at the new point never changes the draft.
    map.current?.animateToRegion({latitude: point.latitude, longitude: point.longitude, latitudeDelta: 0.06, longitudeDelta: 0.06}, 400);
  }
  const chooseResult = (place: PlaceCandidate) => choose({latitude: place.latitude, longitude: place.longitude}, labelFromPlace(place));
  const chooseLocation = (point: {latitude: number; longitude: number}) => choose(point, {name: placeStrings.myLocationLabel, kind: 'my_location', source: 'device'});
  useEffect(() => { if (replaceIndex !== null && replaceIndex >= draft.points.length) setReplaceIndex(null); }, [replaceIndex, draft.points.length]);
  const showMap = active && !suspendMap;
  useEffect(() => { if (!showMap) setReady(false); }, [showMap]);

  // The line shown is the last calculation; when stale it is drawn muted and dashed.
  const shown = draft.calculated;
  const coordinates = useMemo(() => shown ? mapCoordinates(shown.plan.route.geometry) : [], [shown]);
  // F4: a ready stop proposal is drawn as a dashed alternative next to the accepted line.
  const proposal = session.proposal;
  const proposed = proposal?.kind === 'ready' ? proposal.calculated : null;
  const proposedCoordinates = useMemo(() => proposed ? mapCoordinates(proposed.plan.route.geometry) : [], [proposed]);
  const candidates = session.candidates;
  const fitted = useRef<object | null>(null);
  useEffect(() => {
    const target = proposed ?? shown;
    if (!showMap || !ready || !map.current || !target || fitted.current === target) return;
    fitted.current = target;
    map.current.fitToCoordinates(target === proposed ? proposedCoordinates : coordinates, {edgePadding: {top: 70, right: 50, bottom: 50, left: 50}, animated: true});
  }, [showMap, ready, shown, proposed, coordinates, proposedCoordinates]);

  const count = draft.points.length;
  const hint = count >= MAX_ROUTE_POINTS ? t.full : count === 0 ? t.tapStart : count === 1 ? t.tapEnd : t.tapVia;
  const duplicate = count >= 2 && !session.request;
  const route = result?.plan.route;
  const saveDisabled = !result || loading || !store.ready || store.busy || saveState.kind === 'saving' || !name.trim();

  function confirmClear() {
    Alert.alert(t.clearTitle, t.clearBody, [{text: t.cancel, style: 'cancel'},
      {text: t.confirmClear, style: 'destructive', onPress: session.clear}]);
  }
  function confirmNew() {
    Alert.alert(t.newPlanTitle, t.newPlanBody, [{text: t.cancel, style: 'cancel'},
      {text: t.newPlan, style: 'destructive', onPress: session.reset}]);
  }
  return <ScrollView contentContainerStyle={[styles.container, {paddingBottom: insets.bottom + spacing.xxl}]}
    keyboardShouldPersistTaps="handled" contentInsetAdjustmentBehavior="never" automaticallyAdjustKeyboardInsets>
    <View style={styles.overscroll} />
    <ForestHeader style={styles.header}>
      <Text accessibilityRole="header" style={styles.title}>{t.title}</Text>
      <Text style={styles.intro}>{t.intro}</Text>
    </ForestHeader>
    <View style={styles.body}>
      {draft.origin && <InlineStatus icon="pencil-outline" message={t.editing(draft.origin.name, draft.origin.revision)} />}
      <View style={[styles.card, elevation.card]}>
        <PlaceSearch search={search} roles={roleOptions} role={role} onRole={setRole} onChoose={chooseResult} onLocate={chooseLocation}
          notice={notice} full={count >= MAX_ROUTE_POINTS && replaceIndex === null}
          banner={replaceIndex !== null && draft.points[replaceIndex] ? placeStrings.replacing(draft.points[replaceIndex]!.label?.name ?? pointLabel(replaceIndex, count)) : null}
          onCancelBanner={() => setReplaceIndex(null)} />
      </View>
      <View style={[styles.mapFrame, elevation.card]}>
        <View style={styles.mapClip}>
          {showMap ? <MapView ref={map} style={{height: Math.round(Math.min(420, Math.max(260, height * 0.4)))}}
            accessibilityLabel={t.map} initialRegion={viewport.current}
            onRegionChangeComplete={region => { viewport.current = region; }}
            onMapReady={() => setReady(true)}
            onPress={event => { setNotice(null); session.addPoint(event.nativeEvent.coordinate); }}>
            {draft.points.map((entry, index) => {
              const role = pointRole(index, count);
              return <Marker key={entry.id} coordinate={entry.point} title={entry.label?.name ?? pointLabel(index, count)} anchor={{x: 0.5, y: 0.5}}>
                {role === 'start' ? <StartPin /> : role === 'end' ? <EndPin /> : <ViaPin number={index} />}
              </Marker>;
            })}
            {coordinates.length > 0 && <Polyline coordinates={coordinates} strokeWidth={5} lineCap="round" lineJoin="round"
              strokeColor={stale ? colors.muted : colors.route} lineDashPattern={stale ? [8, 8] : undefined} />}
            {proposedCoordinates.length > 0 && <Polyline testID="proposal-line" coordinates={proposedCoordinates} strokeWidth={4}
              lineCap="round" lineJoin="round" strokeColor={colors.amber} lineDashPattern={[10, 6]} />}
            {candidates.map(poi => <Marker key={poi.id} testID="poi-marker" coordinate={poi} anchor={{x: 0.5, y: 0.5}} tracksViewChanges={false}
              title={poi.name ?? stopStrings.unnamed} description={`${poiCategoryLabels[poi.category]} · © OpenStreetMap`}>
              <View style={[styles.poiPin, proposal?.poi.id === poi.id && styles.poiPinActive]}>
                <Icon name={poiIcons[poi.category]} size={14} color={proposal?.poi.id === poi.id ? colors.onForest : colors.primary} />
              </View>
            </Marker>)}
          </MapView> : <View style={{height: Math.round(Math.min(420, Math.max(260, height * 0.4)))}} />}
          <View pointerEvents="none" style={styles.mapTop}>
            <View style={[styles.mapChip, elevation.floating]}>
              {loading ? <ActivityIndicator size="small" color={colors.onForest} accessibilityLabel={t.calculating} />
                : <Icon name="gesture-tap" size={18} color={colors.onForest} />}
              <Text accessibilityLiveRegion="polite" style={styles.mapChipText}>{loading ? t.calculating : hint}</Text>
            </View>
          </View>
        </View>
      </View>

      {count === 0 ? <View style={styles.empty}>
        <Icon name="map-marker-plus-outline" size={22} color={colors.leaf} />
        <Text style={styles.emptyText}>{t.empty}</Text>
      </View> : <View style={[styles.card, elevation.card]}>
        <Text accessibilityRole="header" style={typography.heading}>{t.points}</Text>
        {draft.points.map((entry, index) => {
          const label = pointLabel(index, count);
          const via = pointRole(index, count) === 'via';
          const stop = draft.stops.find(value => value.pointId === entry.id);
          return <View key={entry.id} style={styles.pointRow}>
            {pointRole(index, count) === 'start' ? <StartPin /> : pointRole(index, count) === 'end' ? <EndPin /> : <ViaPin number={index} />}
            <View style={styles.pointText}>
              <Text style={styles.pointLabel}>{label}</Text>
              {entry.label && <Text style={styles.stopName} testID="point-label">{entry.label.name}</Text>}
              {stop?.poi && via && <Text style={styles.stopName}>
                {stopStrings.stop}: {stopLabel(stop, index)}
                {stop.poi.snapOffsetMeters != null && stop.poi.snapOffsetMeters > 30 ? ` (${stopStrings.stopFar})` : ''}
              </Text>}
              <Text style={styles.coordinates}>
                {formatSlovenianNumber(entry.point.latitude, 5)}; {formatSlovenianNumber(entry.point.longitude, 5)}
              </Text>
              {via && <BreakStepper label={label} minutes={stop?.breakMinutes ?? 0} onChange={value => session.setBreak(entry.id, value)} />}
            </View>
            <RowButton icon="swap-horizontal" label={placeStrings.change(entry.label?.name ?? label)} disabled={loading} onPress={() => { setReplaceIndex(index); setNotice(null); }} />
            <RowButton icon="arrow-up" label={t.moveUp(label)} disabled={index === 0 || loading} onPress={() => session.movePoint(index, -1)} />
            <RowButton icon="arrow-down" label={t.moveDown(label)} disabled={index === count - 1 || loading} onPress={() => session.movePoint(index, 1)} />
            <RowButton icon="close" label={t.remove(label)} disabled={loading} onPress={() => session.removePoint(index)} />
          </View>;
        })}
        <Button title={t.clear} variant="ghost" icon="delete-outline" disabled={loading} onPress={confirmClear} />
      </View>}

      {count === 1 && <InlineStatus message={t.needTwo} />}
      {duplicate && <InlineStatus kind="error" message={t.duplicate} />}
      {stale && !loading && <InlineStatus message={t.stale} />}
      {stale && !loading && <Button title={t.revert} variant="secondary" icon="undo" onPress={session.revert} />}
      {status.kind === 'error' && <InlineStatus kind="error" message={status.message} />}
      {status.kind === 'cancelled' && <InlineStatus message={t.cancelled} />}
      {loading ? <Button title={t.cancelCalculation} variant="secondary" icon="close-circle-outline" onPress={session.cancel} />
        : !result && <Button title={status.kind === 'error' ? t.retry : draft.calculated ? t.recalculate : t.calculate}
          icon={status.kind === 'error' ? 'refresh' : 'map-marker-path'} disabled={!session.request}
          onPress={() => void session.calculate()} />}

      {route && <View style={[styles.card, elevation.card]}>
        <Text accessibilityRole="header" style={typography.heading}>{t.summary}</Text>
        <View style={styles.metricRow}>
          <Metric label={strings.distance} value={formatHikingDistance(route.distanceMeters)} />
          <Metric label={ROUTE_FIGURE_LABELS.walkingTime} value={`~ ${formatHikingDuration(routeFigures(route, session.schedule.state.pace).walkingSeconds!)}`} />
          <Metric label={strings.elevation} value={route.elevationGainMeters == null ? strings.unavailable
            : `↑ ${formatSlovenianNumber(route.elevationGainMeters)} m`} />
        </View>
        {route.legs && route.legs.length > 1 && <View style={styles.legs}>
          <Text style={typography.overline}>{t.legs}</Text>
          {route.legs.map((leg, index) => <Text key={index} style={typography.caption}>
            {t.leg(pointLabel(index, route.legs!.length + 1), pointLabel(index + 1, route.legs!.length + 1))}: {formatHikingDistance(leg.distanceMeters)} · ~ {formatHikingDuration(leg.durationSeconds * routeFigures(route, session.schedule.state.pace).factor)}
          </Text>)}
        </View>}
        {totalBreakMinutes(draft) > 0 && <Text style={styles.breaks}>{stopStrings.totalBreaks(totalBreakMinutes(draft))}</Text>}
        <Text style={typography.caption}>{strings.providerTimeCaveat}</Text>
        <Text style={typography.caption}>{strings.providerElevationCaveat}</Text>
        <Text style={typography.caption}>{strings.routing}</Text>
        <Button title={t.view3D} icon="terrain" onPress={onView3D} />
        {onStartHike && <Button title="Začni pohod" icon="play" onPress={() => onStartHike(sourceFromCreateDraft(draft, session.schedule.state, draft.origin?.name ?? t.title))} />}
      </View>}

      <RouteStopsPanel session={session} />

      {session.selectedRoute && <View style={[styles.card, elevation.card]} testID="create-preparation">
        <PreparationPanel route={session.selectedRoute} schedule={session.schedule} active={active} />
      </View>}

      {(draft.calculated || draft.origin) && <View style={[styles.card, elevation.card]}>
        <Text accessibilityRole="header" style={typography.heading}>{t.saveHeading}</Text>
        <TextInput accessibilityLabel={t.name} value={name} maxLength={100} onChangeText={setName} style={styles.input} />
        {!result && <InlineStatus message={t.saveNeedsCurrent} />}
        <Button title={draft.origin ? t.saveChanges : t.save} icon="content-save-outline" disabled={saveDisabled}
          busy={saveState.kind === 'saving'} onPress={() => void session.save(store, name, 'save')} />
        {draft.origin && <Button title={t.saveCopy} variant="secondary" icon="content-copy" disabled={saveDisabled}
          onPress={() => void session.save(store, name, 'copy')} />}
        {saveState.kind === 'saved' && draft.origin && <InlineStatus icon="check-circle-outline" message={t.saved(draft.origin.revision)} />}
        {saveState.kind === 'saved' && <Text style={typography.caption}>{store.status}</Text>}
        {saveState.kind === 'error' && <InlineStatus kind="error" message={saveState.message} />}
      </View>}
      {count > 0 && <Button title={t.newPlan} variant="ghost" icon="file-outline" disabled={loading} onPress={confirmNew} />}
    </View>
  </ScrollView>;
}

function RowButton({icon, label, disabled, onPress}: {icon: 'arrow-up' | 'arrow-down' | 'close' | 'swap-horizontal'; label: string; disabled: boolean; onPress: () => void}) {
  return <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{disabled}} disabled={disabled}
    onPress={onPress} style={({pressed}) => [styles.rowButton, disabled && styles.rowButtonDisabled, pressed && styles.pressed]}>
    <Icon name={icon} size={20} color={disabled ? colors.disabledText : colors.primary} />
  </Pressable>;
}
function Metric({label, value}: {label: string; value: string}) {
  return <View style={styles.metric}>
    <Text style={styles.metricLabel}>{label}</Text>
    <Text style={typography.metric}>{value}</Text>
  </View>;
}
const styles = StyleSheet.create({
  container: {flexGrow: 1, backgroundColor: colors.canvas},
  overscroll: {position: 'absolute', top: -600, left: 0, right: 0, height: 600, backgroundColor: colors.forest},
  header: {paddingHorizontal: 20, paddingTop: spacing.sm, paddingBottom: spacing.xl, gap: spacing.sm,
    borderBottomLeftRadius: 28, borderBottomRightRadius: 28},
  title: {...typography.display, color: colors.onForest},
  intro: {fontSize: 15, lineHeight: 21, color: colors.onForestMuted},
  body: {paddingHorizontal: spacing.lg, paddingTop: spacing.lg, gap: spacing.lg},
  mapFrame: {borderRadius: radii.hero, backgroundColor: colors.surface},
  mapClip: {borderRadius: radii.hero, overflow: 'hidden', borderWidth: 3, borderColor: colors.surface},
  mapTop: {position: 'absolute', top: spacing.md, left: spacing.md, right: spacing.md, alignItems: 'center'},
  mapChip: {flexDirection: 'row', alignItems: 'center', gap: spacing.sm, maxWidth: '100%',
    paddingHorizontal: spacing.md, paddingVertical: spacing.sm, borderRadius: 18, backgroundColor: 'rgba(25,61,41,0.92)'},
  mapChipText: {fontSize: 13, lineHeight: 18, fontWeight: '600', color: colors.onForest, flexShrink: 1},
  empty: {flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.sm, paddingHorizontal: spacing.lg},
  emptyText: {...typography.caption, flexShrink: 1, textAlign: 'center'},
  card: {backgroundColor: colors.surface, borderRadius: radii.card, padding: spacing.md, gap: spacing.sm},
  pointRow: {flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 48},
  pointText: {flex: 1, gap: 1},
  pointLabel: {...typography.heading, fontSize: 15, lineHeight: 20},
  coordinates: {...typography.caption, fontVariant: ['tabular-nums']},
  rowButton: {width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.soft},
  rowButtonDisabled: {opacity: 0.4},
  metricRow: {flexDirection: 'row', gap: spacing.sm},
  metric: {flex: 1, gap: 3, padding: spacing.sm, borderRadius: radii.control, backgroundColor: colors.soft},
  metricLabel: {...typography.overline, fontSize: 10, letterSpacing: 0.7},
  legs: {gap: 2},
  input: {padding: 12, borderWidth: 1, borderColor: colors.divider, borderRadius: radii.control, fontSize: 16, color: colors.text},
  pressed: {opacity: 0.75},
  stopName: {...typography.caption, fontWeight: '700', color: colors.route},
  breaks: {...typography.caption, fontWeight: '700', color: colors.forest},
  poiPin: {width: 26, height: 26, borderRadius: 13, alignItems: 'center', justifyContent: 'center',
    backgroundColor: colors.surface, borderWidth: 2, borderColor: colors.leaf},
  poiPinActive: {backgroundColor: colors.amber, borderColor: colors.surface},
});
