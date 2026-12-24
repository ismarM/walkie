import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { formatHikingDuration, type PlanPreparation } from '@walkie/shared';
import { Button, Card } from '../components/ui';
import { clockLabel, longDateLabel } from '../plan-schedule';
import { prepStrings as t } from '../strings';
import { colors, spacing, typography } from '../theme';

/** Departure → duration → arrival. Without a departure it shows the walking time only; without a time model it says so. */
export function ScheduleCard({prepared, breakMinutes, timed, onEdit, onBreaks, children}: {
  prepared: PlanPreparation; breakMinutes: number; timed: boolean; onEdit: () => void; onBreaks: (() => void) | null; children?: ReactNode;
}) {
  const {schedule, figures, forecast} = prepared;
  const available = schedule.status === 'available' ? schedule : null;
  const walking = available ? available.totals.adjustedWalkingSeconds : figures.walkingSeconds;
  const total = walking === null ? null : formatHikingDuration(walking + breakMinutes * 60);
  const sunset = available && forecast ? sunsetAtFinish(prepared) : null;
  return <Card style={styles.card}>
    {timed && <View style={styles.head}>
      <Text accessibilityRole="header" style={styles.date}>{available ? longDateLabel(available.departure) : t.choose}</Text>
      {available && <Pressable accessibilityRole="button" accessibilityLabel={t.change} onPress={onEdit} style={({pressed}) => [styles.change, pressed && styles.pressed]}>
        <Text style={styles.changeText}>{t.change}</Text></Pressable>}
    </View>}
    {!timed && <Text testID="no-time" style={typography.heading}>{t.noTime}</Text>}
    {available ? <View testID="schedule-headline" accessible accessibilityLabel={t.spoken(clockLabel(available.departure), clockLabel(available.completion), total!)} style={styles.times}>
      <View><Text style={typography.caption}>{t.departure}</Text><Text style={styles.time}>{clockLabel(available.departure)}</Text></View>
      <View style={styles.middle}><Text style={styles.duration}>≈ {total}</Text><View style={styles.line} /></View>
      <View style={styles.arrival}><Text style={typography.caption}>{t.arrival}</Text><Text style={styles.time}>≈ {clockLabel(available.completion)}</Text></View>
    </View> : timed && total !== null && <Text testID="walking-time" style={typography.body}>{t.walk}: ≈ {total}</Text>}
    {timed && walking !== null && breakMinutes > 0 && <Text style={typography.caption}>{t.split(formatHikingDuration(walking), formatHikingDuration(breakMinutes * 60))}</Text>}
    {available?.crossesMidnight && <Text style={typography.caption}>{t.nextDay(longDateLabel(available.completion))}</Text>}
    {sunset && <Text testID="sunset" style={typography.caption}>{t.sunset(clockLabel(sunset))}</Text>}
    {children}
    {timed && !available && <Button title={t.choose} icon="clock-edit-outline" onPress={onEdit} />}
    {onBreaks && <Button title={breakMinutes > 0 ? t.editBreaks(formatHikingDuration(breakMinutes * 60)) : t.addBreak} icon="coffee-outline" variant="secondary" onPress={onBreaks} />}
  </Card>;
}
/** Sunset where and when the hike ends, from the loaded forecast only. */
function sunsetAtFinish({schedule, forecast}: PlanPreparation): string | null {
  if (schedule.status !== 'available' || !forecast) return null;
  const end = schedule.points.length - 1, date = schedule.completion.slice(0, 10);
  return forecast.weather.daily.find(day => day.pointIndex === end && day.date === date)?.sunset ?? null;
}
const styles = StyleSheet.create({
  card: {gap: spacing.sm},
  head: {flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm, minHeight: 48},
  date: {...typography.heading, fontSize: 17, lineHeight: 23, flexShrink: 1},
  change: {minHeight: 48, minWidth: 48, justifyContent: 'center', paddingHorizontal: spacing.lg, borderRadius: 24, backgroundColor: colors.soft},
  changeText: {fontSize: 14, lineHeight: 19, fontWeight: '700', color: colors.forest}, pressed: {opacity: 0.7},
  times: {flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-end', gap: spacing.md},
  time: {fontSize: 26, lineHeight: 32, fontWeight: '800', letterSpacing: -0.5, color: colors.forest, fontVariant: ['tabular-nums']},
  middle: {flex: 1, minWidth: 90, alignItems: 'center', gap: spacing.xs, paddingBottom: 6}, arrival: {alignItems: 'flex-end'},
  duration: {fontSize: 14, lineHeight: 19, fontWeight: '600', color: colors.forest}, line: {alignSelf: 'stretch', height: 3, borderRadius: 2, backgroundColor: colors.route},
});
