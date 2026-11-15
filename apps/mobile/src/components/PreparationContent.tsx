import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { formatSlovenianNumber, type PreparationNoticeCode } from '@walkie/shared';
import type { PreparationResult } from '../preparation-api';
import { preparationTimeMessage, preparationTopics, uniqueText } from '../preparation-presentation';
import { colors, radii, spacing, typography } from '../theme';
import { Disclosure } from './ui';

const difference = 'Podatki za pripravo z UI so bili pridobljeni znova in se lahko razlikujejo od prikazanega načrta.';
const dailyLimitation = 'Vrednosti so dnevne najvišje napovedi; ne opisujejo vremena ob določeni uri pohoda.';
const safety = 'Priprava, ustvarjena z UI, je lahko napačna ali nepopolna in ni strokovno priporočilo za varnost v gorah. Pred odhodom preverite uradno vremensko napoved, stanje poti in lokalna navodila.';
const noticeText: Record<Exclude<PreparationNoticeCode, 'POIS_TRUNCATED'>, string> = {
  WEATHER_UNAVAILABLE: 'Vremenska napoved ni na voljo; vremensko prilagojenih predlogov ni.',
  POIS_UNAVAILABLE: 'Podatki o točkah ob poti niso na voljo.',
  NO_POIS_FOUND: 'V bližini poti ni bilo najdenih točk za pripravo.',
  ELEVATION_UNAVAILABLE: 'Podatek o višinskem vzponu ni na voljo.',
};
const poiTypes = {mountain_hut: 'planinska koča', drinking_water: 'pitna voda', shelter: 'zavetje', viewpoint: 'razgledna točka'};
function Items({items}: {items: string[]}) {
  return <>{items.map((item,index) => <Text key={index} style={typography.body}>• {item}</Text>)}</>;
}
function EquipmentChecklist({equipment}: {equipment: PreparationResult['suggestions']['equipment']}) {
  const [checked, setChecked] = useState<Set<number>>(() => new Set());
  const [expanded, setExpanded] = useState<Set<number>>(() => new Set());
  const toggle = (current: Set<number>, index: number) => {
    const next = new Set(current);if (next.has(index)) next.delete(index);else next.add(index);return next;
  };
  return <View style={styles.checklist}>
    <Text accessibilityRole="header" style={typography.heading}>Priporočena oprema</Text>
    <View style={styles.progressHeader}>
      <Text accessibilityLiveRegion="polite" style={typography.heading}>{checked.size}/{equipment.length} pripravljeno</Text>
    </View>
    <View accessible accessibilityRole="progressbar" accessibilityLabel="Pripravljena oprema"
      accessibilityValue={{min:0,max:equipment.length,now:checked.size}} style={styles.track}>
      <View style={[styles.fill,{width:`${checked.size / equipment.length * 100}%`}]} />
    </View>
    {equipment.map((entry,index) => <View key={index} style={styles.checklistItem}>
      <View style={styles.checklistRow}>
        <Pressable accessibilityRole="checkbox" accessibilityLabel={entry.item} accessibilityState={{checked:checked.has(index)}}
          onPress={() => setChecked(current => toggle(current,index))} style={styles.checkbox}>
          <View style={[styles.checkSquare,checked.has(index) && styles.checkSquareSelected]}>
            <Text accessible={false} style={styles.checkMark}>{checked.has(index) ? '✓' : ''}</Text>
          </View>
          <Text style={styles.checkTitle}>{entry.item}</Text>
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel={`Razlog za opremo ${index + 1}: ${entry.item}`}
          accessibilityState={{expanded:expanded.has(index)}} onPress={() => setExpanded(current => toggle(current,index))} style={styles.reasonButton}>
          <Text style={typography.caption}>{expanded.has(index) ? 'Manj −' : 'Zakaj? +'}</Text>
        </Pressable>
      </View>
      {expanded.has(index) && <Text style={typography.body}>{entry.reason}</Text>}
    </View>)}
  </View>;
}
export function PreparationContent({result}: {result: PreparationResult}) {
  const {context,source} = result;
  const suggestions = result.dto.suggestions;
  const topics = preparationTopics(suggestions);
  const warnings = uniqueText(suggestions.warnings);
  const weather = uniqueText(suggestions.weatherConsiderations).filter(text => !warnings.includes(text) && text !== suggestions.summary);
  const deficit = context.preferences.availableMinutes !== null && context.route.durationSeconds >= context.preferences.availableMinutes * 60;
  return <View style={styles.sections}>
    <View style={styles.provenance}>
      <Text accessibilityRole="header" style={typography.heading}>{source === 'mock' ? 'Demonstracijska priprava' : 'Priprava, ustvarjena z UI'}</Text>
      <Text style={typography.caption}>{source === 'mock'
        ? 'Demonstracijski podatki — odgovor ni bil ustvarjen z resničnim modelom UI.' : 'MISTRAL · predlogi UI'}</Text>
      {!warnings.includes(suggestions.summary) && <Text style={typography.body}>{suggestions.summary}</Text>}
    </View>
    {context.preferences.availableMinutes !== null && <View style={[styles.time,deficit && styles.warning]} testID="preparation-time">
      <Text accessibilityRole="header" style={styles.noticeTitle}>Čas za pohod — primerjava podatkov</Text>
      <Text accessibilityLiveRegion="polite" style={typography.body}>{preparationTimeMessage(context.route.durationSeconds,context.preferences.availableMinutes)}</Text>
    </View>}
    {warnings.length > 0 && <View style={[styles.time,styles.warning]}>
      <Text accessibilityRole="header" style={styles.noticeTitle}>Opozorila UI</Text>
      <Items items={warnings} />
    </View>}
    <EquipmentChecklist equipment={suggestions.equipment} />
    {topics.food.length > 0 && <Disclosure title="Hrana in hidracija"><Items items={topics.food} /></Disclosure>}
    {topics.firstAid.length > 0 && <Disclosure title="Prva pomoč"><Items items={topics.firstAid} /></Disclosure>}
    {topics.tips.length > 0 && <Disclosure title="Nasveti za pripravo"><Items items={topics.tips} /></Disclosure>}
    {weather.length > 0 && <Disclosure title="Vreme — predlogi UI">
      <Items items={weather} />
    </Disclosure>}
    {suggestions.poiSuggestions.length > 0 && <Disclosure title="Postanki ob poti — predlogi UI">{suggestions.poiSuggestions.map(entry => {
      const poi = context.pointsOfInterest.items.find(item => item.id === entry.poiId)!;
      return <View key={entry.poiId} style={styles.item}>
        <Text style={styles.noticeTitle}>{poi.name} ({poiTypes[poi.type]})</Text><Text style={typography.body}>{entry.suggestion}</Text>
      </View>;
    })}</Disclosure>}
  </View>;
}

