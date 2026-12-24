import { sourceFromPlanner } from '../hike/start-sources';
import type { HikeSource } from '@walkie/shared';
import { useEffect, useMemo, useRef, useState } from 'react';
import { placeSearchFocus } from '@walkie/shared';
import { useOptionalHikerProfile } from '../profile/HikerProfileProvider';
import { ActivityIndicator, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View, useWindowDimensions } from 'react-native';
import MapView, { Marker, Polyline, type Region } from 'react-native-maps';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { formatSlovenianNumber, labelFromPlace, type GeoPoint, type PlaceCandidate, type PointLabel } from '@walkie/shared';
import { PlaceSearch } from '../components/PlaceSearch';
import { usePlaceSearch } from '../use-place-search';
import { Button, Disclosure, ForestHeader, Icon, InlineStatus } from '../components/ui';
import { EndPin, StartPin } from '../components/MapPins';
import { colors, elevation, radii, spacing, typography } from '../theme';
import { createStrings, homeStrings, placeStrings, poiLabels, strings } from '../strings';
import { publishedRouteSummary } from '../home-routes';
import { HikingResults } from '../components/HikingResults';
import { mapCoordinates, mapSelectionHint } from '../planning';
import type { PlanningSession } from '../use-planning-session';
import { PlannerSaveCard } from '../saved/PlannerSaveCard';
import type { PlannerSave } from '../saved/use-planner-save';

