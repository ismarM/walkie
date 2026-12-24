import { useRef, useState } from 'react';
import { Alert, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { arrangePlans, hikeSourceFromStored, packingCount, parseStoredPlan, planFigures, planLine, storedChecklist, type PreparationChecklist, type HikeSource, type LngLat, type PlanFigures, type SavedPlan, type StoredPlan } from '@walkie/shared';
import { Button, Card, InlineStatus } from '../components/ui';
import { RouteTrace } from '../components/RouteTrace';
import { usePackingProgress } from '../packing-progress';
import { useOptionalHikerProfile } from '../profile/HikerProfileProvider';
import { usePlansStore } from '../saved/PlansStoreProvider';
import type { PlannerSave } from '../saved/use-planner-save';
import { createStrings, myRoutesStrings as t } from '../strings';
import { colors, spacing, typography } from '../theme';
import type { TrailPlanSession } from '../trail/use-trail-plan';
import type { PlanningSession } from '../use-planning-session';
import type { RouteDraftSession } from '../use-route-draft';
import { figuresLine, planDateLabel } from './format';
import { EmptyState, IconAction, LoadingState, Problem, RouteRow, Thumb, UnreviewedChip } from './parts';

export type PlansTabProps = {
  session: PlanningSession; plannerSave: PlannerSave; createSession: RouteDraftSession; trailSession: TrailPlanSession;
  /** UI2: a restored Planner or Create plan opens in "Priprava", or in its editor from "Uredi pot". */
  onOpenPlanner: (edit: boolean) => void; onOpenCreate: (edit: boolean) => void; onOpenTrail: (routeId: string) => void;
  /** F7: the plan's own stored line is used; nothing is recalculated. */
  onStartHike: (source: HikeSource | null) => void;
  onFind: () => void;
};
type Item = {payload: string; stored: StoredPlan; figures: PlanFigures | null; line: LngLat[]; checklist: PreparationChecklist | null} | {payload: string; stored: null; message: string};
function readItem(payload: string): Item {
  const read = parseStoredPlan(payload);
  if (!read.ok) return {payload, stored: null, message: read.reason === 'unreadable' ? t.unreadable : t.unsupported};
  return {payload, stored: read.stored, figures: planFigures(read.stored), line: planLine(read.stored), checklist: storedChecklist(read.stored)};
}
const startSource = (stored: StoredPlan): HikeSource | null => { try { return hikeSourceFromStored(stored, Date.now()); } catch { return null; } };

/** UI1 §3.2 "Načrti": the next hike as a large card, the other plans as rows. */
export function PlansTab({session, plannerSave, onOpenPlanner, createSession, onOpenCreate, trailSession, onOpenTrail, onStartHike, onFind}: PlansTabProps) {
  const store = usePlansStore();
  const packing = usePackingProgress();
  const experience = useOptionalHikerProfile()?.profile?.experience ?? null;
  const {width} = useWindowDimensions();
  const [error, setError] = useState<string | null>(null);
  // Every sync delivers a new records array; a plan is parsed again only when its stored payload changed.
  const cache = useRef(new Map<string, Item>());
  const items = new Map(store.records.map(record => {
    const known = cache.current.get(record.id);
    return [record.id, known?.payload === record.payload ? known : readItem(record.payload)] as const;
  }));
  cache.current = items;
  const readable = [...items.values()].flatMap(item => item.stored ? [item] : []);
  const {next, others} = arrangePlans(readable.map(item => item.stored), Date.now());
  const itemOf = (stored: StoredPlan) => readable.find(item => item.stored === stored)!;
  const broken = [...items].flatMap(([id, item]) => item.stored ? [] : [{id, message: item.message}]);

  function openOrs(plan: SavedPlan, edit: boolean) {
    if (plan.editor === 'create') {
      const apply = () => { createSession.restore(plan); onOpenCreate(edit); };
      if (createSession.draft.points.length) Alert.alert(createStrings.openTitle, createStrings.openBody, [{text: t.cancel, style: 'cancel'}, {text: t.open, onPress: apply}]);
      else apply();
      return;
    }
    const apply = () => { plannerSave.bind(plan, session.restore(plan)); onOpenPlanner(edit); };
    if (session.start || session.end || session.plan) Alert.alert(t.plannerOpenTitle, t.plannerOpenBody, [{text: t.cancel, style: 'cancel'}, {text: t.open, onPress: apply}]);
    else apply();
  }
  function open(stored: StoredPlan, edit = false) {
    if (stored.kind === 'ors') { openOrs(stored.plan, edit); return; }
    trailSession.restore(stored.plan, experience); onOpenTrail(stored.plan.routeId);
  }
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
            {next.kind === 'catalogue-trail' && <UnreviewedChip />}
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
        const item = itemOf(stored), figures = line(item.figures), date = planDateLabel(stored), trail = stored.kind === 'catalogue-trail';
        return <RouteRow key={stored.plan.id} testID={testID(stored)} first={index === 0} thumb={<Thumb line={item.line} />} title={stored.plan.name}
          figures={figures?.text} note={date} unreviewed={trail} label={t.openPlan(stored.plan.name)}
          spoken={[figures?.spoken, date, trail ? 'Nepregledano' : null].filter(Boolean).join('. ')} onPress={() => open(stored)} action={menu(stored)} />;
      })}
      {broken.map(({id, message}, index) => <RouteRow key={id} testID={`saved-broken-${id}`} first={others.length + index === 0} thumb={<Thumb icon="file-alert-outline" />} title={message} label={message} />)}
    </Card>}
    {store.records.length === 0 && (store.ready && store.synced ? <EmptyState icon="map-marker-path" text={t.emptyPlans} onFind={onFind} />
      : store.problem ? null : <LoadingState text={t.loadingPlans} />)}
  </>;
}
const BAND = 150;
const styles = StyleSheet.create({
  next: {padding: 0, gap: 0}, band: {height: BAND, backgroundColor: colors.mint, borderTopLeftRadius: 22, borderTopRightRadius: 22, overflow: 'hidden'},
  nextBody: {padding: spacing.lg, gap: spacing.md}, nextHead: {flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm}, nextText: {flex: 1, gap: spacing.xs},
  date: {fontSize: 14, lineHeight: 19, fontWeight: '700', color: colors.route},
  buttons: {flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm}, button: {flexGrow: 1, flexBasis: 140},
  list: {paddingVertical: spacing.xs, paddingRight: spacing.sm, gap: 0},
});
