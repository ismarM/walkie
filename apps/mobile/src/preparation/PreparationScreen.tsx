import { useState, type ReactNode } from 'react';
import { AccessibilityInfo, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SCHEDULE_WARNING_TEXT, deriveWarnings, formatHikingDistance, formatSlovenianNumber, type GeoPoint, type SelectedRouteSnapshot } from '@walkie/shared';
import { ExportScreen } from '../export/ExportScreen';
import { exportAvailable } from '../export/export-native';
import type { ExportSource } from '../export/export-plan';
import { Button, Disclosure, ForestHeader, Icon, InlineStatus } from '../components/ui';
import type { PlanScheduleSession } from '../plan-schedule';
import { exportStrings, prepStrings as t } from '../strings';
import { colors, elevation, spacing, typography } from '../theme';
import { ChecklistCard } from './ChecklistCard';
import { PreparationDetails } from './PreparationDetails';
import { SaveSheet, type PreparationSave } from './SaveSheet';
import { ScheduleCard } from './ScheduleCard';
import { ScheduleSheet, type ScheduleChoice } from './ScheduleSheet';
import { usePreparation } from './use-preparation';
import { WeatherCard, WeatherWarnings, type PointNames } from './WeatherCard';

export type PreparationScreenProps = {
  title: string; route: SelectedRouteSnapshot | null; schedule: PlanScheduleSession; active: boolean; onBack: () => void;
  onStart: () => void; save: PreparationSave;
  /** Display names of the points (searched places); null entries fall back to stop labels and roles. */
  names?: PointNames;
  /** The hike day the plan already has without a departure time (the request date). */
  plannedDay?: string | null;
  /** The sheet behind "Dodaj odmor"; without it there is no such button (a Planner route has no intermediate points). */
  breaks?: (onClose: () => void) => ReactNode;
  /** UI3: the line and facts for the PDF; null while the plan has no line to draw. */
  exportSource?: ExportSource | null;
  // Catalogue routes only
  badges?: ReactNode; subtitle?: string; figuresNote?: string; notices?: ReactNode; direction?: ReactNode; belowSchedule?: ReactNode; daylightAt?: GeoPoint; lineSources?: string; lineNote?: string; more?: ReactNode;
  /** Shown instead of the preparation until the hiker has acknowledged something (a held route). */
  gate?: ReactNode;
};

