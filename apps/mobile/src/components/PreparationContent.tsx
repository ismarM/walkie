import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { CHECKLIST_DISCLAIMER, CHECKLIST_GUIDANCE, CHECKLIST_NOTE_TEXT, type ChecklistGroup, type ChecklistItemId, type PreparationChecklist,
  type ScheduleWeather, type SelectedRouteSnapshot } from '@walkie/shared';
import { colors, radii, spacing, typography } from '../theme';
import { Disclosure } from './ui';

const groupTitle: Record<ChecklistGroup, string> = {clothing: 'Oblačila', gear: 'Oprema in hrana'};
const toggle = (current: Set<ChecklistItemId>, id: ChecklistItemId) => {
  const next = new Set(current); if (next.has(id)) next.delete(id); else next.add(id); return next;
};

/** F5R: deterministic clothing and packing checklist. Ticks are keyed by rule ID and owned by the plan's schedule
 * session (persisted for saved plans), so a recalculated list keeps the items that still apply. Every item can show
 * why it is on the list. */
export function PreparationChecklistCard({checklist, packed, onPackedChange}: {checklist: PreparationChecklist;
  packed: readonly ChecklistItemId[]; onPackedChange: (items: ChecklistItemId[]) => void}) {
  const checked = new Set(packed);
  const [expanded, setExpanded] = useState<Set<ChecklistItemId>>(() => new Set());
  const {items, notes} = checklist;
  const setChecked = (update: (current: Set<ChecklistItemId>) => Set<ChecklistItemId>) => onPackedChange([...update(checked)]);
  const done = items.filter(item => checked.has(item.id)).length;
  return <View style={styles.checklist} testID="preparation-checklist">
    <Text accessibilityRole="header" style={typography.heading}>Kaj vzeti s seboj</Text>
    <Text style={typography.caption} testID="checklist-guidance">{CHECKLIST_GUIDANCE} Pri vsaki stvari tapni »Zakaj?«.</Text>
    <Text accessibilityLiveRegion="polite" style={styles.progressText}>{done}/{items.length} pripravljeno</Text>
    <View accessible accessibilityRole="progressbar" accessibilityLabel="Pripravljena oprema"
      accessibilityValue={{min: 0, max: items.length, now: done}} style={styles.track}>
      <View style={[styles.fill, {width: `${items.length ? done / items.length * 100 : 0}%`}]} />
    </View>
    {(['clothing', 'gear'] as const).map(group => <View key={group} style={styles.group} testID={`checklist-${group}`}>
      <Text accessibilityRole="header" style={styles.groupTitle}>{groupTitle[group]}</Text>
      {items.filter(item => item.group === group).map(item => <View key={item.id} style={styles.item} testID={`checklist-item-${item.id}`}>
        <View style={styles.row}>
          <Pressable accessibilityRole="checkbox" accessibilityLabel={item.label} accessibilityState={{checked: checked.has(item.id)}}
            onPress={() => setChecked(current => toggle(current, item.id))} style={styles.checkbox}>
            <View style={[styles.square, checked.has(item.id) && styles.squareSelected]}>
              <Text accessible={false} style={styles.mark}>{checked.has(item.id) ? '✓' : ''}</Text>
            </View>
            <Text style={styles.title}>{item.label}</Text>
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel={`Zakaj: ${item.label}`} accessibilityState={{expanded: expanded.has(item.id)}}
            onPress={() => setExpanded(current => toggle(current, item.id))} style={styles.reasonButton}>
            <Text style={typography.caption}>{expanded.has(item.id) ? 'Manj −' : 'Zakaj? +'}</Text>
          </Pressable>
        </View>
        {expanded.has(item.id) && item.reasons.map(reason => <Text key={reason} style={styles.reason}>{reason}</Text>)}
      </View>)}
    </View>)}
    {notes.map(note => <Text key={note} style={styles.note} testID={`checklist-note-${note}`}>{CHECKLIST_NOTE_TEXT[note]}</Text>)}
  </View>;
}

