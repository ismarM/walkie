import { useEffect, useRef, useState } from 'react';
import { Alert, Linking, Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { formatHikingDistance, formatHikingDuration, formatSlovenianNumber, type FinishedHike, type HikeSource } from '@walkie/shared';
import { Badge, Button, Card, ForestHeader, Icon, InlineStatus } from '../components/ui';
import { DaylightCard } from '../trail/DaylightCard';
import { colors, elevation, radii, spacing, typography } from '../theme';
import { useHike } from './HikeProvider';
import { HikeMap, type HikeMapHandle } from './HikeMap';
import { clockOf, dateOf, hikeStrings as t } from './hike-strings';
import { figuresOf, gpsChip, pickBanner, type Banner } from './hike-view-model';
import type { AccessResult } from './location-source';

const openSettings = () => { void Linking.openSettings(); };

export function HikeScreen({active, onBack}: {active: boolean; onBack: () => void}) {
  const {snapshot: s, pending} = useHike();
  if (s.phase === 'finished' && s.finished) return <SummaryView hike={s.finished} />;
  if (s.phase === 'restorable' && s.source) return <RestoreView />;
  if ((s.phase === 'running' || s.phase === 'paused') && s.source) return <ActiveView active={active} onBack={onBack} />;
  if (pending) return <StartView source={pending} onBack={onBack} active={active} />;
  return <View style={styles.empty} testID="hike-empty"><Text style={typography.body}>{t.noHike}</Text>{s.recoveryProblem && <InlineStatus kind="error" message={t.unreadable} />}<Button title={t.back} variant="secondary" onPress={onBack} /></View>;
}

// --- start sheet ------------------------------------------------------------------------------------------------------------
function StartView({source, onBack, active}: {source: HikeSource; onBack: () => void; active: boolean}) {
  const {controller, clearPending, snapshot: s} = useHike();
  const insets = useSafeAreaInsets();
  const [busy, setBusy] = useState(false);
  const [background, setBackground] = useState(false);   // never on by default: the user's explicit choice for this hike
  const [problem, setProblem] = useState<Extract<AccessResult, {ok: false}>['reason'] | null>(null);
  const first = source.line.coordinates[0]!;
  async function begin() {
    setBusy(true);
    const result = await controller.begin(source, Date.now(), {background: s.backgroundOffered && background});
    setBusy(false);
    if (result.ok) clearPending(); else setProblem(result.reason);
  }
  return <ScrollView style={{flex: 1, backgroundColor: colors.canvas}} contentContainerStyle={{paddingBottom: insets.bottom + spacing.xxl}} testID="hike-start">
    <ForestHeader style={styles.header}>
      <Text style={styles.kicker}>{t.startTitle}</Text>
      <Text style={styles.title} accessibilityRole="header">{source.plan.name}</Text>
      <Text style={styles.sub}>{t.planFigures(source.line.lengthMeters, source.plannedElapsedSeconds)}</Text>
    </ForestHeader>
    <View style={styles.body}>
      <View style={styles.preview}>{active && <HikeMapPreview source={source} />}</View>
      {source.plan.kind === 'catalogue-trail' && <InlineStatus kind="info" message={source.verifiedLine ? t.verified : t.unreviewed} />}
      {source.points === null && <InlineStatus kind="info" message={t.noTiming} />}
      <DaylightCard latitude={first[1]} longitude={first[0]} />
      <Card style={styles.before} >
        <Text accessibilityRole="header" style={typography.heading}>{t.beforeTitle}</Text>
        {t.before.map(line => <View key={line} style={styles.row}><Icon name="information-outline" size={18} color={colors.amber} /><Text style={[typography.body, {flex: 1}]}>{line}</Text></View>)}
        <Text style={typography.caption}>{t.battery}</Text>
        {!(s.backgroundOffered && background) && <Text style={typography.caption}>{t.foregroundNote}</Text>}
        <Text style={typography.caption}>{t.offlineNote}</Text>
      </Card>
      {s.backgroundOffered && <Card style={styles.before}>
        <View style={styles.switchRow}><View style={{flex: 1}}><Text accessibilityRole="header" style={typography.heading}>{t.background.title}</Text></View>
          <Switch value={background} onValueChange={setBackground} accessibilityLabel={t.background.title} testID="hike-background-switch" /></View>
        <Text style={typography.caption}>{t.background.note}</Text>
        <Text style={typography.caption}>{t.background.limits}</Text>
      </Card>}
      {problem && <View testID="hike-start-problem" style={{gap: spacing.sm}}>
        <InlineStatus kind="error" message={t.permission[problem]} />
        {(problem === 'blocked' || problem === 'denied' || problem === 'services_off') && <Button title={problem === 'denied' ? t.retry : t.openSettings} variant="secondary" onPress={problem === 'denied' ? () => { void begin(); } : openSettings} />}
        <Text style={typography.caption}>{t.noLocationView}</Text>
      </View>}
      <Button title={t.accept} icon="play" busy={busy} disabled={busy || s.phase !== 'none'} onPress={() => { void begin(); }} />
      <Button title={t.cancel} variant="ghost" onPress={() => { clearPending(); onBack(); }} />
    </View>
  </ScrollView>;
}
function HikeMapPreview({source}: {source: HikeSource}) {
  const ref = useRef<HikeMapHandle | null>(null);
  return <HikeMap line={source.line} state={null} along={null} follow={false} mapRef={ref} interactive={false} height={200} />;
}

// --- active hike ------------------------------------------------------------------------------------------------------------
function ActiveView({active, onBack}: {active: boolean; onBack: () => void}) {
  const {controller, snapshot: s} = useHike();
  const insets = useSafeAreaInsets();
  const map = useRef<HikeMapHandle | null>(null);
  const [follow, setFollow] = useState(true);
  const [more, setMore] = useState(false);
  const figures = figuresOf(s), banner = pickBanner(s), chip = gpsChip(s);
  const view = s.view!, paused = s.phase === 'paused';
  useEffect(() => { if (view.arrived) setFollow(true); }, [view.arrived]);
  function finish() {
    const far = view.remainingMeters !== null && view.remainingMeters > 200 || view.remainingMeters === null;
    Alert.alert(t.confirmFinishTitle, `${far ? `${t.confirmFinishFar}\n` : ''}${t.confirmFinishBody}`, [{text: t.cancel, style: 'cancel'}, {text: t.finish, onPress: () => { void controller.finish(); }}]);
  }
  return <View style={styles.activeRoot} testID="hike-active">
    {active && <HikeMap line={s.source!.line} state={s.state} along={view.alongMeters} follow={follow && !paused} mapRef={map} />}
    <View style={[styles.top, {paddingTop: spacing.sm}]} pointerEvents="box-none">
      <View style={styles.topLeft}>
      <Pressable accessibilityRole="button" accessibilityLabel={t.back} onPress={onBack} style={[styles.round, elevation.card]}><Icon name="chevron-left" size={26} color={colors.primary} /></Pressable>
      <View style={[styles.chip, chip.tone === 'amber' && styles.chipAmber, chip.tone === 'red' && styles.chipRed, elevation.card]} testID="hike-gps-chip" accessibilityLabel={chip.text}>
        <Icon name={chip.icon} size={16} color={chip.tone === 'green' ? colors.primary : chip.tone === 'neutral' ? colors.muted : chip.tone === 'red' ? colors.error : colors.amber} />
        <Text style={styles.chipText}>{chip.text}</Text>
      </View>
      </View>
      <View style={styles.mapButtons}>
        <RoundButton icon="crosshairs-gps" label={t.recenter} onPress={() => { setFollow(true); map.current?.recenter(); }} />
        <RoundButton icon="map-marker-path" label={t.fitRoute} onPress={() => { setFollow(false); map.current?.fit(); }} />
      </View>
    </View>
    <View style={[styles.sheet, elevation.floating, {paddingBottom: insets.bottom + spacing.md}]} testID="hike-card">
      {banner && <BannerView banner={banner} onShow={() => { setFollow(false); map.current?.fit(); }} />}
      <View style={styles.figures}>
        <Figure label={t.walked} value={figures!.walked} testID="hike-walked" />
        <Figure label={t.remaining} value={figures!.remaining} testID="hike-remaining" />
        <Figure label={figures!.arrivalLabel} value={figures!.arrival ?? (view.alongMeters === null ? t.noPosition : formatHikingDuration(Math.max(60, Math.round(view.elapsedSeconds / 60) * 60)))} testID="hike-eta" />
      </View>
      {s.trackingMode === 'background' && <Text style={typography.caption} testID="hike-background-on">{t.background.on}</Text>}
      {s.backgroundFallback && <Text style={typography.caption} testID="hike-background-fallback">{t.background.fallback}</Text>}
      {figures!.staleNote && <Text style={typography.caption} testID="hike-stale">{figures!.staleNote}</Text>}
      {figures!.drift && <Text style={typography.caption} testID="hike-drift">{figures!.drift} {t.etaBasis}</Text>}
      {figures!.next && <Text style={typography.caption} testID="hike-next">{figures!.next}</Text>}
      {figures!.elevation && <Text style={typography.caption} testID="hike-elevation">{figures!.elevation}</Text>}
      <View style={styles.controls}>
        <View style={{flex: 1}}>{paused ? <Button title={t.resume} icon="play" onPress={() => { void controller.resume().then(r => { if (!r.ok) Alert.alert(t.interrupted, t.permission[r.reason]); }); }} />
          : <Button title={t.pause} icon="pause" variant="secondary" onPress={() => { void controller.pause(); }} />}</View>
        <View style={{flex: 1}}><Button title={t.finish} icon="flag-checkered" onPress={finish} /></View>
      </View>
      <Pressable accessibilityRole="button" accessibilityState={{expanded: more}} accessibilityLabel={t.more} onPress={() => setMore(v => !v)} style={styles.moreButton}>
        <Text style={styles.moreText}>{t.more}</Text><Icon name={more ? 'chevron-up' : 'chevron-down'} size={18} color={colors.muted} />
      </Pressable>
      {more && <View style={{gap: spacing.sm}} testID="hike-more">
        <View style={styles.switchRow}><View style={{flex: 1}}><Text style={typography.body}>{t.keepAwake}</Text><Text style={typography.caption}>{t.keepAwakeNote}</Text></View>
          <Switch value={s.keepAwake} onValueChange={on => controller.setKeepAwake(on)} accessibilityLabel={t.keepAwake} /></View>
        <Text style={typography.caption}>{s.trackingMode === 'background' ? t.background.limits : t.foregroundNote}</Text>
      </View>}
    </View>
  </View>;
}
function Figure({label, value, testID}: {label: string; value: string; testID: string}) {
  return <View style={styles.figure}><Text style={typography.overline}>{label}</Text><Text style={typography.metric} testID={testID} accessibilityLabel={`${label}: ${value}`}>{value}</Text></View>;
}
function RoundButton({icon, label, onPress}: {icon: 'crosshairs-gps' | 'map-marker-path'; label: string; onPress: () => void}) {
  return <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={[styles.round, elevation.card]}><Icon name={icon} size={22} color={colors.primary} /></Pressable>;
}
function BannerView({banner, onShow}: {banner: Banner; onShow: () => void}) {
  const {controller} = useHike();
  const tone = banner.kind === 'interrupted' || banner.kind === 'reduced' || banner.kind === 'off-route' || banner.kind === 'gps-lost' ? 'amber' : 'info';
  return <View style={[styles.banner, tone === 'amber' && styles.bannerAmber]} accessibilityRole={tone === 'amber' ? 'alert' : undefined} testID={`hike-banner-${banner.kind}`}>
    <Text style={[typography.body, {fontWeight: '700', color: tone === 'amber' ? colors.amber : colors.forest}]}>{banner.text}</Text>
    {banner.kind === 'off-route' && <Text style={typography.caption}>{banner.hint}</Text>}
    <View style={styles.bannerActions}>
      {banner.kind === 'off-route' && <Button title={t.showRoute} variant="secondary" onPress={onShow} />}
      {banner.kind === 'off-route' && banner.acknowledge && <Button title={t.acknowledge} variant="ghost" onPress={() => controller.acknowledgeOffRoute()} />}
      {(banner.kind === 'interrupted' || banner.kind === 'reduced') && banner.settings && <Button title={t.openSettings} variant="secondary" onPress={openSettings} />}
      {banner.kind === 'interrupted' && banner.retry && <Button title={t.retry} variant="ghost" onPress={() => { void controller.retryTracking(); }} />}
      {banner.kind === 'background-gap' && <Button title={t.acknowledge} variant="ghost" onPress={() => controller.dismissBackgroundGap()} />}
    </View>
  </View>;
}

/** Home: an active or paused hike is one tap away; a hike found after the app was closed is only offered (never resumed silently). */
export function HikeHomeCard({onOpen}: {onOpen: () => void}) {
  const {snapshot: s} = useHike();
  if (s.phase === 'restorable') return <RestoreCard onOpen={onOpen} />;
  if ((s.phase !== 'running' && s.phase !== 'paused') || !s.source) return null;
  return <Card style={styles.restore}><View testID="hike-home-card" style={{gap: spacing.sm}}>
    <Badge label={t.inProgress} icon="walk" tone="amber" />
    <Text accessibilityRole="header" style={typography.heading}>{s.source.plan.name}</Text>
    <Text style={typography.caption}>{s.phase === 'paused' ? t.gps.paused : s.view ? gpsChip(s).text : ''}</Text>
    <Button title={t.openHike} icon="map-marker-path" onPress={onOpen} />
  </View></Card>;
}

// --- restore (a hike found after the app was closed) ------------------------------------------------------------------------------------
export function RestoreCard({onOpen}: {onOpen?: () => void}) {
  const {controller, snapshot: s} = useHike();
  const [problem, setProblem] = useState<string | null>(null);
  if (s.phase !== 'restorable' || !s.source || !s.state) return null;
  const last = s.state.lastUsableT ?? s.state.lastShown?.t ?? null;
  const minutes = last === null ? 0 : Math.max(0, Math.floor((s.now - last) / 60_000));
  const confirmDiscard = () => Alert.alert(t.discardTitle, t.discardBody, [{text: t.cancel, style: 'cancel'}, {text: t.discard, style: 'destructive', onPress: () => { void controller.discard(); }}]);
  return <Card style={styles.restore}><View testID="hike-restore" style={{gap: spacing.sm}}>
    <Badge label={t.inProgress} icon="walk" tone="amber" />
    <Text accessibilityRole="header" style={typography.heading}>{s.source.plan.name}</Text>
    <Text style={typography.caption}>{last === null ? '' : t.restoreSince(minutes)} {s.restoreStale ? t.restoreStale : t.restoreHint}</Text>
    {s.backgroundWanted && <Text style={typography.caption} testID="hike-restore-background">{t.background.restoreOn}</Text>}
    {problem && <InlineStatus kind="error" message={problem} />}
    {!s.restoreStale && <Button title={t.continue} icon="play" onPress={() => { void controller.continueRestored().then((r: AccessResult) => { if (r.ok) onOpen?.(); else setProblem(t.permission[r.reason]); }); }} />}
    <Button title={t.finishRestored} variant="secondary" onPress={() => { void controller.finish().then(() => onOpen?.()); }} />
    <Button title={t.discard} variant="ghost" onPress={confirmDiscard} />
  </View></Card>;
}
function RestoreView() { return <ScrollView style={{flex: 1, backgroundColor: colors.canvas}} contentContainerStyle={{padding: spacing.lg}} testID="hike-restore-view"><RestoreCard /></ScrollView>; }

// --- summary ----------------------------------------------------------------------------------------------------------------
export function SummaryRows({hike}: {hike: FinishedHike}) {
  const x = hike.summary;
  const rows: [string, string][] = [
    [t.summaryRoute, x.routeWalkedMeters === null ? t.noPosition : `${formatHikingDistance(x.routeWalkedMeters)} od ${formatHikingDistance(x.routeLengthMeters)}`],
    [t.summaryTrack, formatHikingDistance(x.trackMeters)],
    [t.summaryElapsed, formatHikingDuration(Math.max(60, Math.round(x.elapsedSeconds / 60) * 60))],
    [t.summaryMoving, formatHikingDuration(Math.max(60, Math.round(x.movingSeconds / 60) * 60))],
    ...(x.plannedElapsedSeconds !== null ? [[t.summaryPlanned, formatHikingDuration(x.plannedElapsedSeconds)] as [string, string]] : []),
    ...(x.profileAscentMeters !== null ? [[t.summaryAscentProfile, `${formatSlovenianNumber(Math.round(x.profileAscentMeters))} m`] as [string, string]]
      : x.plannedAscentMeters !== null ? [[t.summaryAscentPlan, `${formatSlovenianNumber(Math.round(x.plannedAscentMeters))} m`] as [string, string]] : []),
    [t.summaryOff, String(x.offRouteWarnings)],
  ];
  return <View style={{gap: spacing.sm}}>
    {rows.map(([label, value]) => <View key={label} style={styles.summaryRow}><Text style={[typography.body, {flex: 1}]}>{label}</Text><Text style={[typography.body, {fontWeight: '800'}]}>{value}</Text></View>)}
    {x.gaps.length > 0 && <View><Text style={typography.heading}>{t.summaryGaps}</Text>{x.gaps.map((g, i) => <Text key={i} style={typography.caption}>{t.gapLine(clockOf(g.fromT), clockOf(g.toT))}</Text>)}</View>}
    <Text style={typography.caption}>{t.summaryNote}</Text>
  </View>;
}
function SummaryView({hike}: {hike: FinishedHike}) {
  const {controller, store, uid} = useHike();
  const insets = useSafeAreaInsets();
  function remove() {
    Alert.alert(t.deleteTrackTitle, t.deleteTrackBody, [{text: t.cancel, style: 'cancel'}, {text: t.delete, style: 'destructive', onPress: () => { void store.deleteFinished(uid, hike.id).then(() => controller.closeSummary()); }}]);
  }
  return <ScrollView style={{flex: 1, backgroundColor: colors.canvas}} contentContainerStyle={{paddingBottom: insets.bottom + spacing.xxl}} testID="hike-summary">
    <ForestHeader style={styles.header}>
      <Text style={styles.kicker}>{t.summaryTitle}</Text><Text style={styles.title} accessibilityRole="header">{hike.plan.name}</Text>
      <Text style={styles.sub}>{dateOf(hike.summary.startedAt)} · {clockOf(hike.summary.startedAt)}–{clockOf(hike.summary.finishedAt)}</Text>
    </ForestHeader>
    <View style={styles.body}><Card><SummaryRows hike={hike} /></Card>
      <Button title={t.close} onPress={() => controller.closeSummary()} />
      <Button title={t.deleteTrack} variant="ghost" icon="trash-can-outline" onPress={remove} />
    </View>
  </ScrollView>;
}

const styles = StyleSheet.create({
  empty: {flex: 1, padding: spacing.xl, justifyContent: 'center', gap: spacing.lg, backgroundColor: colors.canvas},
  header: {padding: spacing.lg, gap: spacing.sm}, kicker: {...typography.overline, color: colors.onForestMuted},
  title: {fontSize: 26, lineHeight: 31, fontWeight: '800', color: colors.onForest}, sub: {...typography.body, color: colors.onForestMuted},
  body: {padding: spacing.lg, gap: spacing.md}, preview: {height: 200, borderRadius: radii.card, overflow: 'hidden'},
  before: {backgroundColor: colors.warning, borderWidth: 1, borderColor: colors.amberLine, gap: spacing.sm}, row: {flexDirection: 'row', gap: spacing.sm, alignItems: 'flex-start'},
  activeRoot: {flex: 1, backgroundColor: colors.canvas},
  top: {position: 'absolute', top: 0, left: 0, right: 0, paddingHorizontal: spacing.md, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start'},
  chip: {flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: colors.surface, borderRadius: radii.pill, paddingHorizontal: 12, paddingVertical: 8, maxWidth: '70%'},
  chipAmber: {backgroundColor: colors.warning}, chipRed: {backgroundColor: colors.errorSoft}, chipText: {fontSize: 13, lineHeight: 17, fontWeight: '700', color: colors.forest, flexShrink: 1},
  topLeft: {flexDirection: 'row', gap: spacing.sm, alignItems: 'center', flexShrink: 1},
  mapButtons: {gap: spacing.sm}, round: {width: 48, height: 48, borderRadius: 24, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center'},
  sheet: {position: 'absolute', left: 0, right: 0, bottom: 0, backgroundColor: colors.surface, borderTopLeftRadius: radii.hero, borderTopRightRadius: radii.hero, padding: spacing.lg, gap: spacing.sm},
  figures: {flexDirection: 'row', gap: spacing.md}, figure: {flex: 1, gap: 2},
  controls: {flexDirection: 'row', gap: spacing.sm, marginTop: spacing.xs},
  moreButton: {flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4, minHeight: 40}, moreText: {...typography.caption, fontWeight: '700'},
  switchRow: {flexDirection: 'row', alignItems: 'center', gap: spacing.md},
  banner: {backgroundColor: colors.soft, borderRadius: radii.control, padding: spacing.md, gap: spacing.xs}, bannerAmber: {backgroundColor: colors.warning, borderWidth: 1, borderColor: colors.amberLine},
  bannerActions: {flexDirection: 'row', gap: spacing.sm, flexWrap: 'wrap'},
  restore: {borderWidth: 1, borderColor: colors.amberLine, backgroundColor: colors.warning},
  summaryRow: {flexDirection: 'row', gap: spacing.md, alignItems: 'center', minHeight: 32},
});
