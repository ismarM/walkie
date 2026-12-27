import { useRef, useState } from 'react';
import { Pressable, ScrollView, StatusBar, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { EXPERIENCE_LABELS, HIKE_LENGTHS, HIKE_LENGTH_LABELS, HIKING_AREA_LABELS, MAX_PREFERRED_AREAS, PACE_LABELS, offeredAreas,
  type HikerAnswers, type OnboardingStatus } from '@walkie/shared';
import { Button, Icon } from '../components/ui';
import { profileStrings as t } from '../strings';
import { colors, radii, spacing, typography } from '../theme';

/** The pace a plan gets anyway, so it is shown as chosen until another one is (UI7 §4). */
const USUAL_PACE = 'standard';

/** "Kako hodiš?" (UI7 §4): four answers on one screen. With `onClose` it edits them, otherwise it is the first run. */
export function WalkingStyleScreen({initial, onSave, onClose}: {
  initial: HikerAnswers; onSave: (answers: HikerAnswers, status: OnboardingStatus) => Promise<void>; onClose?: () => void;
}) {
  const insets = useSafeAreaInsets();
  const [answers, setAnswers] = useState(initial);
  // Offered once and kept: an earlier area that is removed here stays in its place, so a wrong tap can be undone.
  const [areas] = useState(() => offeredAreas(initial.preferredAreas));
  const full = answers.preferredAreas.length >= MAX_PREFERRED_AREAS;
  const saving = useRef(false);
  const set = (change: Partial<HikerAnswers>) => setAnswers(value => ({...value, ...change}));
  /** A second tap on an answer removes it. */
  const toggle = <T,>(current: T | null, value: T) => current === value ? null : value;
  async function save(status: OnboardingStatus) {
    if (saving.current) return;
    saving.current = true;
    try { await onSave(answers, status); onClose?.(); } finally { saving.current = false; }
  }
  return <View testID="walking-style" style={[styles.root, {paddingTop: insets.top, paddingLeft: insets.left, paddingRight: insets.right}]}>
    <StatusBar barStyle="dark-content" />
    <View style={[styles.top, onClose && styles.topEdit]}>
      {onClose ? <Pressable accessibilityRole="button" accessibilityLabel={t.close} onPress={onClose} style={({pressed}) => [styles.icon, pressed && styles.pressed]}><Icon name="close" size={24} /></Pressable>
        : <Button title={t.skip} variant="ghost" onPress={() => void save('skipped')} />}
    </View>
    <ScrollView contentContainerStyle={styles.content}>
      <View style={styles.intro}>
        <Text accessibilityRole="header" style={typography.display}>{t.walking}</Text>
        <Text style={typography.body}>{t.why}</Text>
      </View>
      <Question title={t.pace}>
        {(['relaxed', 'standard', 'brisk'] as const).map(pace => <Answer key={pace} title={PACE_LABELS[pace].name} question={t.pace}
          selected={(answers.pace ?? USUAL_PACE) === pace} onPress={() => set({pace: toggle(answers.pace ?? USUAL_PACE, pace)})} />)}
      </Question>
      <Question title={t.length}>
        {HIKE_LENGTHS.map(length => <Answer key={length} {...HIKE_LENGTH_LABELS[length]} title={HIKE_LENGTH_LABELS[length].name} question={t.length}
          selected={answers.hikeLength === length} onPress={() => set({hikeLength: toggle(answers.hikeLength, length)})} />)}
      </Question>
      <Question title={t.experience}>
        {(['beginner', 'regular', 'experienced'] as const).map(level => <Answer key={level} title={EXPERIENCE_LABELS[level]} question={t.experience}
          selected={answers.experience === level} onPress={() => set({experience: toggle(answers.experience, level)})} />)}
      </Question>
      <View style={styles.question}>
        <Text accessibilityRole="header" style={typography.heading}>{t.where}</Text>
        <View style={styles.areas}>{areas.map(area => {
          const selected = answers.preferredAreas.includes(area), disabled = !selected && full;
          return <Pressable key={area} accessibilityRole="checkbox" accessibilityLabel={HIKING_AREA_LABELS[area].name} accessibilityState={{checked: selected, disabled}} disabled={disabled}
            onPress={() => set({preferredAreas: selected ? answers.preferredAreas.filter(item => item !== area) : [...answers.preferredAreas, area]})}
            style={({pressed}) => [styles.answer, styles.area, selected && styles.selected, disabled && styles.disabled, pressed && styles.pressed]}>
            <Text style={[styles.title, selected && styles.onSelected]}>{HIKING_AREA_LABELS[area].name}</Text>
          </Pressable>;
        })}</View>
        {full && areas.length > MAX_PREFERRED_AREAS && <Text accessibilityLiveRegion="polite" style={typography.caption}>{t.areaLimit(MAX_PREFERRED_AREAS)}</Text>}
      </View>
    </ScrollView>
    <View style={[styles.footer, {paddingBottom: Math.max(insets.bottom, spacing.lg)}]}>
      <Button title={onClose ? t.save : t.finish} onPress={() => void save('completed')} />
    </View>
  </View>;
}
/** Three answers in one row; with large text one below the other. */
function Question({title, children}: {title: string; children: React.ReactNode}) {
  const {fontScale, width} = useWindowDimensions();
  return <View style={styles.question}>
    <Text accessibilityRole="header" style={typography.heading}>{title}</Text>
    <View accessibilityRole="radiogroup" style={[styles.row, (fontScale > 1.3 || width < 340) && styles.column]}>{children}</View>
  </View>;
}
function Answer({title, detail, question, selected, onPress}: {title: string; detail?: string; question: string; selected: boolean; onPress: () => void}) {
  return <Pressable accessibilityRole="radio" accessibilityLabel={`${question}: ${title}${detail ? `, ${detail}` : ''}`} accessibilityState={{selected, checked: selected}} onPress={onPress}
    style={({pressed}) => [styles.answer, styles.third, selected && styles.selected, pressed && styles.pressed]}>
    <Text style={[styles.title, selected && styles.onSelected]}>{title}</Text>
    {detail && <Text style={[typography.caption, selected && styles.onSelected]}>{detail}</Text>}
  </Pressable>;
}
const styles = StyleSheet.create({
  root: {flex: 1, backgroundColor: colors.canvas},
  top: {minHeight: 52, flexDirection: 'row', justifyContent: 'flex-end', alignItems: 'center', paddingHorizontal: spacing.xs}, topEdit: {justifyContent: 'flex-start'},
  icon: {width: 48, height: 48, alignItems: 'center', justifyContent: 'center'},
  content: {paddingHorizontal: spacing.lg, paddingBottom: spacing.xl, gap: spacing.xl}, intro: {gap: spacing.sm},
  question: {gap: spacing.sm}, row: {flexDirection: 'row', gap: spacing.sm}, column: {flexDirection: 'column'},
  answer: {minHeight: 52, alignItems: 'center', justifyContent: 'center', paddingHorizontal: spacing.sm, paddingVertical: spacing.sm, borderRadius: radii.control,
    borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface},
  third: {flexGrow: 1, flexBasis: 0}, areas: {flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm}, area: {paddingHorizontal: spacing.lg, borderRadius: radii.pill},
  selected: {backgroundColor: colors.primary, borderColor: colors.primary}, disabled: {opacity: 0.5}, pressed: {opacity: 0.75},
  title: {...typography.body, fontWeight: '700', color: colors.forest, textAlign: 'center'}, onSelected: {color: colors.onForest},
  footer: {paddingHorizontal: spacing.lg, paddingTop: spacing.sm},
});