const INITIAL_CENTRE = {latitude: 46.15, longitude: 14.8};
export function PlannerScreen({session, active, onPrepare, onView3D, suspendMap = false, draftPoints = 0, onResumeDraft, onStartHike, save}: {
  /** UI1: saves the shown calculation in "Moje poti". */
  save?: PlannerSave;
  // F7: start a hike on exactly the calculated route (no recalculation).
  onStartHike?: (source: HikeSource | null) => void;
  session: PlanningSession; active: boolean; suspendMap?: boolean; onPrepare: () => void; onView3D: () => void;
  /** Points of the unfinished "Ustvari svojo pot" draft. The button opens that draft, or a new one (UI4: Home no longer has it). */
  draftPoints?: number; onResumeDraft?: () => void;
}) {
  const {manualPlanningRoute, selectedRoute, start, end, target, date, loading, plan, error, planRevision,
    parsed, dateInvalid, setTarget, setDate, invalidate, loadPlan, stale, setPoint, revert, startLabel, endLabel} = session;
  const [ready, setReady] = useState(false);
  const [layoutReady, setLayoutReady] = useState(false);
  useEffect(() => { if (!active) setLayoutReady(false); }, [active]);
  const map = useRef<MapView>(null);
  const viewport0 = useRef<Region>({...INITIAL_CENTRE, latitudeDelta: 1.6, longitudeDelta: 2.5});
  // F5P D7: the home region biases search only while the map is still untouched.
  const homeRegion = useOptionalHikerProfile()?.profile?.homeRegion ?? null;
  // F5S: search fills the selected point (start, then finish) exactly like a map tap. It never calculates and never clears the plan.
  const search = usePlaceSearch({focus: () => placeSearchFocus({latitude: viewport0.current.latitude, longitude: viewport0.current.longitude}, INITIAL_CENTRE, homeRegion)});
  const [notice, setNotice] = useState<string | null>(null);
  const roleOptions = [{key: 'start' as const, label: placeStrings.roles.start}, {key: 'end' as const, label: placeStrings.roles.end}];
  function choose(point: GeoPoint, label: PointLabel) {
    setPoint(target, point, label); setNotice(placeStrings.added(label.name)); search.reset();
    map.current?.animateToRegion({...point, latitudeDelta: 0.06, longitudeDelta: 0.06}, 400);
  }
  const needsFit = useRef(false);
  const viewport = viewport0;
  useEffect(() => { if (suspendMap) setReady(false); }, [suspendMap]);
  const insets = useSafeAreaInsets();
  const {height} = useWindowDimensions();
  const coordinates = useMemo(() => plan ? mapCoordinates(plan.route.geometry) : [], [plan]);
  function fitRoute() {
    if (!active || !ready || !layoutReady || !map.current) { needsFit.current = true; return; }
    if (coordinates.length) map.current.fitToCoordinates(coordinates, {
      edgePadding: {top: 70, right: 50, bottom: 50, left: 50}, animated: true,
    });
  }
  useEffect(() => { needsFit.current = true; }, [coordinates, selectedRoute]);
  useEffect(() => {
    if (!active || !ready || !layoutReady || !map.current || !needsFit.current) return;
    if (coordinates.length) fitRoute();
    else if (selectedRoute?.preset) map.current?.fitToCoordinates([selectedRoute.preset.start, selectedRoute.preset.end], {
      edgePadding: {top: 70, right: 50, bottom: 50, left: 50}, animated: true,
    });
    needsFit.current = false;
  }, [coordinates, ready, layoutReady, active, selectedRoute]);
  const pointLabel = (point: GeoPoint | null) => point
    ? `${formatSlovenianNumber(point.latitude, 5)}; ${formatSlovenianNumber(point.longitude, 5)}` : strings.notSelected;
  const endpoints = [
    {key: 'start' as const, point: start, label: strings.start, idle: strings.selectStart, active: strings.selectingStart},
    {key: 'end' as const, point: end, label: strings.end, idle: strings.selectEnd, active: strings.selectingEnd},
  ];
  const planButton = <Button title={loading ? strings.planning : strings.plan} disabled={!parsed.success} busy={loading}
    variant={plan && !stale ? 'secondary' : 'primary'} icon={plan && !stale ? 'refresh' : 'map-marker-path'} onPress={loadPlan} />;
  const staleNotice = stale && !loading ? <>
    <InlineStatus message={placeStrings.plannerStale} />
    <Button title={placeStrings.plannerRevert} variant="secondary" icon="undo" onPress={revert} />
  </> : null;
  const coordinateDetails = <Disclosure title="Koordinate izbire">
    <Text style={styles.coordinates}>{strings.start}: {pointLabel(start)}</Text>
    <Text style={styles.coordinates}>{strings.end}: {pointLabel(end)}</Text>
  </Disclosure>;
  const scrollPadding = {paddingBottom: insets.bottom + spacing.xxl};
  return (
    <ScrollView contentContainerStyle={[styles.container, scrollPadding]} keyboardShouldPersistTaps="handled"
      contentInsetAdjustmentBehavior="never" automaticallyAdjustKeyboardInsets>
    <View style={styles.overscroll} />
    <ForestHeader style={styles.header}>
      <View style={styles.brandRow}>
        <View style={styles.brand}>
          <Icon name="terrain" size={36} color={colors.onForest} />
          <Text style={styles.wordmark}>Walkie</Text>
        </View>
        <View style={[styles.datePill, dateInvalid && styles.datePillInvalid]}>
          <Icon name="calendar-blank-outline" size={20} color={colors.onForest} />
          <View>
            <Text style={styles.dateLabel}>{strings.date}</Text>
            <TextInput accessibilityLabel={strings.dateLabel} accessibilityHint={strings.dateHint} value={date}
              autoCapitalize="none" autoCorrect={false} maxLength={10} placeholder="LLLL-MM-DD"
              placeholderTextColor={colors.onForestMuted} selectionColor={colors.onForest}
              keyboardType={Platform.OS === 'ios' ? 'numbers-and-punctuation' : 'default'}
              onChangeText={value => { invalidate(false); setDate(value); }} style={styles.dateInput} />
          </View>
        </View>
      </View>
      <Text accessibilityRole="header" style={styles.title}>{strings.title}</Text>
    </ForestHeader>
    <View style={styles.body}>
      <View accessibilityRole="radiogroup" style={[styles.endpoints, elevation.floating]}>
        {endpoints.map((endpoint, index) => {
          const selected = target === endpoint.key;
          return <Pressable key={endpoint.key} accessibilityRole="button" accessibilityLabel={selected ? endpoint.active : endpoint.idle}
            accessibilityState={{selected}} accessibilityValue={{text: endpoint.point ? strings.selected : strings.notSelected}}
            onPress={() => setTarget(endpoint.key)}
            style={[styles.endpoint, index > 0 && styles.endpointDivided, selected && styles.endpointSelected]}>
            {endpoint.key === 'start' ? <StartPin /> : <EndPin />}
            <View style={styles.endpointText}>
              <Text style={typography.overline}>{endpoint.label}</Text>
              <Text style={[styles.endpointValue, !endpoint.point && styles.endpointPending]}>
                {endpoint.point ? (endpoint.key === 'start' ? startLabel : endLabel)?.name ?? strings.selected : strings.notSelected}
              </Text>
            </View>
            {endpoint.point && <Icon name="check-circle" size={18} color={colors.leaf} />}
          </Pressable>;
        })}
      </View>
      <View style={[styles.presetNotice]}>
        <PlaceSearch search={search} roles={roleOptions} role={target} onRole={setTarget} onChoose={(place: PlaceCandidate) => choose({latitude: place.latitude, longitude: place.longitude}, labelFromPlace(place))}
          onLocate={point => choose(point, {name: placeStrings.myLocationLabel, kind: 'my_location', source: 'device'})} notice={notice} />
      </View>
      {onResumeDraft && <Button title={draftPoints > 0 ? createStrings.resumeDraft(draftPoints) : createStrings.entry} variant="secondary" icon="map-marker-path" onPress={onResumeDraft} />}
      {manualPlanningRoute && <View style={styles.presetNotice}>
        <Text style={typography.heading}>Ročno načrtovanje: {manualPlanningRoute.name}</Text>
        <InlineStatus message="Za ta predlog ni preverjenih koordinat. Izberi točki na zemljevidu. Prikazan je obstoječi načrt med prej izbranima točkama, ne pot na ta cilj. Spremeni točki za nov izračun." />
      </View>}
      {selectedRoute && <View style={styles.presetNotice}>
        <Text style={typography.overline}>Objavljen opis iz kataloga</Text>
        <Text style={typography.heading}>{selectedRoute.name}</Text>
        <Text style={typography.caption}>{selectedRoute.itinerary}</Text>
        <Text style={typography.caption}>{publishedRouteSummary(selectedRoute)}</Text>
        <Text style={typography.caption}>Vir: {selectedRoute.source.name}</Text>
        <InlineStatus message={selectedRoute.preset ? homeStrings.presetHint : homeStrings.noPreset} />
      </View>}
      <View style={[styles.mapFrame, elevation.card]}>
        <View style={styles.mapClip}>
          {!suspendMap && <MapView ref={map} style={{height: Math.round(Math.min(440, Math.max(280, height * 0.42)))}} accessibilityLabel={strings.map}
            initialRegion={viewport.current}
            onRegionChangeComplete={region => { viewport.current = region; }}
            onMapReady={() => setReady(true)}
            onLayout={event => setLayoutReady(active && event.nativeEvent.layout.width > 0 && event.nativeEvent.layout.height > 0)}
            onPress={event => { setNotice(null); setPoint(target, event.nativeEvent.coordinate); }}>
            {start && <Marker coordinate={start} title={strings.start} pinColor="green" anchor={{x: 0.5, y: 0.5}}><StartPin /></Marker>}
            {end && <Marker coordinate={end} title={strings.end} pinColor="red" anchor={{x: 0.5, y: 0.5}}><EndPin /></Marker>}
            {plan?.pointsOfInterest.items.map(poi => <Marker key={poi.id} coordinate={poi} title={poi.name} description={poiLabels[poi.type]} pinColor="purple" />)}
            {coordinates.length > 0 && <Polyline coordinates={coordinates} strokeColor={stale ? colors.muted : colors.route} lineDashPattern={stale ? [8, 8] : undefined} strokeWidth={5} lineCap="round" lineJoin="round" />}
          </MapView>}
          <View pointerEvents="none" style={styles.mapTop}>
            {loading ? <View style={[styles.mapChip, elevation.floating]}>
              <ActivityIndicator size="small" color={colors.onForest} accessibilityLabel={strings.loading} />
              <Text style={styles.mapChipText}>{strings.planning}</Text>
            </View> : <View style={[styles.mapChip, elevation.floating]}>
              <Icon name="gesture-tap" size={18} color={colors.onForest} />
              <Text accessibilityLiveRegion="polite" style={styles.mapChipText}>{mapSelectionHint(target, start, end)}</Text>
            </View>}
          </View>
          {plan && <Pressable accessibilityRole="button" accessibilityLabel={strings.fit} onPress={fitRoute}
            style={({pressed}) => [styles.fab, elevation.floating, pressed && styles.pressed]}>
            <Icon name="fit-to-screen-outline" size={24} color={colors.forest} />
          </Pressable>}
        </View>
      </View>
      {!parsed.success && ((start !== null && end !== null) || dateInvalid) && <InlineStatus message={strings.validation} />}
      {error && <InlineStatus kind="error" message={error} />}
      {staleNotice}
      {plan && !stale ? <HikingResults key={`results-${planRevision}`} plan={plan} pace={session.schedule.state.pace} onPrepare={() => onPrepare()}>
        <Button title="Ogled v 3D" icon="terrain" variant="primary" onPress={onView3D} />
        {onStartHike && <Button title="Začni pohod" icon="play" onPress={() => onStartHike(sourceFromPlanner(session, session.selectedRoute?.name ?? 'Moj pohod'))} />}
        {save && <PlannerSaveCard save={save} />}
        {planButton}{coordinateDetails}
      </HikingResults> : <>
        {planButton}
        {!loading && !error && <View style={styles.empty}>
          <Icon name="hiking" size={22} color={colors.leaf} />
          <Text style={styles.emptyText}>{strings.empty}</Text>
        </View>}
        {coordinateDetails}
      </>}
    </View>
    </ScrollView>
  );
}
const styles = StyleSheet.create({
  container: {flexGrow: 1, backgroundColor: colors.canvas},
  // Keeps the pull-down bounce forest green instead of exposing the canvas above the header.
  overscroll: {position: 'absolute', top: -600, left: 0, right: 0, height: 600, backgroundColor: colors.forest},
  header: {paddingHorizontal: 20, paddingTop: spacing.sm, paddingBottom: 56, gap: spacing.lg,
    borderBottomLeftRadius: 28, borderBottomRightRadius: 28},
  brandRow: {flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: spacing.md},
  brand: {flexDirection: 'row', alignItems: 'center', gap: spacing.sm},
  wordmark: {fontSize: 30, lineHeight: 36, fontWeight: '800', letterSpacing: -0.8, color: colors.onForest},
  datePill: {flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingLeft: spacing.md, paddingRight: spacing.lg,
    paddingVertical: 6, borderRadius: 18, backgroundColor: colors.glass, borderWidth: 1, borderColor: colors.glassLine},
  datePillInvalid: {borderColor: '#ffb4a9', backgroundColor: 'rgba(152,33,33,0.35)'},
  dateLabel: {fontSize: 11, lineHeight: 14, fontWeight: '600', color: colors.onForestMuted},
  dateInput: {minWidth: 96, minHeight: 26, padding: 0, fontSize: 16, lineHeight: 21, fontWeight: '700',
    color: colors.onForest, fontVariant: ['tabular-nums']},
  title: {...typography.display, color: colors.onForest},
  body: {paddingHorizontal: spacing.lg, gap: spacing.lg},
  endpoints: {marginTop: -40, flexDirection: 'row', flexWrap: 'wrap', backgroundColor: colors.surface,
    borderRadius: radii.card, padding: spacing.xs, gap: spacing.xs},
  endpoint: {flexBasis: 130, flexGrow: 1, minHeight: 48, minWidth: 48, flexDirection: 'row', alignItems: 'center', gap: spacing.sm,
    paddingHorizontal: spacing.md, paddingVertical: 10, borderRadius: radii.card - spacing.xs,
    borderWidth: 1.5, borderColor: 'transparent'},
  endpointDivided: {},
  endpointSelected: {backgroundColor: colors.soft, borderColor: colors.leaf},
  endpointText: {flex: 1, gap: 1},
  endpointValue: {...typography.heading, fontSize: 15, lineHeight: 20},
  endpointPending: {color: colors.muted, fontWeight: '500'},
  mapFrame: {borderRadius: radii.hero, backgroundColor: colors.surface},
  mapClip: {borderRadius: radii.hero, overflow: 'hidden', borderWidth: 3, borderColor: colors.surface},
  mapTop: {position: 'absolute', top: spacing.md, left: spacing.md, right: spacing.md, alignItems: 'center'},
  mapChip: {flexDirection: 'row', alignItems: 'center', gap: spacing.sm, maxWidth: '100%',
    paddingHorizontal: spacing.md, paddingVertical: spacing.sm, borderRadius: 18, backgroundColor: 'rgba(25,61,41,0.92)'},
  mapChipText: {fontSize: 13, lineHeight: 18, fontWeight: '600', color: colors.onForest, flexShrink: 1},
  fab: {position: 'absolute', right: spacing.md, bottom: spacing.md, width: 48, height: 48, borderRadius: 24,
    alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surface},
  pressed: {opacity: 0.75},
  empty: {flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.sm, paddingHorizontal: spacing.lg},
  emptyText: {...typography.caption, flexShrink: 1, textAlign: 'center'},
  coordinates: {...typography.caption, fontVariant: ['tabular-nums']},
  presetNotice: {gap: spacing.xs},
});