export function PreparationDetails({result}: {result?: PreparationResult}) {
  const number = formatSlovenianNumber;
  const context = result?.context;
  const suggestions = result?.dto.suggestions;
  const shown = new Set(suggestions ? [suggestions.summary,...suggestions.warnings,...suggestions.tips,...suggestions.weatherConsiderations,
    ...suggestions.equipment.map(entry => entry.reason)] : []);
  const notices = (result?.noticeCodes ?? []).map(code => code === 'POIS_TRUNCATED'
    ? `Priprava z UI upošteva 10 od ${number(context!.pointsOfInterest.items.length + context!.pointsOfInterest.omittedCount)} razpoložljivih točk.` : noticeText[code]);
  const fixed = new Set([safety,...notices,...(context?.weather.samples.length ? [dailyLimitation] : [])]);
  const limitations = uniqueText(suggestions?.limitations ?? []).filter(text => !shown.has(text) && !fixed.has(text));
  return <Disclosure title="Viri in omejitve">
    {!shown.has(safety) && <Text style={typography.caption}>{safety}</Text>}
    <Text style={typography.caption}>Pri pripravi uporabimo izhodišče, cilj, datum, podatke o poti, do tri vremenske napovedi, do deset točk ob poti in vaše izbire. Če predloge ustvari Mistral, prejme tudi te podatke.</Text>
    {context && <>
      <Text style={typography.caption}>{difference}</Text>
      <Text style={typography.caption}>Datum pohoda: {context.hike.date}</Text>
      {limitations.length > 0 && <><Text style={styles.noticeTitle}>Omejitve predlogov UI</Text><Items items={limitations} /></>}
      {notices.filter(text => !shown.has(text)).map(text => <Text key={text} style={typography.caption}>{text}</Text>)}
      <Text style={styles.noticeTitle}>Izhodišče in cilj</Text>
      <Text style={typography.caption}>Izhodišče: {number(context.hike.start.latitude,4)}; {number(context.hike.start.longitude,4)}</Text>
      <Text style={typography.caption}>Cilj: {number(context.hike.end.latitude,4)}; {number(context.hike.end.longitude,4)}</Text>
      {context.weather.samples.length > 0 && <>
        <Text style={styles.noticeTitle}>Vremenska napoved — dnevne najvišje vrednosti</Text>
        {!shown.has(dailyLimitation) && <Text style={typography.caption}>{dailyLimitation}</Text>}
        {context.weather.samples.map((sample,index) => <View key={index} style={styles.item}>
          <Text style={typography.caption}>Napoved {number(index+1)} · {number(sample.latitude,4)}; {number(sample.longitude,4)}</Text>
          <Text style={typography.body}>Dnevne najvišje vrednosti: temperatura {number(sample.temperatureC,1)} °C; verjetnost padavin {number(sample.precipitationProbability)} %; veter {number(sample.windSpeedKmh)} km/h</Text>
        </View>)}
      </>}
      {context.pointsOfInterest.items.filter(poi => !suggestions?.poiSuggestions.some(entry => entry.poiId === poi.id)).map(poi =>
        <Text style={typography.caption} key={poi.id}>{poi.name} · {poiTypes[poi.type]}</Text>)}
    </>}
    <Text style={typography.caption}>Viri: openrouteservice · Open-Meteo · © OpenStreetMap contributors.</Text>
    <Text style={typography.caption}>Podatki o točkah ne potrjujejo dostopa, odpiralnega časa, varnosti vode ali razpoložljivosti zavetja.</Text>
  </Disclosure>;
}
const styles = StyleSheet.create({
  sections: {gap: spacing.md},
  checklist: {gap:spacing.sm,padding:spacing.md,backgroundColor:colors.surface,borderRadius:radii.card},
  time: {gap:spacing.xs,padding:spacing.sm,borderRadius:radii.control,backgroundColor:colors.soft},
  provenance: {gap:spacing.xs}, warning:{backgroundColor:colors.warning},
  noticeTitle: {...typography.body,fontWeight:'700'}, item:{gap:spacing.xs},
  progressHeader: {flexDirection:'row', flexWrap:'wrap', alignItems:'center', gap:spacing.sm},
  track: {height:spacing.sm, borderRadius:spacing.xs, backgroundColor:colors.divider, overflow:'hidden'},
  fill: {height:'100%', backgroundColor:colors.primary},
  checklistItem: {gap:spacing.xs,borderBottomWidth:StyleSheet.hairlineWidth,borderBottomColor:colors.divider,paddingBottom:spacing.xs}, checklistRow: {flexDirection:'row', flexWrap:'wrap', gap:spacing.xs},
  checkbox: {minHeight:48, minWidth:48, flexBasis:120, flexGrow:1, flexDirection:'row', alignItems:'center', gap:spacing.sm},
  checkTitle: {...typography.body, flex:1, flexShrink:1, fontWeight:'700'},
  checkSquare: {minWidth:28, minHeight:28, alignItems:'center', justifyContent:'center', borderRadius:spacing.xs, borderWidth:1, borderColor:colors.border},
  checkSquareSelected: {backgroundColor:colors.primary, borderColor:colors.primary},
  checkMark: {...typography.body, color:colors.surface},
  reasonButton: {minHeight:48, minWidth:48, justifyContent:'center', paddingHorizontal:spacing.sm},
});
