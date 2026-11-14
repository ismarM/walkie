import { useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, ActivityIndicator, BackHandler, Platform, Pressable, ScrollView, StatusBar, StyleSheet, Text, TextInput, View,
  useWindowDimensions } from 'react-native';
import MapView, { Marker, Polyline } from 'react-native-maps';
import { SafeAreaProvider, initialWindowMetrics, useSafeAreaInsets } from 'react-native-safe-area-context';
import { HikePlanRequestSchema, formatSlovenianNumber, type GeoPoint, type HikePlanRequest, type HikePlanResponse } from '@walkie/shared';
import { PlanClientError, requestPlan } from './src/api';
import { Button, Disclosure, ForestHeader, Icon, InlineStatus } from './src/components/ui';
import { EndPin, StartPin } from './src/components/MapPins';
import { colors, elevation, radii, spacing, typography } from './src/theme';
import { homeStrings, poiLabels, strings } from './src/strings';
import { HomeScreen } from './src/screens/HomeScreen';
import { HomeNavigation } from './src/components/HomeNavigation';
import { homeRoutePreset, publishedRouteSummary, type HomeRoute } from './src/home-routes';
import { HikingResults } from './src/components/HikingResults';
import { PreparationPanel } from './src/PreparationPanel';
import { createRequestVersion, localCalendarDate, mapCoordinates, mapSelectionHint } from './src/planning';

// Insets are unknown until native metrics arrive; zero keeps the first frame renderable.
const fallbackMetrics = {frame: {x: 0, y: 0, width: 0, height: 0}, insets: {top: 0, left: 0, right: 0, bottom: 0}};

export default function App() {
  return <SafeAreaProvider initialMetrics={initialWindowMetrics ?? fallbackMetrics}>
    <StatusBar barStyle="light-content" />
    <Walkie />
  </SafeAreaProvider>;
}

