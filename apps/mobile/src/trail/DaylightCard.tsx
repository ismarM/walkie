import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { DAYLIGHT_ZONE, addCalendarDays, calendarDateInZone, type DaylightResponse } from '@walkie/shared';
import { InlineStatus } from '../components/ui';
import { requestDaylight } from '../daylight-api';
import { localClock, localDateLabel } from '../plan-schedule';
import { colors, radii, spacing, typography } from '../theme';
import { trailStrings as t } from './trail-strings';

// F6b D13: sunrise and sunset at the trail start for a chosen day. Independent of the walking-time model; online only, never invented.
const DAYS = 7;
/** Sunrise and sunset at one place on one day, or why they cannot be shown. */
export function DaylightLine({latitude, longitude, date}: {latitude: number; longitude: number; date: string}) {
  const [state, setState] = useState<{kind: 'loading'} | {kind: 'error'} | {kind: 'ok'; value: DaylightResponse}>({kind: 'loading'});
  useEffect(() => {
    let live = true;
    setState({kind: 'loading'});
    const url = process.env.EXPO_PUBLIC_API_URL;
    if (!url) { setState({kind: 'error'}); return; }
    requestDaylight(url, {latitude, longitude, date}).then(value => { if (live) setState({kind: 'ok', value}); }, () => { if (live) setState({kind: 'error'}); });
    return () => { live = false; };
  }, [latitude, longitude, date]);
  return state.kind === 'loading' ? <InlineStatus kind="loading" message={t.daylightLoading} /> : state.kind === 'error' ? <InlineStatus kind="info" message={t.daylightOffline} />
    : <Text style={typography.body} testID="trail-daylight-line">{t.daylightLine(localClock(state.value.sunrise), localClock(state.value.sunset))}</Text>;
}
export function DaylightCard({latitude, longitude, now = () => Date.now()}: {latitude: number; longitude: number; now?: () => number}) {
  const today = calendarDateInZone(now(), DAYLIGHT_ZONE);
  const [date, setDate] = useState(today);
  return <View style={styles.card} testID="trail-daylight">
    <Text accessibilityRole="header" style={typography.heading}>{t.daylightTitle}</Text>
    <View style={styles.days}>
      {Array.from({length: DAYS}, (_, i) => addCalendarDays(today, i)).map(day => <Pressable key={day} accessibilityRole="button" accessibilityState={{selected: day === date}}
        accessibilityLabel={`${t.daylightDay}: ${localDateLabel(`${day}T00:00:00`)}`} onPress={() => setDate(day)} style={[styles.day, day === date && styles.daySelected]}>
        <Text style={[typography.caption, day === date && {color: colors.onForest}]}>{localDateLabel(`${day}T00:00:00`).replace(/, \d{4}$/, '')}</Text></Pressable>)}
    </View>
    <DaylightLine latitude={latitude} longitude={longitude} date={date} />
    <Text style={typography.caption}>{t.daylightHint}</Text>
  </View>;
}
const styles = StyleSheet.create({
  card: {gap: spacing.sm, padding: spacing.lg, borderRadius: radii.card, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border},
  days: {flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs},
  day: {paddingHorizontal: spacing.sm, paddingVertical: spacing.xs, borderRadius: radii.pill, borderWidth: 1, borderColor: colors.border, minHeight: 32, justifyContent: 'center'},
  daySelected: {backgroundColor: colors.primary, borderColor: colors.primary},
});
