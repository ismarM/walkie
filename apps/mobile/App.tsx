import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Button, Linking, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import MapView, { Marker, Polyline } from 'react-native-maps';
import { HikePlanRequestSchema, type GeoPoint, type HikePlanRequest, type HikePlanResponse } from '@walkie/shared';
import { requestPlan } from './src/api';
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
      if (!url) throw new Error('Set EXPO_PUBLIC_API_URL in apps/mobile/.env and restart Expo.');
      const result = await requestPlan(url, parsed.data);
      if (version.isCurrent(current)) { setPlannedHike(parsed.data); setPlan(result); }
    } catch (cause) {
      if (version.isCurrent(current)) setError(cause instanceof Error ? cause.message : 'Unable to plan hike.');
    } finally { if (version.isCurrent(current)) setLoading(false); }
  }
  return <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
    <Text style={styles.title}>Walkie</Text>
    <Text>Select a start and destination on the map.</Text>
    <View style={styles.row}>
      <Button title={target === 'start' ? 'Selecting start' : 'Select start'} onPress={() => setTarget('start')} />
      <Button title={target === 'end' ? 'Selecting destination' : 'Select destination'} onPress={() => setTarget('end')} />
    </View>
    <MapView ref={map} style={styles.map} initialRegion={{latitude: 46.15, longitude: 14.8, latitudeDelta: 1.6, longitudeDelta: 2.5}}
      onMapReady={() => setReady(true)}
      onPress={event => {
        invalidate();
        if (target === 'start') { setStart(event.nativeEvent.coordinate); setTarget('end'); }
        else setEnd(event.nativeEvent.coordinate);
      }}>
      {start && <Marker coordinate={start} title="Start" pinColor="green" />}
      {end && <Marker coordinate={end} title="Destination" pinColor="red" />}
      {plan?.pointsOfInterest.items.map(poi => <Marker key={poi.id} coordinate={poi} title={poi.name} description={poi.type.replaceAll('_', ' ')} pinColor="purple" />)}
      {coordinates.length > 0 && <Polyline coordinates={coordinates} strokeColor="#2455b0" strokeWidth={5} />}
    </MapView>
    <Text>Start: {start ? start.latitude.toFixed(5) + ', ' + start.longitude.toFixed(5) : 'Not selected'}</Text>
    <Text>Destination: {end ? end.latitude.toFixed(5) + ', ' + end.longitude.toFixed(5) : 'Not selected'}</Text>
    <Text>Hiking date (YYYY-MM-DD)</Text>
    <TextInput accessibilityLabel="Hiking date YYYY-MM-DD" style={styles.input} value={date}
      autoCapitalize="none" maxLength={10} onChangeText={value => { invalidate(); setDate(value); }} />
    {!parsed.success && <Text>Select distinct endpoints and enter a valid YYYY-MM-DD calendar date.</Text>}
    <Button title={loading ? 'Planning…' : 'Plan hike'} disabled={!parsed.success || loading} onPress={loadPlan} />
    {loading && <ActivityIndicator accessibilityLabel="Planning hike" />}
    {error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
    {!loading && !error && !plan && <Text>No route planned yet.</Text>}
    {plan && <View style={styles.result}>
      <Button title="Fit route" onPress={fitRoute} />
      <Text>Distance: {(plan.route.distanceMeters / 1000).toFixed(1)} km</Text>
      <Text>Estimated duration: {Math.round(plan.route.durationSeconds / 60)} minutes</Text>
      <Text>Elevation gain: {plan.route.elevationGainMeters == null ? 'Unavailable' : plan.route.elevationGainMeters.toFixed(0) + ' m'}</Text>
      <Text>Weather forecast — daily maxima</Text>
      {plan.weather.status === 'available' ? plan.weather.samples.map((sample, index) => <Text key={index}>{sample.date} at {sample.latitude.toFixed(4)}, {sample.longitude.toFixed(4)}: temperature {sample.temperatureC} °C; precipitation probability {sample.precipitationProbability}%; wind {sample.windSpeedKmh} km/h</Text>) : <Text>Weather unavailable. Forecasts support today through six days ahead; the service may also be unavailable.</Text>}
      <Text>Points of interest</Text>
      {plan.pointsOfInterest.status === 'unavailable' ? <Text>Points of interest unavailable. The route remains usable.</Text> : plan.pointsOfInterest.items.length === 0 ? <Text>No nearby points of interest found.</Text> : plan.pointsOfInterest.items.map(poi => <Text key={poi.id}>{poi.name} ({poi.type.replaceAll('_', ' ')})</Text>)}
      <Text>Forecasts: Open-Meteo. POIs: © OpenStreetMap contributors. Water markers do not establish water safety.</Text>
      <Text accessibilityRole="link" onPress={() => { void Linking.openURL('https://openrouteservice.org/'); }}>Routing: © openrouteservice.org by HeiGIT | Map data © OpenStreetMap contributors</Text>
      <Text>Informational hiking plan. Check local trail conditions before departure.</Text>
    </View>}
    <PreparationPanel key={planRevision} hike={plan ? plannedHike : null} />
  </ScrollView>;
}
const styles = StyleSheet.create({
  container: {flexGrow: 1, padding: 20, paddingTop: 60, paddingBottom: 40, gap: 14, backgroundColor: '#f4f7f2'},
  title: {fontSize: 28, fontWeight: '700'}, row: {flexDirection: 'row', flexWrap: 'wrap', gap: 8},
  map: {height: 340, width: '100%'}, input: {borderWidth: 1, borderColor: '#52634c', borderRadius: 6, padding: 12},
  error: {color: '#a01818'}, result: {gap: 12},
});
