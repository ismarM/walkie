import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { PACE_LABELS, PACE_NOTE, PreparationPreferencesSchema, addCalendarDays, calendarDateInZone, clockInZone, resolveLocalDeparture, type GeoPoint, type PacePreset } from '@walkie/shared';
import { Button, FormField, InlineStatus } from '../components/ui';
import { Sheet } from '../components/Sheet';
import { clockLabel, longDateLabel } from '../plan-schedule';
import { useOptionalHikerProfile } from '../profile/HikerProfileProvider';
import { prepStrings as t } from '../strings';
import { colors, radii, spacing, typography } from '../theme';
import { DaylightLine } from '../trail/DaylightCard';

const PACES: PacePreset[] = ['relaxed', 'standard', 'brisk'];
const DEFAULT_TIME = '8.00';
export type ScheduleChoice = {departureDateTime: string | null; pace: PacePreset | null; availableMinutes: number | null};

/** "8", "8.00", "8:00" and "08:00" are the same time; anything else is left for the validator to reject. */
export function normalizeClock(text: string): string {
  const match = /^\s*(\d{1,2})(?:[.:](\d{2}))?\s*$/.exec(text);
  return match ? `${match[1]!.padStart(2, '0')}:${match[2] ?? '00'}` : text.trim();
}
/** The plan's own day if it is still ahead, otherwise today or, after 8.00, tomorrow. Only a suggestion until "Potrdi". */
export function suggestedDay(planned: string | null, zone: string, now: number): string {
  const today = calendarDateInZone(now, zone);
  if (planned !== null && planned > today) return planned;
  return clockInZone(now, zone) < '08:00' ? today : addCalendarDays(today, 1);
}

