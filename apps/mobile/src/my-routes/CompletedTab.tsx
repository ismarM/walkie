import { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { formatHikingDistance, formatHikingDuration, formatSlovenianNumber, hikeDistanceMeters, hikeYear, hikeYears, trackLine, yearTotals, type FinishedHike } from '@walkie/shared';
import { Button, Card, Icon } from '../components/ui';
import { useHike } from '../hike/HikeProvider';
import { SummaryRows } from '../hike/HikeScreen';
import { dateOf, hikeStrings } from '../hike/hike-strings';
import { myRoutesStrings as t } from '../strings';
import { colors, spacing, typography } from '../theme';
import { EmptyState, LoadingState, Problem, RouteRow, Thumb } from './parts';

/** UI1 §3.3 "Opravljeni": totals of a year and the finished hikes kept on this phone (F7 D8). Nothing is uploaded. */
export function CompletedTab({active}: {active: boolean}) {
  const {store, uid, snapshot} = useHike();
  const [hikes, setHikes] = useState<FinishedHike[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [opened, setOpened] = useState<string | null>(null);
  const [chosenYear, setChosenYear] = useState<number | null>(null);
  const [choosing, setChoosing] = useState(false);
  const load = useCallback(() => store.listFinished(uid).then(list => { setHikes(list); setFailed(false); }, () => setFailed(true)), [store, uid]);
  useEffect(() => { if (active) void load(); }, [active, load, snapshot.phase]);
  const years = useMemo(() => hikeYears(hikes ?? []), [hikes]);
  const year = chosenYear !== null && years.includes(chosenYear) ? chosenYear : years[0] ?? null;
  const shown = useMemo(() => (hikes ?? []).filter(hike => hikeYear(hike) === year).map(hike => ({hike, line: trackLine(hike)})), [hikes, year]);

  const confirm = (title: string, body: string, run: () => Promise<unknown>) => Alert.alert(title, body, [{text: hikeStrings.cancel, style: 'cancel'},
    {text: hikeStrings.delete, style: 'destructive', onPress: () => { void run().then(load, () => setFailed(true)); }}]);
  const problem = failed && <Problem message={hikeStrings.listError} onRetry={() => void load()} />;
  if (hikes === null) return problem || <LoadingState text={t.loadingHikes} />;
  if (year === null) return problem || <EmptyState icon="hiking" text={hikeStrings.historyEmpty} />;

  const totals = yearTotals(hikes, year);
  const several = years.length > 1;
  const heading = <><Text accessibilityRole={several ? undefined : 'header'} style={typography.section}>{t.year(year)}</Text>
    {several && <Icon name={choosing ? 'chevron-up' : 'chevron-down'} size={26} />}</>;
  const ascentLabel = totals.hikesWithAscent === totals.hikes ? t.ascent : t.partialAscent(totals.hikesWithAscent, totals.hikes);
  return <>
    {problem}
    <Card><View testID="year-totals" style={styles.totals}>
      {several ? <Pressable accessibilityRole="button" accessibilityLabel={t.chooseYear(year)} accessibilityState={{expanded: choosing}} onPress={() => setChoosing(value => !value)}
        style={({pressed}) => [styles.year, pressed && styles.pressed]}>{heading}</Pressable> : <View style={styles.year}>{heading}</View>}
      {several && choosing && <View style={styles.years}>{years.map(value => <Pressable key={value} accessibilityRole="button" accessibilityLabel={t.year(value)}
        accessibilityState={{selected: value === year}} onPress={() => { setChosenYear(value); setChoosing(false); setOpened(null); }}
        style={[styles.yearChip, value === year && styles.yearSelected]}><Text style={[styles.yearText, value === year && styles.yearTextSelected]}>{value}</Text></Pressable>)}</View>}
      <View style={styles.metrics}>
        <Metric value={formatSlovenianNumber(totals.hikes)} label={t.hikes(totals.hikes)} />
        <Metric value={formatHikingDistance(totals.distanceMeters)} label={t.distance} />
        <Metric value={totals.ascentMeters === null ? '—' : `${formatSlovenianNumber(Math.round(totals.ascentMeters))} m`} label={ascentLabel} />
      </View>
    </View></Card>
    <Card style={styles.list}>{shown.map(({hike, line}, index) => {
      const {name} = hike.plan, date = dateOf(hike.summary.startedAt), distance = formatHikingDistance(hikeDistanceMeters(hike));
      // At least one minute, as in the hike summary.
      const moving = formatHikingDuration(Math.max(60, hike.summary.movingSeconds));
      return <View key={hike.id} testID={`hike-record-${hike.id}`}>
        <RouteRow first={index === 0} thumb={<Thumb line={line} icon="hiking" />} title={name} figures={`${distance} · ${moving}`} note={date} label={t.openHike(name)}
          spoken={`${distance}. ${hikeStrings.summaryMoving}: ${moving}. ${date}`} expanded={opened === hike.id} onPress={() => setOpened(opened === hike.id ? null : hike.id)} />
        {opened === hike.id && <View style={styles.summary}><SummaryRows hike={hike} />
          <Button title={hikeStrings.deleteTrack} label={t.deleteHike(name)} variant="ghost" icon="trash-can-outline"
            onPress={() => confirm(hikeStrings.deleteTrackTitle, hikeStrings.deleteTrackBody, () => store.deleteFinished(uid, hike.id))} />
        </View>}
      </View>;
    })}</Card>
    <Text style={[typography.caption, styles.note]}>{hikeStrings.historyNote}</Text>
    {hikes.length > 1 && <Button title={hikeStrings.deleteAll} variant="ghost" icon="trash-can-outline"
      onPress={() => confirm(hikeStrings.deleteAllTitle, hikeStrings.deleteAllBody, () => store.deleteAllFinished(uid))} />}
  </>;
}
function Metric({value, label}: {value: string; label: string}) {
  return <View accessible accessibilityLabel={`${label}: ${value}`} style={styles.metric}><Text style={typography.metric}>{value}</Text><Text style={typography.caption}>{label}</Text></View>;
}
const styles = StyleSheet.create({
  totals: {gap: spacing.md}, year: {flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm, minHeight: 48}, pressed: {opacity: 0.6},
  years: {flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm}, yearChip: {minHeight: 48, minWidth: 72, paddingHorizontal: spacing.md, borderRadius: 24, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.soft},
  yearSelected: {backgroundColor: colors.primary}, yearText: {...typography.heading, color: colors.primary}, yearTextSelected: {color: colors.onForest},
  metrics: {flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md}, metric: {flexGrow: 1, flexBasis: 90, gap: 2},
  list: {paddingVertical: spacing.xs, gap: 0}, summary: {paddingBottom: spacing.md, gap: spacing.sm}, note: {textAlign: 'center'},
});
