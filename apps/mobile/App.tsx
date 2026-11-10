import { useEffect, useMemo, useRef, useState } from 'react';
import { Linking, Platform, ScrollView, StatusBar, StyleSheet, Text, View } from 'react-native';
import MapView, { Marker, Polyline } from 'react-native-maps';
import { HikePlanRequestSchema, formatSlovenianNumber, formatHikingDistance, formatHikingDuration, type GeoPoint, type HikePlanRequest, type HikePlanResponse } from '@walkie/shared';
import { PlanClientError, requestPlan } from './src/api';
import { Button, Card, FormField, InlineStatus } from './src/components/ui';
import { colors, radii, spacing, typography } from './src/theme';
import { poiLabels, strings } from './src/strings';
import { PreparationPanel } from './src/PreparationPanel';
import { createRequestVersion, localCalendarDate, mapCoordinates } from './src/planning';

export default function App() {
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
  const version = useRef(createRequestVersion()).current;
  const parsed = HikePlanRequestSchema.safeParse({start, end, date});
  const coordinates = useMemo(() => plan ? mapCoordinates(plan.route.geometry) : [], [plan]);
  function fitRoute() {
    if (ready && coordinates.length) map.current?.fitToCoordinates(coordinates, {
      edgePadding: {top: 50, right: 40, bottom: 50, left: 40}, animated: true,
    });
  }
  useEffect(() => { fitRoute(); }, [coordinates, ready]);
  useEffect(() => () => { version.next(); }, [version]);
  function invalidate() {
    setPlanRevision(value => value + 1); setPlannedHike(null);
    version.next(); setPlan(null); setError(null); setLoading(false);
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
  return <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled"
    contentInsetAdjustmentBehavior="automatic" automaticallyAdjustKeyboardInsets>
    <View style={styles.header}>
      <Text style={styles.brand}>Walkie</Text>
      <Text accessibilityRole="header" style={styles.title}>{strings.title}</Text>
      <Text style={styles.intro}>{strings.intro}</Text>
    </View>
    <Card>
      <Text accessibilityRole="header" style={typography.section}>{strings.mapHeading}</Text>
      <View style={styles.row}>
        <View style={styles.selection}><Button title={target === 'start' ? strings.selectingStart : strings.selectStart}
          variant="secondary" selected={target === 'start'} onPress={() => setTarget('start')} /></View>
        <View style={styles.selection}><Button title={target === 'end' ? strings.selectingEnd : strings.selectEnd}
          variant="secondary" selected={target === 'end'} onPress={() => setTarget('end')} /></View>
      </View>
      <Text accessibilityLiveRegion="polite" style={typography.body}>{target === 'start' ? strings.startHint : strings.endHint}</Text>
      <MapView ref={map} style={styles.map} accessibilityLabel={strings.map}
        initialRegion={{latitude: 46.15, longitude: 14.8, latitudeDelta: 1.6, longitudeDelta: 2.5}}
        onMapReady={() => setReady(true)}
        onPress={event => {
          invalidate();
          if (target === 'start') { setStart(event.nativeEvent.coordinate); setTarget('end'); }
          else setEnd(event.nativeEvent.coordinate);
        }}>
        {start && <Marker coordinate={start} title={strings.start} pinColor="green" />}
        {end && <Marker coordinate={end} title={strings.end} pinColor="red" />}
        {plan?.pointsOfInterest.items.map(poi => <Marker key={poi.id} coordinate={poi} title={poi.name} description={poiLabels[poi.type]} pinColor="purple" />)}
        {coordinates.length > 0 && <Polyline coordinates={coordinates} strokeColor={colors.primary} strokeWidth={5} />}
      </MapView>
      <View style={styles.endpointSummary}>
        <Text style={typography.body}>{strings.start}: {pointLabel(start)}</Text>
        <Text style={typography.body}>{strings.end}: {pointLabel(end)}</Text>
      </View>
      {plan && <Button title={strings.fit} variant="secondary" onPress={fitRoute} />}
    </Card>
    <FormField label={strings.date} hint={strings.dateHint} accessibilityLabel={strings.dateLabel}
      accessibilityHint={strings.dateHint} value={date} autoCapitalize="none" autoCorrect={false} maxLength={10}
      onChangeText={value => { invalidate(); setDate(value); }} />
    {!parsed.success && <InlineStatus message={strings.validation} />}
    <Button title={loading ? strings.planning : strings.plan} disabled={!parsed.success} busy={loading} onPress={loadPlan} />
    {loading && <InlineStatus kind="loading" label={strings.loading} message={strings.planning} />}
    {error && <InlineStatus kind="error" message={error} />}
    {!loading && !error && !plan && <InlineStatus message={strings.empty} />}
    {plan && <Card>
      <Text accessibilityRole="header" style={typography.section}>{strings.overview}</Text>
      <View style={styles.stats}>
        <Text style={typography.heading}>{strings.distance}: {formatHikingDistance(plan.route.distanceMeters)}</Text>
        <Text style={typography.heading}>{strings.duration}: {formatHikingDuration(plan.route.durationSeconds)}</Text>
        <Text style={typography.heading}>{strings.elevation}: {plan.route.elevationGainMeters == null ? strings.unavailable : `${formatSlovenianNumber(plan.route.elevationGainMeters)} m`}</Text>
      </View>
      <Text accessibilityRole="header" style={typography.heading}>{strings.weather}</Text>
      {plan.weather.status === 'available' ? plan.weather.samples.map((sample, index) => <View key={index} style={styles.sample}>
        <Text style={typography.caption}>{sample.date} · {formatSlovenianNumber(sample.latitude, 4)}; {formatSlovenianNumber(sample.longitude, 4)}</Text>
        <Text style={typography.body}>Temperatura {formatSlovenianNumber(sample.temperatureC, 1)} °C · verjetnost padavin {formatSlovenianNumber(sample.precipitationProbability)} % · veter {formatSlovenianNumber(sample.windSpeedKmh)} km/h</Text>
      </View>) : <Text style={typography.body}>{strings.weatherUnavailable}</Text>}
      <Text accessibilityRole="header" style={typography.heading}>{strings.pois}</Text>
      {plan.pointsOfInterest.status === 'unavailable' ? <Text style={typography.body}>{strings.poisUnavailable}</Text>
        : plan.pointsOfInterest.items.length === 0 ? <Text style={typography.body}>{strings.poisEmpty}</Text>
        : plan.pointsOfInterest.items.map(poi => <Text style={typography.body} key={poi.id}>{poi.name} ({poiLabels[poi.type]})</Text>)}
      <Text style={typography.caption}>{strings.sources}</Text>
      <Text accessibilityRole="link" style={styles.attribution} onPress={() => { void Linking.openURL('https://openrouteservice.org/'); }}>{strings.routing}</Text>
      <Text style={typography.caption}>{strings.safety}</Text>
    </Card>}
    <PreparationPanel key={planRevision} hike={plan ? plannedHike : null} />
  </ScrollView>;
}
const styles = StyleSheet.create({
  container: {flexGrow: 1, padding: spacing.lg,
    paddingTop: Platform.OS === 'android' ? (StatusBar.currentHeight ?? 0) + spacing.lg : spacing.lg,
    paddingBottom: spacing.xxl, gap: spacing.xl, backgroundColor: colors.canvas},
  header: {backgroundColor: colors.forest, borderRadius: radii.card, padding: spacing.xl, gap: spacing.md},
  brand: {...typography.heading, color: colors.surface}, title: {...typography.title, color: colors.surface},
  intro: {...typography.body, color: colors.soft},
  row: {flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm},
  selection: {flexGrow: 1, flexBasis: 120}, map: {height: 340, width: '100%'},
  endpointSummary: {gap: spacing.sm}, stats: {gap: spacing.md, paddingBottom: spacing.lg,
    borderBottomWidth: 1, borderBottomColor: colors.divider},
  sample: {gap: spacing.xs}, attribution: {...typography.caption, minHeight: 48,
    paddingVertical: spacing.sm, textDecorationLine: 'underline'},
});