/** UI2 §3.3: day, time, pace and available time are applied together by "Potrdi"; closing changes nothing. */
export function ScheduleSheet({zone, departure, pace, availableMinutes, plannedDay, daylightAt, onApply, onClose}: {
  zone: string | null; departure: string | null; pace: PacePreset | null; availableMinutes: number | null; plannedDay: string | null;
  daylightAt?: GeoPoint | undefined; onApply: (choice: ScheduleChoice, ambiguous: boolean) => void; onClose: () => void;
}) {
  const [now] = useState(Date.now);
  const dayZone = zone ?? 'Europe/Ljubljana', today = calendarDateInZone(now, dayZone);
  const days = Array.from({length: 7}, (_, index) => addCalendarDays(today, index));
  const [date, setDate] = useState(departure?.slice(0, 10) ?? suggestedDay(plannedDay, dayZone, now));
  const [other, setOther] = useState(!days.includes(date));
  const [time, setTime] = useState(departure ? clockLabel(departure) : DEFAULT_TIME);
  const [chosenPace, setPace] = useState<PacePreset>(pace ?? 'standard');
  const [minutes, setMinutes] = useState(availableMinutes === null ? '' : String(availableMinutes));
  const [error, setError] = useState<string | null>(null);
  const profilePace = useOptionalHikerProfile()?.profile?.pace ?? null;

  function apply() {
    const budget = PreparationPreferencesSchema.shape.availableMinutes.safeParse(minutes.trim() === '' ? null : /^\d+$/.test(minutes.trim()) ? Number(minutes) : NaN);
    if (!budget.success) { setError(t.budgetInvalid); return; }
    const rest = {pace: chosenPace === 'standard' ? null : chosenPace, availableMinutes: budget.data};
    if (time.trim() === '') { onApply({departureDateTime: null, ...rest}, false); return; }
    if (!zone) { setError(t.zoneUnknown); return; }
    const resolved = resolveLocalDeparture(zone, date.trim(), normalizeClock(time));
    if (resolved.status === 'invalid') { setError(t.invalidTime); return; }
    if (resolved.status === 'gap') { setError(t.dstGap); return; }
    onApply({departureDateTime: resolved.iso, ...rest}, resolved.ambiguous);
  }
  const short = (day: string, index: number) => index === 0 ? t.today : index === 1 ? t.tomorrow : longDateLabel(day).replace(/^(\S{3})\S*, (.*) \d{4}$/, '$1 $2');
  return <Sheet testID="schedule-sheet" title={t.sheet} closeLabel={t.close} onClose={onClose}
    footer={<>{error && <InlineStatus kind="error" message={error} />}<Button title={t.apply} onPress={apply} /></>}>
    <View style={styles.group}>
      <Text accessibilityRole="header" style={typography.heading}>{t.day}</Text>
      <View style={styles.choices}>
        {days.map((day, index) => <Choice key={day} title={short(day, index)} label={longDateLabel(day)} selected={!other && day === date} onPress={() => { setDate(day); setOther(false); }} />)}
        <Choice title={t.otherDay} label={t.otherDay} selected={other} onPress={() => setOther(true)} />
      </View>
      {other && <FormField label={t.dateLabel} hint={t.dateHint} accessibilityLabel="Datum odhoda" value={date} maxLength={10} autoCapitalize="none" autoCorrect={false}
        keyboardType="numbers-and-punctuation" placeholder="2027-07-10" onChangeText={setDate} />}
      {daylightAt && /^\d{4}-\d{2}-\d{2}$/.test(date) && <DaylightLine latitude={daylightAt.latitude} longitude={daylightAt.longitude} date={date} />}
    </View>
    <FormField label={t.timeLabel} hint={t.timeHint} accessibilityLabel="Ura odhoda" value={time} maxLength={5} autoCapitalize="none" autoCorrect={false}
      keyboardType="numbers-and-punctuation" placeholder={DEFAULT_TIME} onChangeText={setTime} />
    {zone ? <Text style={typography.caption}>{t.zoneNote(zone)}</Text> : <InlineStatus message={t.zoneUnknown} />}
    <View style={styles.group}>
      <Text accessibilityRole="header" style={typography.heading}>{t.pace}</Text>
      <View style={styles.choices}>{PACES.map(value => <Choice key={value} title={PACE_LABELS[value].name} detail={PACE_LABELS[value].detail}
        label={`${PACE_LABELS[value].name} — ${PACE_LABELS[value].detail}`} selected={chosenPace === value} onPress={() => setPace(value)} />)}</View>
      {profilePace !== null && chosenPace === profilePace && <Text testID="pace-from-profile" style={typography.caption}>{t.fromProfile}</Text>}
      <Text style={typography.caption}>{PACE_NOTE}</Text>
    </View>
    <FormField label={t.budget} hint={t.budgetHint} accessibilityLabel="Razpoložljivi čas v minutah" keyboardType="number-pad" value={minutes} maxLength={5}
      placeholder={t.budgetPlaceholder} onChangeText={setMinutes} />
  </Sheet>;
}
export function Choice({title, detail, label, selected, onPress}: {title: string; detail?: string; label: string; selected: boolean; onPress: () => void}) {
  return <Pressable accessibilityRole="radio" accessibilityLabel={label} accessibilityState={{selected, checked: selected}} onPress={onPress} style={[styles.choice, selected && styles.selected]}>
    <Text style={[styles.choiceText, selected && styles.onSelected]}>{title}</Text>
    {detail && <Text style={[typography.caption, selected && styles.onSelected]}>{detail}</Text>}
  </Pressable>;
}
const styles = StyleSheet.create({
  group: {gap: spacing.sm}, choices: {flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm},
  choice: {minHeight: 48, minWidth: 48, paddingHorizontal: spacing.md, paddingVertical: spacing.sm, borderRadius: radii.control, borderWidth: 1, borderColor: colors.border, justifyContent: 'center', alignItems: 'center', flexGrow: 1},
  selected: {backgroundColor: colors.primary, borderColor: colors.primary}, choiceText: {...typography.body, fontWeight: '600'}, onSelected: {color: colors.surface},
});
