import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { BREAK_STEP_MINUTES, MAX_BREAK_MINUTES, formatHikingDistance } from '@walkie/shared';
import { Button, Icon } from '../components/ui';
import { Sheet } from '../components/Sheet';
import { prepStrings as t, stopStrings } from '../strings';
import { colors, spacing, typography } from '../theme';

export type BreakPoint = {id: string; label: string; distanceMeters: number | null; minutes: number};

/** UI2 "Odmori na poti": minutes per intermediate point, applied together by "Shrani". */
export function BreaksSheet({points, onSave, onClose}: {points: BreakPoint[]; onSave: (minutes: Record<string, number>) => void; onClose: () => void}) {
  const [minutes, setMinutes] = useState<Record<string, number>>(() => Object.fromEntries(points.map(point => [point.id, point.minutes])));
  return <Sheet testID="breaks-sheet" title={t.breaks} closeLabel={t.close} onClose={onClose}
    footer={points.length > 0 && <Button title={t.save} onPress={() => onSave(minutes)} />}>
    {points.length === 0 && <Text style={typography.body}>{t.noPoints}</Text>}
    {points.map((point, index) => <BreakRow key={point.id} label={point.label} distanceMeters={point.distanceMeters} minutes={minutes[point.id] ?? 0} first={index === 0}
      onChange={value => setMinutes(current => ({...current, [point.id]: value}))} />)}
  </Sheet>;
}
export function BreakRow({label, distanceMeters, minutes, first, onChange, onRemove, removeLabel}: {
  label: string; distanceMeters: number | null; minutes: number; first: boolean; onChange: (minutes: number) => void; onRemove?: () => void; removeLabel?: string;
}) {
  const step = (delta: number) => onChange(Math.max(0, Math.min(MAX_BREAK_MINUTES, minutes + delta)));
  return <View style={[styles.row, !first && styles.divided]}>
    <View style={styles.text}><Text style={typography.heading}>{label}</Text>
      {distanceMeters !== null && <Text style={typography.caption}>{formatHikingDistance(distanceMeters)}</Text>}</View>
    <View style={styles.stepper}>
      <Round icon="minus" label={stopStrings.breakLess(label)} disabled={minutes <= 0} onPress={() => step(-BREAK_STEP_MINUTES)} />
      <Text style={styles.value} accessibilityLiveRegion="polite" accessibilityLabel={`Odmor ${label}: ${minutes} min`}>{minutes} min</Text>
      <Round icon="plus" label={stopStrings.breakMore(label)} disabled={minutes >= MAX_BREAK_MINUTES} onPress={() => step(BREAK_STEP_MINUTES)} />
      {onRemove && <Pressable accessibilityRole="button" accessibilityLabel={removeLabel} onPress={onRemove} style={({pressed}) => [styles.remove, pressed && styles.pressed]}><Icon name="close" color={colors.muted} /></Pressable>}
    </View>
  </View>;
}
function Round({icon, label, disabled, onPress}: {icon: 'minus' | 'plus'; label: string; disabled: boolean; onPress: () => void}) {
  return <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{disabled}} disabled={disabled} onPress={onPress}
    style={({pressed}) => [styles.round, disabled && styles.disabled, pressed && styles.pressed]}><Icon name={icon} color={disabled ? colors.disabledText : colors.primary} /></Pressable>;
}
const styles = StyleSheet.create({
  row: {flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing.sm, paddingVertical: spacing.sm},
  divided: {borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.divider}, text: {flex: 1, minWidth: 110, gap: 2},
  stepper: {flexDirection: 'row', alignItems: 'center', gap: spacing.xs}, value: {...typography.body, fontWeight: '700', minWidth: 58, textAlign: 'center', fontVariant: ['tabular-nums']},
  round: {width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.soft}, disabled: {opacity: 0.5}, pressed: {opacity: 0.7},
  remove: {width: 48, height: 48, alignItems: 'center', justifyContent: 'center'},
});
