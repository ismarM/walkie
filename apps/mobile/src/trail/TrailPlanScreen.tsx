import { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { CatalogueError, MAX_TRAIL_PLAN_PAYLOAD_CHARS, SavedTrailPlanSchema, formatHikingDistance, formatSlovenianNumber, poiLineOf, returnOffered, stopFromPoi, trailCopyOf,
  type RouteResult, type SavedTrailPlan, type TrailStop } from '@walkie/shared';
import { areaName, difficultyOf, HOLD_TEXT, UNREVIEWED_EXPLANATION, UNREVIEWED_LABEL } from '../catalogue/catalogue-format';
import { useCatalogue } from '../catalogue/CatalogueProvider';
import { DifficultyBadge } from '../components/DifficultyBadge';
import { Button, Disclosure, Icon, InlineStatus } from '../components/ui';
import { requestRoutePois } from '../poi-api';
import { PreparationPanel } from '../PreparationPanel';
import { savedScheduleFields } from '../plan-schedule';
import { usePlansStore } from '../saved/PlansStoreProvider';
import { poiCategoryLabels } from '../strings';
import { colors, radii, spacing, typography } from '../theme';
import { DaylightCard } from './DaylightCard';
import { trailStrings as t } from './trail-strings';
import { stopFromKeyPoint, type TrailPlanSession } from './use-trail-plan';

const BREAKS = [0, 10, 15, 20, 30] as const;

type PoiState = {kind: 'idle'} | {kind: 'loading'} | {kind: 'error'; message: string} | {kind: 'done'; stops: TrailStop[]; partial: boolean};
type Loaded = {kind: 'loading'} | {kind: 'ready'} | {kind: 'error'; code: string};

// F6b: plan, prepare for and save a hike on the actual line of a catalogue trail. A form and a result, not a map editor:
// direction, optional stops, then the existing preparation (packing, and - only after the model passed validation - time and weather).
export function TrailPlanScreen({session, routeId, active = true, onBack, onChangeRoute, onShowSaved}: {
  session: TrailPlanSession; routeId: string; active?: boolean; onBack: () => void; onChangeRoute: () => void; onShowSaved: () => void;
}) {
  const catalogue = useCatalogue();
  const store = usePlansStore();
  const insets = useSafeAreaInsets();
  const draft = session.draft;
  const [loaded, setLoaded] = useState<Loaded>(draft?.copy.id === routeId ? {kind: 'ready'} : {kind: 'loading'});
  const [attempt, setAttempt] = useState(0);
  const [message, setMessage] = useState<string | null>(null);
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [newer, setNewer] = useState<RouteResult | null>(null);
  const [withdrawn, setWithdrawn] = useState(false);
  const [poi, setPoi] = useState<PoiState>({kind: 'idle'});
  const ready = catalogue.status !== 'loading';

  // A plan for this route is opened from the catalogue (cache first, offline works for routes that were opened before); a saved plan brings its own copy.
  useEffect(() => {
    if (draft?.copy.id === routeId) { setLoaded({kind: 'ready'}); return; }
    if (!ready) return;
    let live = true;
    setLoaded({kind: 'loading'});
    catalogue.getRoute(routeId).then(result => {
      if (!live) return;
      session.start(trailCopyOf(result.detail, result.version, new Date().toISOString()));
      setLoaded({kind: 'ready'});
    }, (error: unknown) => { if (live) setLoaded({kind: 'error', code: error instanceof CatalogueError ? error.code : 'NETWORK'}); });
    return () => { live = false; };
  }, [routeId, attempt, ready, draft?.copy.id]);

  // A saved plan: has the catalogue moved on? Checked from the cache only (never blocks, never rewrites the plan).
  useEffect(() => {
    setNewer(null); setWithdrawn(false);
    if (!draft?.saved || !ready) return;
    let live = true;
    catalogue.getRoute(draft.copy.id).then(result => {
      if (live && result.detail.contentHash !== draft.copy.contentHash && draft.saved?.keptAgainst !== result.version) setNewer(result);
    }, (error: unknown) => { if (live && error instanceof CatalogueError && error.code === 'NOT_FOUND') setWithdrawn(true); });
    return () => { live = false; };
  }, [draft?.saved?.id, draft?.copy.contentHash, ready]);

  if (loaded.kind !== 'ready' || !draft) {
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

  const copy = draft.copy;
  const plan = session.plan;
  const needsHoldAck = copy.holds.length > 0 && !draft.holdAcknowledged;
  const noElevation = copy.ascentMeters === null || copy.profile === null;
  const chosen = new Set(draft.stops.map(stop => stop.id));
  const candidates = copy.keyPoints.map(stopFromKeyPoint)
    .filter(stop => stop.alongMeters >= 50 && stop.alongMeters <= copy.distanceMeters - 50 && !chosen.has(stop.id));

  // F4 discovery on the one-way catalogue line; only points within 75 m of the line can become stops. The line is never rerouted.
  async function findPoi() {
    const line = poiLineOf(copy);
    const url = process.env.EXPO_PUBLIC_API_URL;
    if (!line) { setPoi({kind: 'error', message: t.poiTooLong}); return; }
    if (!url) { setPoi({kind: 'error', message: t.issue.invalid_copy}); return; }
    setPoi({kind: 'loading'});
    try {
      const response = await requestRoutePois(url, line, false);
      const stops = response.items.map(item => stopFromPoi(copy, item, poiCategoryLabels[item.category])).filter((stop): stop is TrailStop => stop !== null)
        .filter(stop => stop.alongMeters >= 50 && stop.alongMeters <= copy.distanceMeters - 50).sort((a, b) => a.alongMeters - b.alongMeters);
      setPoi({kind: 'done', stops, partial: response.status !== 'complete'});
    } catch (error) { setPoi({kind: 'error', message: error instanceof Error ? error.message : t.poiNone}); }
  }
  const poiCandidates = poi.kind === 'done' ? poi.stops.filter(stop => !chosen.has(stop.id)) : [];
  function addStop(stop: TrailStop) {
    const issue = session.addStop(stop);
    setMessage(issue ? t.issue[issue] : null);
  }
  function setDirection(direction: 'one-way' | 'return-same-way') {
    const issue = session.setDirection(direction);
    setMessage(issue ? t.issue[issue] : null);
  }
  const savedPlan = (id: string, revision: number): SavedTrailPlan => SavedTrailPlanSchema.parse({
    id, name: draft.name.trim() || `Pohod: ${copy.name}`.slice(0, 100), geometrySource: 'catalogue-trail', routeId: copy.id, trail: copy,
    direction: draft.direction, stops: draft.stops, includeHighest: draft.includeHighest, turnAroundBreakMinutes: draft.turnAroundBreakMinutes,
    durationModel: plan?.route.durationModel ?? null, revision, lastModified: new Date().toISOString(),
    ...(draft.saved?.keptAgainst ? {keptAgainst: draft.saved.keptAgainst} : {}),
    ...savedScheduleFields(session.schedule.state, {results: {}}),
  });
  async function save(asCopy = false) {
    try {
      setSaveState('saving');
      const id = !asCopy && draft!.saved ? draft!.saved.id : `plan-${Date.now()}-${Math.random().toString(36).slice(2)}`;
      const revision = !asCopy && draft!.saved ? draft!.saved.revision + 1 : 1;
      const record = savedPlan(id, revision);
      const payload = JSON.stringify(record);
      if (payload.length >= MAX_TRAIL_PLAN_PAYLOAD_CHARS) throw new Error('too large');
      await store.write(id, payload);
      session.schedule.bindPlan(id);
      session.markSaved({id, revision}, record.name);
      setSaveState('saved');
    } catch { setSaveState('error'); }
  }
  function changeRoute() {
    Alert.alert(t.changeTitle, t.changeBody, [{text: t.cancel, style: 'cancel'}, {text: t.changeConfirm, onPress: onChangeRoute}]);
  }
  const holdBlock = copy.holds.length > 0 && <View testID="trail-hold-notice" style={styles.hold}>
    <Icon name="alert-circle-outline" size={20} color={colors.amber} />
    <View style={{flex: 1, gap: 2}}><Text style={styles.holdTitle}>{t.holdTitle}</Text>
      {copy.holds.map(hold => <Text key={hold} style={styles.holdText}>{HOLD_TEXT[hold]}</Text>)}
      <Text style={styles.holdText}>{t.holdBody}</Text></View>
  </View>;

  return <ScrollView testID="trail-plan-scroll" keyboardShouldPersistTaps="handled" contentInsetAdjustmentBehavior="never" automaticallyAdjustKeyboardInsets
    style={{backgroundColor: colors.canvas}} contentContainerStyle={{paddingBottom: insets.bottom + spacing.xxl}}>
    <View style={[styles.header, {paddingTop: spacing.lg}]}>
      <Button title={t.back} variant="secondary" icon="arrow-left" onPress={onBack} />
      <Text style={styles.kicker}>{t.title.toUpperCase()}</Text>
      <Text accessibilityRole="header" style={styles.title}>{copy.name}</Text>
      <Text style={styles.sub}>{[areaName(copy), t.fromCatalogue].join(' · ')}</Text>
      <View style={styles.chips}>
        <View testID="trail-status-chip" accessible accessibilityLabel={`${UNREVIEWED_LABEL}. ${UNREVIEWED_EXPLANATION}`} style={styles.statusChip}>
          <Icon name="account-search-outline" size={15} color={colors.forest} /><Text style={styles.statusText}>{UNREVIEWED_LABEL}</Text></View>
        <DifficultyBadge difficulty={difficultyOf(copy)} />
      </View>
      <Text style={styles.figures}>{formatHikingDistance(plan?.route.stats.distanceMeters ?? copy.distanceMeters)}
        {copy.ascentMeters === null ? '' : ` · ↑ ${formatSlovenianNumber(copy.ascentMeters)} m`}{copy.descentMeters === null ? '' : ` · ↓ ${formatSlovenianNumber(copy.descentMeters)} m`}
        {draft.direction === 'return-same-way' ? ' (tja in nazaj: dvojna razdalja)' : ''}</Text>
    </View>

    <View style={styles.body}>
      <Text style={styles.note}>{t.lineNote}</Text>
      {session.devPreview && <View testID="trail-dev-banner" style={styles.hold}><Icon name="flask-outline" size={20} color={colors.amber} />
        <Text style={[styles.holdText, {flex: 1, fontWeight: '800'}]}>{t.devPreviewBanner}</Text></View>}
      {holdBlock}
      {needsHoldAck ? <Button title={t.holdAck} icon="check" onPress={session.acknowledgeHold} /> : <>
        {withdrawn && draft.saved && <View testID="trail-withdrawn"><InlineStatus kind="info" message={t.withdrawn} /></View>}
        {newer && draft.saved && <View testID="trail-newer" style={styles.card}>
          <Text style={typography.heading}>{t.newerTitle}</Text><Text style={typography.body}>{t.newerBody}</Text>
          <View style={styles.row}>
            <Button title={t.useNewer} onPress={() => { const issue = session.replaceCopy(trailCopyOf(newer.detail, newer.version, new Date().toISOString())); if (issue) setMessage(t.issue[issue]); setNewer(null); }} />
            <Button title={t.keep} variant="secondary" onPress={() => { session.keep(newer.version); setNewer(null); }} /></View>
        </View>}

        <View style={styles.card}>
          <Text accessibilityRole="header" style={typography.heading}>{t.directionTitle}</Text>
          {returnOffered(copy) ? <View style={styles.row}>
            {([['one-way', t.oneWay], ['return-same-way', t.returnSame]] as const).map(([value, label]) =>
              <Pressable key={value} accessibilityRole="radio" accessibilityLabel={label} accessibilityState={{selected: draft.direction === value}}
                onPress={() => setDirection(value)} style={[styles.choice, draft.direction === value && styles.selected]}>
                <Text style={draft.direction === value ? styles.selectedText : typography.body}>{label}</Text></Pressable>)}
          </View> : <Text style={typography.caption}>{t.loopNote}</Text>}
          {draft.direction === 'return-same-way' && <>
            <Text style={typography.caption}>{t.returnNote}</Text>
            <Text style={typography.body}>{t.turnBreak}</Text>
            <View style={styles.row}>{BREAKS.map(minutes => <Pressable key={minutes} accessibilityRole="radio" accessibilityLabel={`${t.turnBreak}: ${minutes} min`}
              accessibilityState={{selected: draft.turnAroundBreakMinutes === minutes}} onPress={() => session.setTurnBreak(minutes)}
              style={[styles.choice, draft.turnAroundBreakMinutes === minutes && styles.selected]}>
              <Text style={draft.turnAroundBreakMinutes === minutes ? styles.selectedText : typography.body}>{minutes} min</Text></Pressable>)}</View></>}
          {message && <InlineStatus kind="error" message={message} />}
        </View>

        <View style={styles.card} testID="trail-stops">
          <Text accessibilityRole="header" style={typography.heading}>{t.stopsTitle}</Text>
          {plan?.summit && <View style={styles.row}><Switch accessibilityLabel="Najvišja točka" value={draft.includeHighest}
            onValueChange={value => { const issue = session.setIncludeHighest(value); setMessage(issue ? t.issue[issue] : null); }} />
            <Text style={[typography.caption, {flex: 1}]}>{t.summit(plan.summit.elevationMeters)}</Text></View>}
          {draft.stops.length === 0 && <Text style={typography.caption}>{t.stopsEmpty}</Text>}
          {[...draft.stops].sort((a, b) => a.alongMeters - b.alongMeters).map(stop => <View key={stop.id} style={styles.stop}>
            <View style={{flex: 1, gap: 2}}><Text style={styles.stopLabel}>{stop.label}</Text><Text style={typography.caption}>{formatHikingDistance(stop.alongMeters)} od začetka · odmor {stop.breakMinutes} min</Text></View>
            <Pressable accessibilityRole="button" accessibilityLabel={t.removeStop(stop.label)} onPress={() => session.removeStop(stop.id)} style={styles.iconButton}><Icon name="close" /></Pressable>
          </View>)}
          <Text style={typography.caption}>{t.stopsLeft(Math.max(0, session.capacity - draft.stops.length))}</Text>
          {candidates.length > 0 ? <Disclosure title={t.addStop} summary={`${candidates.length} točk ob poti`}>
            {candidates.map(stop => <Pressable key={stop.id} accessibilityRole="button" accessibilityLabel={`${t.addStop}: ${stop.label}`} onPress={() => addStop(stop)} style={styles.candidate}>
              <Icon name="plus-circle-outline" /><View style={{flex: 1}}><Text style={typography.body}>{stop.label}</Text>
                <Text style={typography.caption}>{formatHikingDistance(stop.alongMeters)} od začetka</Text></View></Pressable>)}
          </Disclosure> : <Text style={typography.caption}>{t.noCandidates}</Text>}
          <Button title={poi.kind === 'error' ? t.poiRetry : t.poiFind} icon="map-search-outline" variant="secondary" disabled={poi.kind === 'loading'} onPress={() => { void findPoi(); }} />
          {poi.kind === 'loading' && <InlineStatus kind="loading" message={t.poiLoading} />}
          {poi.kind === 'error' && <InlineStatus kind="error" message={poi.message} />}
          {poi.kind === 'done' && <View testID="trail-poi-results" style={{gap: spacing.xs}}>
            {poi.partial && <InlineStatus kind="info" message={t.poiPartial} />}
            {poiCandidates.length === 0 ? <Text style={typography.caption}>{t.poiNone}</Text>
              : <Disclosure title={t.poiFound(poiCandidates.length)} summary={t.poiAttribution}>
                {poiCandidates.map(stop => <Pressable key={stop.id} accessibilityRole="button" accessibilityLabel={`${t.addStop}: ${stop.label}`} onPress={() => addStop(stop)} style={styles.candidate}>
                  <Icon name="plus-circle-outline" /><View style={{flex: 1}}><Text style={typography.body}>{stop.label}</Text>
                    <Text style={typography.caption}>{stop.category ? `${poiCategoryLabels[stop.category]} · ` : ''}{formatHikingDistance(stop.alongMeters)} od začetka</Text></View></Pressable>)}
              </Disclosure>}
            <Text style={typography.caption}>{t.poiAttribution}</Text>
          </View>}
        </View>

        <DaylightCard latitude={copy.start.latitude} longitude={copy.start.longitude} />

        {noElevation && <View testID="trail-no-elevation"><InlineStatus kind="info" message={`${t.noElevationTitle}. ${t.noElevationBody}`} /></View>}
        {!noElevation && !session.validated && <View testID="trail-no-timing"><InlineStatus kind="info" message={`${t.noTimingTitle}. ${t.noTimingBody}`} /></View>}
        {__DEV__ && !noElevation && <View style={styles.card}><View style={styles.row}>
          <Switch accessibilityLabel={t.devPreviewTitle} value={session.devPreview} onValueChange={session.setDevPreview} />
          <View style={{flex: 1}}><Text style={typography.body}>{t.devPreviewTitle}</Text><Text style={typography.caption}>{t.devPreviewBody}</Text></View></View></View>}

        {session.route && <PreparationPanel key={session.route.fingerprint} route={session.route} schedule={session.schedule} active={active} />}

        <View style={styles.card} testID="trail-save">
          <Text accessibilityRole="header" style={typography.heading}>{t.saveTitle}</Text>
          <TextInput accessibilityLabel={t.saveName} value={draft.name} maxLength={100} onChangeText={session.setName} style={styles.input} />
          <Button title={draft.saved ? t.saveChanges : t.save} busy={saveState === 'saving'} disabled={!store.ready || store.busy || !plan} onPress={() => { void save(); }} />
          {draft.saved && <Button title={t.saveCopy} variant="secondary" disabled={!store.ready || store.busy || !plan} onPress={() => { void save(true); }} />}
          {saveState === 'saved' && <><InlineStatus kind="info" message={t.saved} /><Button title="Odpri Moje poti" variant="ghost" onPress={onShowSaved} /></>}
          {saveState === 'error' && <InlineStatus kind="error" message={t.saveFailed} />}
        </View>
        <Button title={t.changeRoute} variant="ghost" icon="routes" onPress={changeRoute} />
      </>}
    </View>
  </ScrollView>;
}

const styles = StyleSheet.create({
  state: {flex: 1, padding: spacing.xl, justifyContent: 'center', gap: spacing.lg, backgroundColor: colors.canvas},
  header: {backgroundColor: colors.forest, padding: spacing.lg, gap: spacing.sm},
  kicker: {...typography.overline, color: colors.onForestMuted}, title: {fontSize: 28, lineHeight: 33, fontWeight: '800', color: colors.onForest},
  sub: {...typography.body, color: colors.onForestMuted}, figures: {...typography.body, color: colors.onForest, fontWeight: '700'},
  chips: {flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing.sm},
  statusChip: {flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 9, paddingVertical: 5, borderRadius: radii.pill, backgroundColor: colors.warning, borderWidth: 1, borderColor: colors.amberLine},
  statusText: {fontSize: 11, lineHeight: 15, fontWeight: '800', letterSpacing: 0.2, color: colors.forest},
  body: {padding: spacing.lg, gap: spacing.md},
  note: {...typography.caption},
  hold: {flexDirection: 'row', gap: spacing.sm, padding: spacing.md, borderRadius: 16, backgroundColor: colors.warning, borderWidth: 1, borderColor: colors.amberLine},
  holdTitle: {...typography.body, fontWeight: '800', color: colors.amber}, holdText: {...typography.caption, color: colors.amber},
  card: {gap: spacing.sm, padding: spacing.md, backgroundColor: colors.surface, borderRadius: radii.card},
  row: {flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, alignItems: 'center'},
  choice: {minHeight: 48, minWidth: 48, paddingHorizontal: spacing.md, borderRadius: radii.control, borderWidth: 1, borderColor: colors.border, justifyContent: 'center', alignItems: 'center'},
  selected: {backgroundColor: colors.primary}, selectedText: {...typography.body, color: colors.surface, fontWeight: '700'},
  stop: {flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 48}, stopLabel: {...typography.body, fontWeight: '700'},
  iconButton: {minWidth: 48, minHeight: 48, alignItems: 'center', justifyContent: 'center'},
  candidate: {flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 48},
  input: {minHeight: 48, borderWidth: 1, borderColor: colors.border, borderRadius: radii.control, paddingHorizontal: spacing.md, ...typography.body},
});
