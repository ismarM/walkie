import { useState } from 'react';
import { Alert, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { hikeSourceFromStored, packingCount, type HikeSource, type PlanFigures, type StoredPlan } from '@walkie/shared';
import { Button, Card, InlineStatus } from '../components/ui';
import { STATUS_TEXT, type LineStatus } from '../components/RouteStatusChip';
import { RouteTrace } from '../components/RouteTrace';
import { usePackingProgress } from '../packing-progress';
import { usePlansStore } from '../saved/PlansStoreProvider';
import { myRoutesStrings as t } from '../strings';
import { colors, spacing, typography } from '../theme';
import { figuresLine, planDateLabel } from './format';
import { EmptyState, IconAction, LoadingState, Problem, RouteRow, Thumb, StatusLabel } from './parts';
import { useOpenPlan, useStoredPlans, type OpenPlanProps } from './stored-plans';

export type PlansTabProps = OpenPlanProps & {
  /** F7: the plan's own stored line is used; nothing is recalculated. */
  onStartHike: (source: HikeSource | null) => void;
  onFind: () => void;
};
const startSource = (stored: StoredPlan): HikeSource | null => { try { return hikeSourceFromStored(stored, Date.now()); } catch { return null; } };

/** UI1 §3.2 "Načrti": the next hike as a large card, the other plans as rows. */
export function PlansTab({onStartHike, onFind, ...opening}: PlansTabProps) {
  const store = usePlansStore();
  const packing = usePackingProgress();
  const {plannerSave} = opening, open = useOpenPlan(opening);
  const {width} = useWindowDimensions();
  const [error, setError] = useState<string | null>(null);
  const {items, readable, next, others} = useStoredPlans(store.records);
  const itemOf = (stored: StoredPlan) => readable.find(item => item.stored === stored)!;
  const broken = [...items].flatMap(([id, item]) => item.stored ? [] : [{id, message: item.message}]);

  const start = (stored: StoredPlan) => onStartHike(startSource(stored));
  async function remove(id: string) {
    try { await store.write(id, '', true); packing?.remove(id); plannerSave.release(id); setError(null); } catch { setError(t.deleteFailed); }
  }
  function options(stored: StoredPlan) {
    const {id, name} = stored.plan;
    Alert.alert(name, undefined, [
      // A catalogue route keeps its own line; its other choices are on "Priprava".
      ...(stored.kind === 'ors' ? [{text: t.edit, onPress: () => open(stored, true)}] : []),
      {text: t.start, onPress: () => start(stored)},
      {text: t.delete, style: 'destructive', onPress: () => Alert.alert(t.deleteTitle, name, [{text: t.cancel, style: 'cancel'}, {text: t.delete, style: 'destructive', onPress: () => void remove(id)}])},
      {text: t.cancel, style: 'cancel'},
    // Android shows three buttons at most, so there the dialog closes with Back or a tap outside.
    ], {cancelable: true});
  }
  const testID = (stored: StoredPlan) => `${stored.kind === 'ors' ? 'saved-plan' : 'saved-trail'}-${stored.plan.id}`;
  const menu = (stored: StoredPlan) => <IconAction icon="dots-horizontal" label={t.options(stored.plan.name)} onPress={() => options(stored)} />;
  const line = (figures: PlanFigures | null) => figures ? figuresLine(figures) : null;
  // UI2 §3.6: the same list and ticks as on "Priprava"; no count while the ticks are still being read.
  const nextList = next && packing?.loaded !== false ? itemOf(next).checklist : null;
  const nextCount = next && nextList ? packingCount(nextList, packing?.get(next.plan.id) ?? []) : null;
  const nextItem = next ? itemOf(next) : null, nextFigures = nextItem ? line(nextItem.figures) : null;
  const traceWidth = Math.max(200, width - 2 * spacing.lg);

  return <>
    {store.problem && <Problem message={store.status} busy={store.busy} onRetry={() => void store.retry()} />}
    {error && <InlineStatus kind="error" message={error} />}
    {next && nextItem && <Card style={styles.next}><View testID={testID(next)}>
      <View testID="next-hike" style={styles.band}>
        <RouteTrace overview={nextItem.line} width={traceWidth} height={BAND} pad={22} maxPoints={90} />
      </View>
      <View style={styles.nextBody}>
        <View style={styles.nextHead}>
          <View style={styles.nextText}>
            <Text style={styles.date}>{planDateLabel(next)}</Text>
            <Text accessibilityRole="header" style={typography.section}>{next.plan.name}</Text>
            {nextFigures && <Text accessibilityLabel={nextFigures.spoken} style={typography.body}>{nextFigures.text}</Text>}
            {statusOf(next) && <StatusLabel status={statusOf(next)!} />}
          </View>
          {menu(next)}
        </View>
        <View style={styles.buttons}>
          <View style={styles.button}><Button title={nextCount ? t.prepare(nextCount.done, nextCount.total) : t.prepareOnly}
            label={nextCount ? `${t.openPlan(next.plan.name)}. ${t.packed(nextCount.done, nextCount.total)}` : t.openPlan(next.plan.name)} variant="secondary" onPress={() => open(next)} /></View>
          <View style={styles.button}><Button title={t.start} label={t.startPlan(next.plan.name)} icon="play" onPress={() => start(next)} /></View>
        </View>
      </View>
    </View></Card>}
    {others.length + broken.length > 0 && <Card style={styles.list}>
      {others.map((stored, index) => {
        const item = itemOf(stored), figures = line(item.figures), date = planDateLabel(stored), status = statusOf(stored);
        return <RouteRow key={stored.plan.id} testID={testID(stored)} first={index === 0} thumb={<Thumb line={item.line} />} title={stored.plan.name}
          figures={figures?.text} note={date} status={status} label={t.openPlan(stored.plan.name)}
          spoken={[figures?.spoken, date, status && STATUS_TEXT[status].label].filter(Boolean).join('. ')} onPress={() => open(stored)} action={menu(stored)} />;
      })}
      {broken.map(({id, message}, index) => <RouteRow key={id} testID={`saved-broken-${id}`} first={others.length + index === 0} thumb={<Thumb icon="file-alert-outline" />} title={message} label={message} />)}
    </Card>}
    {store.records.length === 0 && (store.ready && store.synced ? <EmptyState icon="map-marker-path" text={t.emptyPlans} onFind={onFind} />
      : store.problem ? null : <LoadingState text={t.loadingPlans} />)}
  </>;
}
const BAND = 150;
/** A plan on its own line says what is known about that line; a calculated plan has no label. */
const statusOf = (stored: StoredPlan): LineStatus | null => stored.kind !== 'catalogue-trail' ? null : stored.plan.trail.status === 'reviewed' ? 'verified' : 'unreviewed';
const styles = StyleSheet.create({
  next: {padding: 0, gap: 0}, band: {height: BAND, backgroundColor: colors.mint, borderTopLeftRadius: 22, borderTopRightRadius: 22, overflow: 'hidden'},
  nextBody: {padding: spacing.lg, gap: spacing.md}, nextHead: {flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm}, nextText: {flex: 1, gap: spacing.xs},
  date: {fontSize: 14, lineHeight: 19, fontWeight: '700', color: colors.route},
  buttons: {flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm}, button: {flexGrow: 1, flexBasis: 140},
  list: {paddingVertical: spacing.xs, paddingRight: spacing.sm, gap: 0},
});
