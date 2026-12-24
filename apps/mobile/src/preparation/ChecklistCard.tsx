import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { CHECKLIST_GUIDANCE, CHECKLIST_NOTE_TEXT, packingCount, type ChecklistItemId, type PreparationChecklist } from '@walkie/shared';
import { Card, Icon } from '../components/ui';
import { prepStrings as t } from '../strings';
import { colors, spacing, typography } from '../theme';

/** F5R checklist as one flat list. Ticks are keyed by rule ID and owned by the plan's schedule session (persisted for saved plans),
 * so a recalculated list keeps the items that still apply. The info button says why an item is on the list. */
export function ChecklistCard({checklist, packed, onPackedChange}: {checklist: PreparationChecklist; packed: readonly ChecklistItemId[]; onPackedChange: (items: ChecklistItemId[]) => void}) {
  const [open, setOpen] = useState<readonly ChecklistItemId[]>([]);
  const flip = (list: readonly ChecklistItemId[], id: ChecklistItemId) => list.includes(id) ? list.filter(entry => entry !== id) : [...list, id];
  const {done, total} = packingCount(checklist, packed);
  return <Card style={styles.card}><View testID="preparation-checklist">
    <View style={styles.head}>
      <Text accessibilityRole="header" style={typography.section}>{t.gear}</Text>
      <Text testID="packed-count" accessibilityLiveRegion="polite" accessibilityLabel={t.packed(done, total)} style={styles.count}>{done}/{total}</Text>
    </View>
    {checklist.items.map((item, index) => {
      const checked = packed.includes(item.id), expanded = open.includes(item.id);
      return <View key={item.id} testID={`checklist-item-${item.id}`} style={index > 0 && styles.divided}>
        <View style={styles.row}>
          <Pressable accessibilityRole="checkbox" accessibilityLabel={item.label} accessibilityState={{checked}} onPress={() => onPackedChange(flip(packed, item.id))} style={styles.check}>
            <View style={[styles.square, checked && styles.squareOn]}>{checked && <Icon name="check-bold" size={16} color={colors.surface} />}</View>
            <Text style={styles.label}>{item.label}</Text>
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel={t.why(item.label)} accessibilityState={{expanded}} onPress={() => setOpen(flip(open, item.id))} style={styles.why}>
            <Icon name={expanded ? 'chevron-up' : 'information-outline'} color={colors.muted} />
          </Pressable>
        </View>
        {expanded && <View style={styles.reasons}>
          {item.detail && <Text style={styles.detail}>{item.detail}</Text>}
          {item.reasons.map(reason => <Text key={reason} style={typography.body}>{reason}</Text>)}
        </View>}
      </View>;
    })}
  </View>
    {checklist.notes.map(note => <Text key={note} style={typography.caption} testID={`checklist-note-${note}`}>{CHECKLIST_NOTE_TEXT[note]}</Text>)}
    <Text style={typography.caption} testID="checklist-guidance">{CHECKLIST_GUIDANCE}</Text>
  </Card>;
}
const styles = StyleSheet.create({
  card: {gap: spacing.sm}, head: {flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm, marginBottom: spacing.xs},
  count: {...typography.heading, color: colors.muted, fontVariant: ['tabular-nums']}, divided: {borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.divider},
  row: {flexDirection: 'row', alignItems: 'center'}, check: {flex: 1, minHeight: 48, minWidth: 48, flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: spacing.xs},
  square: {width: 24, height: 24, borderRadius: 6, borderWidth: 2, borderColor: colors.border, alignItems: 'center', justifyContent: 'center'}, squareOn: {backgroundColor: colors.route, borderColor: colors.route},
  label: {...typography.body, fontWeight: '600', flex: 1}, why: {minWidth: 48, minHeight: 48, alignItems: 'center', justifyContent: 'center'},
  reasons: {paddingLeft: 36, paddingBottom: spacing.sm, gap: 2}, detail: {...typography.body, fontWeight: '600'},
});