export function PreparationDetails({route, weather}: {route: SelectedRouteSnapshot; weather: ScheduleWeather | null}) {
  return <Disclosure title="Viri in omejitve">
    <Text style={typography.caption}>{CHECKLIST_DISCLAIMER}</Text>
    <Text style={typography.caption}>Priprava uporablja točno izbrano pot (točke, odseke, postanke in odmore), čas odhoda in urne napovedi ob prihodih. Pot se pri tem ne izračuna znova. Umetna inteligenca se ne uporablja.</Text>
    <Text style={typography.caption}>{route.stats.statsSource === 'catalogue-geometry'
      ? route.durationModel ? 'Ocena trajanja: izračun iz dolžine, vzpona in spusta izmerjene poti (12 min/km, 12 min na 100 m vzpona, 5 min na 100 m spusta), prilagojen izbranemu tempu. Približno: pri preverjanju na 91 poteh je bila ocena v 8 od 10 primerov znotraj ±25 % objavljenih slovenskih časov, v povprečju je nekoliko počasnejša (okoli +5 %). Preverjanje temelji večinoma na enem viru objavljenih časov. Ne upošteva razmer, tehničnih odsekov ali tvoje kondicije.'
        : 'Ocena trajanja za to pot ni na voljo, zato je ne prikazujemo.'
      : `Ocena trajanja: ${route.stats.statsSource === 'ors' ? 'ocena poti openrouteservice' : 'izračun iz GPX'}, prilagojena izbranemu tempu (približno, ni preverjena).`}</Text>
    {weather && weather.status !== 'unavailable' && <Text style={typography.caption}>Napoved: Open-Meteo, urne vrednosti ob prihodih na točke; pridobljeno {weather.retrievedAt.slice(0, 16).replace('T', ' ')} UTC.</Text>}
    <Text style={typography.caption}>{route.geometryOrigin === 'catalogue-osm' ? 'Viri: pot iz kataloga (OpenStreetMap, višine GURS) · Open-Meteo · © OpenStreetMap contributors. Pot je nepregledana.' : 'Viri: openrouteservice · Open-Meteo · © OpenStreetMap contributors.'}</Text>
    <Text style={typography.caption}>Podatki o točkah ne potrjujejo dostopa, odpiralnega časa, varnosti vode ali razpoložljivosti zavetja.</Text>
  </Disclosure>;
}
const styles = StyleSheet.create({
  checklist: {gap: spacing.sm, padding: spacing.md, backgroundColor: colors.surface, borderRadius: radii.card},
  progressText: {...typography.body, fontWeight: '700'},
  track: {height: spacing.sm, borderRadius: spacing.xs, backgroundColor: colors.divider, overflow: 'hidden'},
  fill: {height: '100%', backgroundColor: colors.primary},
  group: {gap: spacing.xs, paddingTop: spacing.xs},
  groupTitle: {...typography.overline, color: colors.primary},
  item: {gap: spacing.xs, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.divider, paddingBottom: spacing.xs},
  row: {flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs},
  checkbox: {minHeight: 48, minWidth: 48, flexBasis: 120, flexGrow: 1, flexDirection: 'row', alignItems: 'center', gap: spacing.sm},
  title: {...typography.body, flex: 1, flexShrink: 1, fontWeight: '700'},
  square: {minWidth: 28, minHeight: 28, alignItems: 'center', justifyContent: 'center', borderRadius: spacing.xs, borderWidth: 1, borderColor: colors.border},
  squareSelected: {backgroundColor: colors.primary, borderColor: colors.primary},
  mark: {...typography.body, color: colors.surface},
  reasonButton: {minHeight: 48, minWidth: 48, justifyContent: 'center', paddingHorizontal: spacing.sm},
  reason: {...typography.body, paddingLeft: 36},
  note: {...typography.caption, paddingTop: spacing.xs},
});
