import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { ASCENT_BANDS, HIKING_AREA_LABELS, LENGTH_BANDS, NO_FILTERS, type HikingArea, type RouteFilters } from '@walkie/shared';
import { isFiltered, LEVELS, toggle } from '../catalogue/discover-filters';
import { allRoutesStrings as t } from '../strings';
import { colors, spacing, typography } from '../theme';
import { Sheet } from './Sheet';
import { Button } from './ui';

function Choice({label, selected, onPress}: {label: string; selected: boolean; onPress: () => void}) {
  return <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{selected}} onPress={onPress}
    style={({pressed}) => [styles.choice, selected && styles.chosen, pressed && {opacity: 0.8}]}>
    <Text style={[styles.choiceText, selected && styles.chosenText]}>{label}</Text></Pressable>;
}
function Group({title, children}: {title: string; children: React.ReactNode}) {
  return <View style={styles.group}><Text accessibilityRole="header" style={typography.heading}>{title}</Text><View style={styles.choices}>{children}</View></View>;
}

/** UI4 §3.4. The choices are a draft: only the button applies them. `count` must be the number of routes the list would show. */
export function FilterSheet({filters, areas, count, onApply, onClose}: {
  filters: RouteFilters; areas: readonly HikingArea[]; count: (filters: RouteFilters) => number; onApply: (filters: RouteFilters) => void; onClose: () => void;
}) {
  const [draft, setDraft] = useState(filters);
  const set = (patch: Partial<RouteFilters>) => setDraft(current => ({...current, ...patch}));
  const found = count(draft);
  return <Sheet testID="discover-filters-panel" title={t.filters} closeLabel={t.close} onClose={onClose} footer={<>
    <Button title={t.apply(found)} disabled={found === 0} onPress={() => onApply(draft)} />
    <Button title={t.clear} variant="ghost" disabled={!isFiltered(draft)} onPress={() => setDraft(NO_FILTERS)} />
  </>}>
    <Group title={t.area}>{areas.map(area => <Choice key={area} label={HIKING_AREA_LABELS[area].name} selected={draft.areas.includes(area)} onPress={() => set({areas: toggle(draft.areas, area)})} />)}</Group>
    <Group title={t.length}>{LENGTH_BANDS.map(band => <Choice key={band.id} label={band.label} selected={draft.length === band.id} onPress={() => set({length: draft.length === band.id ? null : band.id})} />)}</Group>
    <Group title={t.level}>{LEVELS.map(level => <Choice key={level.id} label={level.label} selected={draft.levels.includes(level.id)} onPress={() => set({levels: toggle(draft.levels, level.id)})} />)}</Group>
    <Group title={t.ascent}>{ASCENT_BANDS.map(band => <Choice key={band.id} label={band.label} selected={draft.ascent === band.id} onPress={() => set({ascent: draft.ascent === band.id ? null : band.id})} />)}</Group>
  </Sheet>;
}
const styles = StyleSheet.create({
  group: {gap: spacing.sm}, choices: {flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm},
  choice: {minHeight: 48, justifyContent: 'center', paddingHorizontal: spacing.lg, borderRadius: 24, backgroundColor: colors.soft}, chosen: {backgroundColor: colors.primary},
  choiceText: {fontSize: 15, lineHeight: 20, fontWeight: '600', color: colors.primary}, chosenText: {color: colors.onForest},
});
