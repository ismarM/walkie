import { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { CatalogueError, MAX_TRAIL_PLAN_PAYLOAD_CHARS, SavedTrailPlanSchema, returnOffered, trailCopyOf, verifiedTrailCopy,
  type CatalogueTrailCopy, type HikeSource, type SavedTrailPlan, type TrailDirection } from '@walkie/shared';
import { useCatalogue } from '../catalogue/CatalogueProvider';
import { areaName, difficultyOf, HOLD_TEXT } from '../catalogue/catalogue-format';
import { DifficultyBadge } from '../components/DifficultyBadge';
import { RouteStatusChip } from '../components/RouteStatusChip';
import { Button, Icon, InlineStatus } from '../components/ui';
import { sourceFromTrailSession } from '../hike/start-sources';
import { savedScheduleFields } from '../plan-schedule';
import { PreparationScreen } from '../preparation/PreparationScreen';
import { Choice } from '../preparation/ScheduleSheet';
import { usePlansStore } from '../saved/PlansStoreProvider';
import { colors, radii, spacing, typography } from '../theme';
import { DaylightCard } from './DaylightCard';
import { TrailStopsSheet } from './TrailStopsSheet';
import { trailStrings as t } from './trail-strings';
import type { TrailPlanSession } from './use-trail-plan';

type Loaded = {kind: 'loading'} | {kind: 'ready'} | {kind: 'error'; code: string};

// F6b on the UI2 screen: plan, prepare for and save a hike on the actual line of a catalogue trail or a verified trail (UI5 §3.3). The line is never rerouted; time and
// weather appear only while the time model is validated.
export function TrailPreparation({session, routeId, active = true, onBack, onChangeRoute, onStartHike}: {
  session: TrailPlanSession; routeId: string; active?: boolean; onBack: () => void; onChangeRoute: () => void;
  // F7: the hike keeps its own copy of this plan; saving first is not required.
  onStartHike: (source: HikeSource | null) => void;
}) {
  const catalogue = useCatalogue();
  const store = usePlansStore();
  const insets = useSafeAreaInsets();
  const draft = session.draft;
  const [loaded, setLoaded] = useState<Loaded>(draft?.copy.id === routeId ? {kind: 'ready'} : {kind: 'loading'});
  const [attempt, setAttempt] = useState(0);
  const [message, setMessage] = useState<string | null>(null);
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'error'>('idle');
  const [newer, setNewer] = useState<CatalogueTrailCopy | null>(null);
  const [withdrawn, setWithdrawn] = useState(false);
  // A verified trail is bundled with the app, so its plan never waits for the catalogue or a connection.
  const bundled = verifiedTrailCopy(routeId) !== null, ready = bundled || catalogue.status !== 'loading';
  const load = async (id: string): Promise<CatalogueTrailCopy> => {
    const now = new Date().toISOString(), verified = verifiedTrailCopy(id, now);
    if (verified) return verified;
    const result = await catalogue.getRoute(id);
    return trailCopyOf(result.detail, result.version, now);
  };

  // A plan for this route is opened from the catalogue (cache first, offline works for routes that were opened before); a saved plan brings its own copy.
  useEffect(() => {
    if (draft?.copy.id === routeId) { setLoaded({kind: 'ready'}); return; }
    if (!ready) return;
    let live = true;
    setLoaded({kind: 'loading'});
    load(routeId).then(copy => {
      if (!live) return;
      session.start(copy);
      setLoaded({kind: 'ready'});
    }, (error: unknown) => { if (live) setLoaded({kind: 'error', code: error instanceof CatalogueError ? error.code : 'NETWORK'}); });
    return () => { live = false; };
  }, [routeId, attempt, ready, draft?.copy.id]);

  // A saved plan: has the catalogue moved on? Checked from the cache only (never blocks, never rewrites the plan).
  useEffect(() => {
    setNewer(null); setWithdrawn(false); setMessage(null); setSaveState('idle');
    if (!draft?.saved || !ready) return;
    let live = true;
    load(draft.copy.id).then(copy => {
      if (live && copy.contentHash !== draft.copy.contentHash && draft.saved?.keptAgainst !== copy.catalogueVersion) setNewer(copy);
    }, (error: unknown) => { if (live && error instanceof CatalogueError && error.code === 'NOT_FOUND') setWithdrawn(true); });
    return () => { live = false; };
  }, [draft?.saved?.id, draft?.copy.contentHash, ready]);

  if (loaded.kind !== 'ready' || !draft || draft.copy.id !== routeId) {
    const needsConnection = loaded.kind === 'error' && ['NEEDS_CONNECTION', 'NETWORK', 'TIMEOUT'].includes(loaded.code);
    return <View testID="trail-plan-state" style={[styles.state, {paddingTop: insets.top + spacing.lg}]}>
      {loaded.kind === 'error' ? <>
        <Icon name="cloud-off-outline" size={42} />
        <Text accessibilityRole="header" style={typography.title}>{t.failed}</Text>
        <Text style={typography.body}>{needsConnection ? t.needsConnection : 'Zapis poti ni prestal preverjanja. Poskusi znova.'}</Text>
        <Button title={t.retry} icon="refresh" onPress={() => { void catalogue.refresh().finally(() => setAttempt(count => count + 1)); }} /></>
        : <><ActivityIndicator color={colors.primary} /><InlineStatus kind="loading" message={t.loading} /></>}
      <Button title={t.back} icon="arrow-left" variant="secondary" onPress={onBack} />
    </View>;
  }

  const copy = draft.copy, plan = session.plan;
  const noElevation = copy.ascentMeters === null || copy.profile === null;
  const fallbackName = `Pohod: ${copy.name}`.slice(0, 100);
  function setDirection(direction: TrailDirection) {
    const issue = session.setDirection(direction);
    setMessage(issue ? t.issue[issue] : null);
  }
  const zones = plan?.route.waypoints.flatMap(point => point.timeZone ?? []);
  const savedPlan = (id: string, revision: number): SavedTrailPlan => SavedTrailPlanSchema.parse({
    id, name: draft.name.trim() || fallbackName, geometrySource: 'catalogue-trail', routeId: copy.id, trail: copy,
    direction: draft.direction, stops: draft.stops, includeHighest: draft.includeHighest, turnAroundBreakMinutes: draft.turnAroundBreakMinutes,
    durationModel: plan?.route.durationModel ?? null, revision, lastModified: new Date().toISOString(),
    ...(draft.saved?.keptAgainst ? {keptAgainst: draft.saved.keptAgainst} : {}),
    // The route knows its own time zones, so a departure chosen offline (no forecast answer yet) is saved too.
    ...savedScheduleFields(session.schedule.state, {results: zones?.length ? {waypointTimeZones: zones} : {}}),
  });
  async function save(asCopy: boolean) {
    try {
      setSaveState('saving');
      const id = !asCopy && draft!.saved ? draft!.saved.id : `plan-${Date.now()}-${Math.random().toString(36).slice(2)}`;
      const record = savedPlan(id, !asCopy && draft!.saved ? draft!.saved.revision + 1 : 1);
      const payload = JSON.stringify(record);
      if (payload.length >= MAX_TRAIL_PLAN_PAYLOAD_CHARS) throw new Error('too large');
      await store.write(id, payload);
      session.schedule.bindPlan(id);
      session.markSaved(record);
      setSaveState('idle');
    } catch { setSaveState('error'); }
  }
  function changeRoute() {
    Alert.alert(t.changeTitle, t.changeBody, [{text: t.cancel, style: 'cancel'}, {text: t.changeConfirm, onPress: onChangeRoute}]);
  }
  const notices = <>
    {copy.holds.length > 0 && <View testID="trail-hold-notice" style={styles.hold}>
      <Icon name="alert-circle-outline" size={20} color={colors.amber} />
      <View style={styles.flex}><Text style={styles.holdTitle}>{t.holdTitle}</Text>
        {copy.holds.map(hold => <Text key={hold} style={styles.holdText}>{HOLD_TEXT[hold]}</Text>)}
        <Text style={styles.holdText}>{t.holdBody}</Text></View>
    </View>}
    {withdrawn && draft.saved && <View testID="trail-withdrawn" style={styles.notice}><InlineStatus kind="info" message={t.withdrawn} /></View>}
    {newer && draft.saved && <View testID="trail-newer" style={styles.card}>
      <Text style={typography.heading}>{t.newerTitle}</Text><Text style={typography.body}>{t.newerBody}</Text>
      <View style={styles.row}>
        <Button title={t.useNewer} onPress={() => { const issue = session.replaceCopy(newer); if (issue) setMessage(t.issue[issue]); setNewer(null); }} />
        <Button title={t.keep} variant="secondary" onPress={() => { session.keep(newer.catalogueVersion); setNewer(null); }} /></View>
    </View>}
  </>;
  return <PreparationScreen key={session.schedule.epoch} title={draft.saved ? draft.name.trim() || fallbackName : copy.name} subtitle={bundled ? areaName(copy) : [areaName(copy), t.fromCatalogue].filter(Boolean).join(' · ')}
    route={session.route} schedule={session.schedule} active={active} onBack={onBack} notices={notices}
    {...(draft.direction === 'return-same-way' ? {figuresNote: t.bothWays} : {})}
    badges={<>
      <RouteStatusChip testID="trail-status-chip" status={bundled ? 'verified' : 'unreviewed'} />
      <DifficultyBadge difficulty={difficultyOf(copy)} /></>}
    gate={copy.holds.length > 0 && !draft.holdAcknowledged ? <Button title={t.holdAck} icon="check" onPress={session.acknowledgeHold} /> : undefined}
    direction={<View style={styles.direction}>
      {returnOffered(copy) ? <View accessibilityRole="radiogroup" accessibilityLabel={t.directionTitle} style={styles.row}>
        <Choice title={t.oneWay} label={t.oneWay} selected={draft.direction === 'one-way'} onPress={() => setDirection('one-way')} />
        <Choice title={t.returnSame} label={t.returnSame} selected={draft.direction === 'return-same-way'} onPress={() => setDirection('return-same-way')} />
      </View> : <Text style={typography.caption}>{t.loopNote}</Text>}
      {message && <InlineStatus kind="error" message={message} />}
      {!noElevation && session.validated && <Text testID="trail-accuracy" style={typography.caption}>{t.accuracy}</Text>}
    </View>}
    belowSchedule={noElevation || !session.validated ? <>
      {noElevation ? <View testID="trail-no-elevation"><InlineStatus kind="info" message={`${t.noElevationTitle}. ${t.noElevationBody}`} /></View>
        : <View testID="trail-no-timing"><InlineStatus kind="info" message={`${t.noTimingTitle}. ${t.noTimingBody}`} /></View>}
      <DaylightCard latitude={copy.start.latitude} longitude={copy.start.longitude} />
    </> : undefined}
    daylightAt={copy.start} lineNote={bundled ? t.lineNoteVerified : t.lineNote} {...(bundled ? {lineSources: t.verifiedSources(copy.provenance.elevation?.attribution ?? null)} : {})}
    breaks={close => <TrailStopsSheet session={session} onClose={close} />}
    onStart={() => onStartHike(sourceFromTrailSession(session))}
    exportSource={{line: copy.geometry.coordinates.map(([lon, lat]) => [lon, lat] as const), returns: draft.direction === 'return-same-way', profile: copy.profile, highestMeters: copy.maxElevationMeters,
      start: copy.from, end: copy.to, area: areaName(copy), unreviewed: !bundled, verified: bundled, heightsCredit: copy.provenance.elevation?.attribution ?? null, holds: copy.holds.map(hold => HOLD_TEXT[hold])}}
    more={<Button title={t.changeRoute} variant="ghost" icon="routes" onPress={changeRoute} />}
    save={{version: draft.saved && `${draft.saved.id}:${draft.saved.revision}`, dirty: session.dirty, name: draft.name, setName: session.setName, canSave: store.ready && !store.busy && plan !== null,
      busy: saveState === 'saving', error: saveState === 'error' ? t.saveFailed : null, save: asCopy => { void save(asCopy); }}} />;
}

const styles = StyleSheet.create({
  state: {flex: 1, padding: spacing.xl, justifyContent: 'center', gap: spacing.lg, backgroundColor: colors.canvas}, flex: {flex: 1, gap: 2},
  hold: {flexDirection: 'row', gap: spacing.sm, padding: spacing.md, borderRadius: 16, backgroundColor: colors.warning, borderWidth: 1, borderColor: colors.amberLine},
  holdTitle: {...typography.body, fontWeight: '800', color: colors.amber}, holdText: {...typography.caption, color: colors.amber}, notice: {backgroundColor: colors.surface, borderRadius: radii.control},
  card: {gap: spacing.sm, padding: spacing.lg, backgroundColor: colors.surface, borderRadius: radii.card}, row: {flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, alignItems: 'center'}, direction: {gap: spacing.sm},
});
