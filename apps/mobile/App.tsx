import { useState } from 'react';
import { ActivityIndicator, Button, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { HikePlanRequest, HikePlanResponse } from '@walkie/shared';
import { requestMockPlan } from './src/api';

export default function App() {
  const [loading, setLoading] = useState(false);
  const [plan, setPlan] = useState<HikePlanResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  async function loadPlan() {
    setLoading(true); setError(null); setPlan(null);
    try {
      const request: HikePlanRequest = {start: {latitude: 46.53, longitude: 15.60}, end: {latitude: 46.52, longitude: 15.59}, date: new Date().toISOString().slice(0, 10)};
      const baseUrl = process.env.EXPO_PUBLIC_API_URL;
      if (!baseUrl) throw new Error('Set EXPO_PUBLIC_API_URL in apps/mobile/.env and restart Expo.');
      setPlan(await requestMockPlan(baseUrl, request));
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Unable to load the development plan.'); }
    finally { setLoading(false); }
  }
  return <ScrollView contentContainerStyle={styles.container}>
    <Text style={styles.title}>Walkie</Text>
    <Text>Project Foundation · Development mock</Text>
    <Text>This demo uses synthetic data. It is not a real hiking route or navigation aid.</Text>
    <Button title={loading ? 'Loading…' : 'Load development mock plan'} disabled={loading} onPress={loadPlan} />
    {loading && <ActivityIndicator accessibilityLabel="Loading mock hiking plan" />}
    {error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
    {!loading && !error && !plan && <Text>No plan loaded. Request the mock plan to test the backend connection.</Text>}
    {plan && <View style={styles.result}>
      <Text style={styles.title}>Mock plan</Text>
      <Text>Synthetic distance: {(plan.route.distanceMeters / 1000).toFixed(1)} km</Text>
      <Text>Synthetic duration: {Math.round(plan.route.durationSeconds / 60)} minutes</Text>
      <Text>Elevation gain: {plan.route.elevationGainMeters == null ? 'Unavailable' : `${plan.route.elevationGainMeters} m`}</Text>
      <Text>Weather: unavailable in this milestone.</Text>
      <Text>Points of interest: unavailable in this milestone.</Text>
    </View>}
  </ScrollView>;
}
const styles = StyleSheet.create({container: {flexGrow: 1, padding: 24, paddingTop: 72, gap: 20, backgroundColor: '#f4f7f2'}, title: {fontSize: 28, fontWeight: '700'}, error: {color: '#a01818'}, result: {gap: 12}});