/** UI2: the one preparation screen of Planner, Create and catalogue plans (docs/product/UI2_PRIPRAVA.md §3.2). */
export function PreparationScreen({title, route, schedule, active, onBack, onStart, save, names = [], plannedDay = null, breaks, badges, subtitle, figuresNote, notices, direction,
  belowSchedule, daylightAt, lineNote, lineSources, more, gate, exportSource = null}: PreparationScreenProps) {
  const {prepared, zone, now, busy, load, retryZone} = usePreparation(route, schedule, active);
  const [sheet, setSheet] = useState<'schedule' | 'breaks' | 'save' | 'export' | null>(null);
  const [ambiguous, setAmbiguous] = useState(false);
  const [justSaved, setJustSaved] = useState(false);
  const {state} = schedule, close = () => setSheet(null);

  function applySchedule(choice: ScheduleChoice, fold: boolean) {
    schedule.patch({departureDateTime: choice.departureDateTime, pace: choice.pace, preferences: {...state.preferences, availableMinutes: choice.availableMinutes}});
    setAmbiguous(fold); setSheet(null);
    AccessibilityInfo.announceForAccessibility(t.timelineUpdated);
  }
  const header = <ForestHeader style={styles.header}>
    <View style={styles.headRow}>
      <Pressable accessibilityRole="button" accessibilityLabel={t.back} onPress={onBack} style={({pressed}) => [styles.back, pressed && {opacity: 0.7}]}><Icon name="chevron-left" size={26} color={colors.onForest} /></Pressable>
      <View style={styles.headText}>
        <Text style={styles.kicker}>{t.title}</Text>
        <Text accessibilityRole="header" style={styles.title}>{title}</Text>
        {subtitle && <Text style={styles.kicker}>{subtitle}</Text>}
        {route && <Text style={styles.figures} accessibilityLabel={`Razdalja: ${formatHikingDistance(route.stats.distanceMeters)}${route.stats.elevationGainMeters === null ? '' : `, vzpon: ${formatSlovenianNumber(route.stats.elevationGainMeters)} m`}`}>
          {formatHikingDistance(route.stats.distanceMeters)}{route.stats.elevationGainMeters === null ? '' : ` · ↑ ${formatSlovenianNumber(route.stats.elevationGainMeters)} m`}{figuresNote ? ` ${figuresNote}` : ''}</Text>}
      </View>
    </View>
    {badges && <View style={styles.badges}>{badges}</View>}
  </ForestHeader>;
  if (!route || !prepared || gate) return <ScrollView testID="preparation-panel" contentInsetAdjustmentBehavior="never" contentContainerStyle={styles.scroll}>
    <View style={styles.overscroll} />{header}
    <View style={styles.body}>{notices}{gate ?? <InlineStatus message={t.noRoute} />}</View>
  </ScrollView>;

  const available = prepared.schedule.status === 'available' ? prepared.schedule : null;
  // No time model (an unvalidated or height-less catalogue route): no departure, arrival or weather is shown, and nothing is guessed.
  const timed = route.legs.every(leg => leg.durationSeconds !== null);
  const reason = prepared.schedule.status === 'unavailable' ? prepared.schedule.reason : null;
  const problem = !timed ? 'no_timing_model' : reason === 'no_departure' || (reason === 'time_zone_unknown' && zone === null) ? null : reason;
  const breakMinutes = route.stops.reduce((sum, stop) => sum + stop.breakMinutes, 0);
  const exportable = exportSource !== null && exportAvailable();
  const warnings = deriveWarnings(prepared.schedule, prepared.forecast?.weather ?? null, state.preferences.availableMinutes, now).filter(warning => warning.code !== 'ESTIMATE_APPROXIMATE');
  return <View style={styles.root}>
    <ScrollView testID="preparation-panel" contentInsetAdjustmentBehavior="never" contentContainerStyle={styles.scroll}>
      <View style={styles.overscroll} />{header}
      <View style={styles.body}>
        {notices}
        <ScheduleCard prepared={prepared} breakMinutes={breakMinutes} timed={timed} onEdit={() => setSheet('schedule')} onBreaks={breaks ? () => setSheet('breaks') : null}>{direction}</ScheduleCard>
        {timed && zone === null && busy.kind !== 'loading' && <><InlineStatus message={t.zoneUnknown} /><Button title={t.retry} icon="refresh" variant="secondary" onPress={retryZone} /></>}
        {ambiguous && available && <InlineStatus message={t.dstFold} />}
        {problem && !(problem === 'no_timing_model' && belowSchedule) && <InlineStatus kind={timed ? 'error' : 'info'} message={t.unavailable[problem]} />}
        {belowSchedule}
        <WeatherWarnings prepared={prepared} names={names} />
        {warnings.length > 0 && <View style={styles.warnings} testID="schedule-warnings">
          {warnings.slice(0, 3).map(warning => <Text key={warning.code} style={styles.warning} accessibilityRole="alert">{SCHEDULE_WARNING_TEXT[warning.code]}</Text>)}
          {warnings.length > 3 && <Disclosure title={`Več opozoril (${warnings.length - 3})`} flat>
            {warnings.slice(3).map(warning => <Text key={warning.code} style={typography.body}>{SCHEDULE_WARNING_TEXT[warning.code]}</Text>)}</Disclosure>}
        </View>}
        {available && <WeatherCard route={route} prepared={prepared} schedule={available} names={names} stored={state.forecast} busy={busy} now={now} onLoad={load} />}
        <ChecklistCard checklist={prepared.checklist} packed={state.packed} onPackedChange={schedule.setPacked} />
        <PreparationDetails route={route} weather={prepared.forecast?.weather ?? null} timed={timed} lineNote={lineNote} lineSources={lineSources} />
        {save.version && !save.dirty && <Button title={t.rename} variant="ghost" icon="pencil-outline" onPress={() => { setJustSaved(false); setSheet('save'); }} />}
        {more}
      </View>
    </ScrollView>
    <View style={[styles.bar, elevation.floating]}>
      {justSaved && !save.dirty && <Text accessibilityLiveRegion="polite" style={typography.caption}>{t.saved}</Text>}
      <View style={styles.actions}>
        {exportable && save.dirty && <Pressable accessibilityRole="button" accessibilityLabel={exportStrings.openLabel} onPress={() => setSheet('export')} style={({pressed}) => [styles.exportIcon, pressed && {opacity: 0.7}]}>
          <Icon name="file-pdf-box" size={24} /></Pressable>}
        {exportable && !save.dirty && <View style={styles.action}><Button title={exportStrings.open} label={exportStrings.openLabel} icon="file-pdf-box" variant="secondary" onPress={() => setSheet('export')} /></View>}
        {save.dirty && <View style={styles.action}><Button title={t.save} icon="content-save-outline" variant="secondary" onPress={() => setSheet('save')} /></View>}
        <View style={styles.main}><Button title={t.start} icon="play" onPress={onStart} /></View>
      </View>
    </View>
    {active && sheet === 'schedule' && <ScheduleSheet zone={zone} departure={prepared.inputs.departureDateTime} pace={state.pace} availableMinutes={state.preferences.availableMinutes} plannedDay={plannedDay}
      daylightAt={daylightAt} onApply={applySchedule} onClose={close} />}
    {active && sheet === 'export' && exportSource && <ExportScreen name={title} route={route} prepared={prepared} source={exportSource} names={names} onClose={close} />}
    {active && sheet === 'breaks' && breaks?.(close)}
    {active && sheet === 'save' && <SaveSheet save={save} onSaved={() => { setJustSaved(true); close(); AccessibilityInfo.announceForAccessibility(t.saved); }} onClose={close} />}
  </View>;
}
const styles = StyleSheet.create({
  root: {flex: 1, backgroundColor: colors.canvas}, scroll: {flexGrow: 1, backgroundColor: colors.canvas, paddingBottom: spacing.xl},
  overscroll: {position: 'absolute', top: -600, left: 0, right: 0, height: 600, backgroundColor: colors.forest},
  header: {paddingHorizontal: spacing.lg, paddingTop: spacing.md, paddingBottom: 52, gap: spacing.md},
  headRow: {flexDirection: 'row', alignItems: 'flex-start', gap: spacing.md}, headText: {flex: 1, gap: 2},
  back: {width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.glass, borderWidth: 1, borderColor: colors.glassLine},
  kicker: {fontSize: 14, lineHeight: 19, color: colors.onForestMuted}, title: {...typography.display, color: colors.onForest}, figures: {...typography.body, fontWeight: '600', color: colors.onForest},
  badges: {flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing.sm},
  body: {marginTop: -36, paddingHorizontal: spacing.lg, gap: spacing.lg},
  warnings: {gap: spacing.sm, padding: spacing.lg, borderRadius: 18, backgroundColor: colors.warning, borderWidth: 1, borderColor: colors.amberLine}, warning: {...typography.body, fontWeight: '700', color: colors.amber},
  bar: {backgroundColor: colors.surface, borderTopLeftRadius: 22, borderTopRightRadius: 22, paddingHorizontal: spacing.lg, paddingVertical: spacing.md, gap: spacing.xs},
  actions: {flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm}, action: {flexGrow: 1, flexBasis: 110},
  exportIcon: {width: 52, minHeight: 52, alignItems: 'center', justifyContent: 'center', borderRadius: 14, backgroundColor: colors.soft}, main: {flexGrow: 2, flexBasis: 170},
});