function Walkie() {
  const [screen, setScreen] = useState<'home' | 'planner' | 'preparation'>('home');
  const [plannerVisited, setPlannerVisited] = useState(false);
  const [selectedRoute, setSelectedRoute] = useState<HomeRoute | null>(null);
  const [start, setStart] = useState<GeoPoint | null>(null);
  const [end, setEnd] = useState<GeoPoint | null>(null);
  const [target, setTarget] = useState<'start' | 'end'>('start');
  const [date, setDate] = useState(localCalendarDate);
  const [loading, setLoading] = useState(false);
  const [plan, setPlan] = useState<HikePlanResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [plannedHike, setPlannedHike] = useState<HikePlanRequest | null>(null);
  const [planRevision, setPlanRevision] = useState(0);
  const [ready, setReady] = useState(false);
  const map = useRef<MapView>(null);
  const needsFit = useRef(false);
  const version = useRef(createRequestVersion()).current;
  const insets = useSafeAreaInsets();
  const {height} = useWindowDimensions();
  const parsed = HikePlanRequestSchema.safeParse({start, end, date});
  const dateInvalid = !parsed.success && parsed.error.issues.some(issue => issue.path[0] === 'date');
  const coordinates = useMemo(() => plan ? mapCoordinates(plan.route.geometry) : [], [plan]);
  function fitRoute() {
    if (ready && coordinates.length) map.current?.fitToCoordinates(coordinates, {
      edgePadding: {top: 70, right: 50, bottom: 50, left: 50}, animated: true,
    });
  }
  useEffect(() => { needsFit.current = true; }, [coordinates, ready, selectedRoute]);
  useEffect(() => {
    if (screen !== 'planner' || !ready || !needsFit.current) return;
    if (coordinates.length) fitRoute();
    else if (selectedRoute?.preset) map.current?.fitToCoordinates([selectedRoute.preset.start, selectedRoute.preset.end], {
      edgePadding: {top: 70, right: 50, bottom: 50, left: 50}, animated: true,
    });
    needsFit.current = false;
  }, [coordinates, ready, screen, selectedRoute]);
  useEffect(() => () => { version.next(); }, [version]);
  useEffect(() => {
    if (screen === 'home') return;
    const back = BackHandler.addEventListener('hardwareBackPress', () => {navigate(screen === 'preparation' ? 'planner' : 'home');return true;});
    return () => back.remove();
  }, [screen]);
  function navigate(next: 'home' | 'planner' | 'preparation') {
    if (next === 'planner') setPlannerVisited(true);
    setScreen(next);
    AccessibilityInfo.announceForAccessibility(next === 'home' ? homeStrings.home : next === 'planner' ? 'Načrt poti' : 'Priprava na pohod');
  }
  function invalidate(clearPreset = true) {
    if (clearPreset) setSelectedRoute(null);
    setScreen('planner');
    setPlanRevision(value => value + 1); setPlannedHike(null);
    version.next(); setPlan(null); setError(null); setLoading(false);
  }
  function selectRoute(route: HomeRoute) {
    // Selecting a different itinerary is an input edit. Mere navigation never invalidates.
    const preset = homeRoutePreset(route, localCalendarDate());
    invalidate();
    setStart(preset?.start ?? null); setEnd(preset?.end ?? null); setTarget('start');
    setSelectedRoute(route);
    navigate('planner');
  }
  async function loadPlan() {
    if (!parsed.success || loading) return;
    const current = version.next();
    setPlanRevision(value => value + 1); setPlannedHike(null);
    setLoading(true); setError(null); setPlan(null);
    try {
      const url = process.env.EXPO_PUBLIC_API_URL;
      if (!url) throw new PlanClientError(strings.errors.configuration);
      const result = await requestPlan(url, parsed.data);
      if (version.isCurrent(current)) { setPlannedHike(parsed.data); setPlan(result); }
    } catch (cause) {
      if (version.isCurrent(current)) setError(cause instanceof PlanClientError ? cause.message : strings.errors.unavailable);
    } finally { if (version.isCurrent(current)) setLoading(false); }
  }
  const pointLabel = (point: GeoPoint | null) => point
    ? `${formatSlovenianNumber(point.latitude, 5)}; ${formatSlovenianNumber(point.longitude, 5)}` : strings.notSelected;
  const endpoints = [
    {key: 'start' as const, point: start, label: strings.start, idle: strings.selectStart, active: strings.selectingStart},
    {key: 'end' as const, point: end, label: strings.end, idle: strings.selectEnd, active: strings.selectingEnd},
  ];
  const planButton = <Button title={loading ? strings.planning : strings.plan} disabled={!parsed.success} busy={loading}
    variant={plan ? 'secondary' : 'primary'} icon={plan ? 'refresh' : 'map-marker-path'} onPress={loadPlan} />;
  const coordinateDetails = <Disclosure title="Koordinate izbire">
    <Text style={styles.coordinates}>{strings.start}: {pointLabel(start)}</Text>
    <Text style={styles.coordinates}>{strings.end}: {pointLabel(end)}</Text>
  </Disclosure>;
  const scrollPadding = {paddingBottom: insets.bottom + spacing.xxl};
  return <View style={styles.root}>
    <View style={[styles.statusStrip, {height: insets.top}]} />
    <View testID="home-screen" style={[styles.screen,screen !== 'home' && styles.hidden]}
      accessibilityElementsHidden={screen !== 'home'} importantForAccessibility={screen !== 'home' ? 'no-hide-descendants' : 'auto'}>
      <HomeScreen onSelect={selectRoute} />
    </View>
    {plannerVisited && <View testID="planner-screen" style={[styles.screen,screen !== 'planner' && styles.hidden]}
      accessibilityElementsHidden={screen !== 'planner'} importantForAccessibility={screen !== 'planner' ? 'no-hide-descendants' : 'auto'}>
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
                {endpoint.point ? strings.selected : strings.notSelected}
              </Text>
            </View>
            {endpoint.point && <Icon name="check-circle" size={18} color={colors.leaf} />}
          </Pressable>;
        })}
      </View>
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
          <MapView ref={map} style={{height: Math.round(Math.min(440, Math.max(280, height * 0.42)))}} accessibilityLabel={strings.map}
            initialRegion={{latitude: 46.15, longitude: 14.8, latitudeDelta: 1.6, longitudeDelta: 2.5}}
            onMapReady={() => setReady(true)}
            onPress={event => {
              invalidate();
              if (target === 'start') { setStart(event.nativeEvent.coordinate); setTarget('end'); }
              else setEnd(event.nativeEvent.coordinate);
            }}>
            {start && <Marker coordinate={start} title={strings.start} pinColor="green" anchor={{x: 0.5, y: 0.5}}><StartPin /></Marker>}
            {end && <Marker coordinate={end} title={strings.end} pinColor="red" anchor={{x: 0.5, y: 0.5}}><EndPin /></Marker>}
            {plan?.pointsOfInterest.items.map(poi => <Marker key={poi.id} coordinate={poi} title={poi.name} description={poiLabels[poi.type]} pinColor="purple" />)}
            {coordinates.length > 0 && <Polyline coordinates={coordinates} strokeColor={colors.route} strokeWidth={5} lineCap="round" lineJoin="round" />}
          </MapView>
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
      {plan ? <HikingResults key={`results-${planRevision}`} plan={plan} onPrepare={() => navigate('preparation')}>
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
    </View>}
    {plan && plannedHike && <View testID="preparation-screen" style={[styles.screen,screen !== 'preparation' && styles.hidden]}
      accessibilityElementsHidden={screen !== 'preparation'} importantForAccessibility={screen !== 'preparation' ? 'no-hide-descendants' : 'auto'}>
      <ScrollView contentContainerStyle={[styles.container, scrollPadding]} keyboardShouldPersistTaps="handled"
        contentInsetAdjustmentBehavior="never" automaticallyAdjustKeyboardInsets>
        <View style={styles.overscroll} />
        <PreparationPanel key={planRevision} hike={plannedHike} route={plan.route} active={screen === 'preparation'} onBack={() => navigate('planner')} />
      </ScrollView>
    </View>}
    <HomeNavigation screen={screen} onNavigate={navigate} />
  </View>;
}
const styles = StyleSheet.create({
  root: {flex:1,backgroundColor:colors.canvas}, screen: {flex:1}, hidden: {display:'none'},
  statusStrip: {backgroundColor: colors.forest},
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
