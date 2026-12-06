import { useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, Pressable, StyleSheet, Text, View } from 'react-native';
import { PACE_LABELS, PACE_NOTE, PreparationPreferencesSchema, SCHEDULE_WARNING_TEXT, calendarDateInZone, computeSchedule, deriveWarnings,
  forecastAgeMinutes, formatHikingDistance, formatHikingDuration, formatSlovenianNumber, isForecastStale, resolveLocalDeparture, routeFigures,
  scheduleFingerprint, weatherFingerprint, ROUTE_FIGURE_LABELS, type PacePreset, type PreparationPreferences, type ScheduleWeather,
  type SelectedRouteSnapshot, type StoredPreparation } from '@walkie/shared';
import { requestForecast, requestPreparation } from './api';
import { PreparationClientError } from './preparation-api';
import { adviceOutdatedReasons, ageLabel, forecastCurrent, inputsOf, localClock, localDateLabel, outdatedText, preferencesFingerprint,
  type PlanScheduleSession } from './plan-schedule';
import { createRequestVersion } from './planning';
import { useOptionalHikerProfile } from './profile/HikerProfileProvider';
import { Button, Disclosure, FormField, InlineStatus } from './components/ui';
import { PreparationContent, PreparationDetails } from './components/PreparationContent';
import { colors, radii, spacing, typography } from './theme';
import { createStrings, prepStrings } from './strings';

const experiences: {value: PreparationPreferences['experience']; label: string}[] = [
  {value: null, label: 'Brez izbire'}, {value: 'beginner', label: 'Začetnik'},
  {value: 'regular', label: 'Redni pohodnik'}, {value: 'experienced', label: 'Izkušen pohodnik'},
];
const paces: PacePreset[] = ['relaxed', 'standard', 'brisk'];

// Correlation only: session-local sequence, with no device/user identifiers.
let requestSequence = 0;

type Busy = {kind: 'idle'} | {kind: 'loading'} | {kind: 'error'; message: string};

// F5: schedule, hourly forecast and AI preparation for the EXACT selected route (Create, Moje poti, Planner
// and Details all use this one panel). It never calculates or requests a route: it gets a snapshot.
export function PreparationPanel({route, schedule, active = true, onBack}: {
  route: SelectedRouteSnapshot | null; schedule: PlanScheduleSession; active?: boolean; onBack?: () => void;
}) {
  const state = schedule.state;
  const profilePace = useOptionalHikerProfile()?.profile?.pace ?? null;
  const activeRef = useRef(active); activeRef.current = active;
  const inputs = useMemo(() => inputsOf(state, route), [state, route]);
  const result = useMemo(() => route ? computeSchedule(route, inputs) : null, [route, inputs]);
  const scheduleFp = useMemo(() => route ? scheduleFingerprint(route, inputs) : null, [route, inputs]);
  const forecast = forecastCurrent(state, route, inputs);
  const [now, setNow] = useState(Date.now);
  const [forecastBusy, setForecastBusy] = useState<Busy>({kind: 'idle'});
  const [adviceBusy, setAdviceBusy] = useState<Busy>({kind: 'idle'});
  const [retryUntil, setRetryUntil] = useState(0);
  const [formOpen, setFormOpen] = useState(false);
  const [dateText, setDateText] = useState('');
  const [timeText, setTimeText] = useState('');
  const [formMessage, setFormMessage] = useState<string | null>(null);
  const [minutes, setMinutes] = useState(state.preferences.availableMinutes === null ? '' : String(state.preferences.availableMinutes));
  const [prefsOpen, setPrefsOpen] = useState(false);
  const forecastVersion = useRef(createRequestVersion()).current;
  const adviceVersion = useRef(createRequestVersion()).current;
  const forecastAbort = useRef<AbortController | null>(null);
  const adviceAbort = useRef<AbortController | null>(null);
  const adviceBusyRef = useRef(false);
  const baseline = useRef({route: route?.fingerprint ?? null, schedule: scheduleFp});
  const zoneAsked = useRef<string | null>(null);
  const zone = route?.waypoints[0]?.timeZone ?? null;
  const url = process.env.EXPO_PUBLIC_API_URL;

  useEffect(() => () => { forecastVersion.next(); adviceVersion.next(); forecastAbort.current?.abort(); adviceAbort.current?.abort(); }, [forecastVersion, adviceVersion]);
  useEffect(() => { const timer = setInterval(() => setNow(Date.now()), 30000); return () => clearInterval(timer); }, []);
  useEffect(() => {
    if (!retryUntil) return;
    const timer = setInterval(() => { const time = Date.now(); setNow(time); if (time >= retryUntil) clearInterval(timer); }, 1000);
    return () => clearInterval(timer);
  }, [retryUntil]);
  useEffect(() => {
    if (!active) return;
    if (adviceBusy.kind === 'loading') AccessibilityInfo.announceForAccessibility('Priprava priporočil poteka.');
    else if (adviceBusy.kind === 'error') AccessibilityInfo.announceForAccessibility(adviceBusy.message);
  }, [adviceBusy, active]);

  const fingerprintOfRoute = route?.fingerprint ?? null;
  // Any change of route, schedule or preferences supersedes a pending AI request: its late answer is discarded.
  const prefsFp = preferencesFingerprint(state.preferences);
  const settled = useRef({route: fingerprintOfRoute, schedule: scheduleFp, prefs: prefsFp});
  useEffect(() => {
    const before = settled.current;
    settled.current = {route: fingerprintOfRoute, schedule: scheduleFp, prefs: prefsFp};
    if (before.route === fingerprintOfRoute && before.schedule === scheduleFp && before.prefs === prefsFp) return;
    adviceVersion.next(); adviceAbort.current?.abort(); adviceBusyRef.current = false; setAdviceBusy({kind: 'idle'});
  }, [fingerprintOfRoute, scheduleFp, prefsFp, adviceVersion]);
  async function loadForecast(purpose: 'forecast' | 'zones' = 'forecast') {
    if (!route || !url) { if (!url) setForecastBusy({kind: 'error', message: prepStrings.noConnection}); return; }
    forecastAbort.current?.abort();
    const abort = new AbortController(); forecastAbort.current = abort;
    const current = forecastVersion.next();
    setForecastBusy({kind: 'loading'});
    try {
      const response = await requestForecast(url, {schemaVersion: 2, requestId: `forecast_${++requestSequence}`, route,
        schedule: purpose === 'zones' ? {departureDateTime: null, pace: null} : inputs}, abort.signal);
      if (!forecastVersion.isCurrent(current)) return;
      schedule.patch({zones: response.waypointTimeZones ?? state.zones,
        ...(purpose === 'forecast' && scheduleFp !== null ? {forecast: {routeFingerprint: response.routeFingerprint,
          scheduleFingerprint: scheduleFp, weather: response.weather}} : {})});
      setForecastBusy({kind: 'idle'});
    } catch (error) {
      if (!forecastVersion.isCurrent(current)) return;
      setForecastBusy({kind: 'error', message: error instanceof PreparationClientError ? error.message : prepStrings.forecastFailed});
    }
  }
  // Older plans carry no destination zone: it is resolved once, online, from the coordinates (never the device).
  useEffect(() => {
    if (route && zone === null && zoneAsked.current !== route.fingerprint) { zoneAsked.current = route.fingerprint; void loadForecast('zones'); }
  }, [fingerprintOfRoute, zone]);
  // After a change made in this session (departure, pace, breaks, route) the forecast follows; opening a plan never refreshes it.
  useEffect(() => {
    if (!route || result?.status !== 'available' || forecast) return;
    if (baseline.current.route === route.fingerprint && baseline.current.schedule === scheduleFp) return;
    const timer = setTimeout(() => { baseline.current = {route: route.fingerprint, schedule: scheduleFp}; void loadForecast(); }, 600);
    return () => clearTimeout(timer);
  }, [fingerprintOfRoute, scheduleFp, result?.status, forecast]);

  function openForm() {
    const first = result?.status === 'available' ? result.departure : inputs.departureDateTime;
    setDateText(first ? first.slice(0, 10) : zone ? calendarDateInZone(Date.now(), zone) : '');
    setTimeText(first ? first.slice(11, 16) : ''); setFormMessage(null); setFormOpen(true);
  }
  function applyDeparture() {
    if (!zone) { setFormMessage(prepStrings.zoneUnknown); return; }
    const resolved = resolveLocalDeparture(zone, dateText.trim(), timeText.trim());
    if (resolved.status === 'invalid') { setFormMessage(prepStrings.invalidTime); return; }
    if (resolved.status === 'gap') { setFormMessage(prepStrings.dstGap); return; }
    schedule.patch({departureDateTime: resolved.iso});
    setFormMessage(resolved.ambiguous ? prepStrings.dstFold : null); setFormOpen(resolved.ambiguous);
    if (!resolved.ambiguous) AccessibilityInfo.announceForAccessibility(prepStrings.timelineUpdated);
  }
  function setPace(pace: PacePreset) { schedule.patch({pace: pace === 'standard' ? null : pace}); }

  const preferences = PreparationPreferencesSchema.safeParse({experience: state.preferences.experience,
    availableMinutes: minutes.trim() === '' ? null : /^\d+$/.test(minutes) ? Number(minutes) : NaN});
  function changeExperience(experience: PreparationPreferences['experience']) {
    schedule.patch({preferences: {...state.preferences, experience}});
  }
  function changeMinutes(text: string) {
    setMinutes(text);
    const parsed = PreparationPreferencesSchema.safeParse({experience: state.preferences.experience,
      availableMinutes: text.trim() === '' ? null : /^\d+$/.test(text) ? Number(text) : NaN});
    if (parsed.success) schedule.patch({preferences: parsed.data});
  }
  const remaining = Math.max(0, Math.ceil((retryUntil - now) / 1000));
  async function prepare() {
    if (!route || !url || !preferences.success || adviceBusyRef.current || Date.now() < retryUntil) return;
    const current = adviceVersion.next();
    const abort = new AbortController(); adviceAbort.current = abort;
    adviceBusyRef.current = true; setAdviceBusy({kind: 'loading'});
    try {
      const response = await requestPreparation(url, {schemaVersion: 2, requestId: `preparation_${++requestSequence}`, route, schedule: inputs,
        preferences: preferences.data}, abort.signal);
      if (!adviceVersion.isCurrent(current)) return;
      const stored: StoredPreparation = {routeFingerprint: response.routeFingerprint, scheduleFingerprint: scheduleFp,
        weatherFingerprint: weatherFingerprint(response.weather), preferencesFingerprint: preferencesFingerprint(preferences.data),
        generatedAt: new Date().toISOString(), source: response.source, suggestions: response.dto.suggestions, noticeCodes: response.noticeCodes};
      schedule.patch({preparation: stored, preferences: preferences.data, zones: response.waypointTimeZones ?? state.zones,
        ...(scheduleFp !== null ? {forecast: {routeFingerprint: response.routeFingerprint, scheduleFingerprint: scheduleFp, weather: response.weather}} : {})});
      setAdviceBusy({kind: 'idle'}); setPrefsOpen(false);
      if (activeRef.current) AccessibilityInfo.announceForAccessibility('Predlogi priprave so prikazani.');
    } catch (error) {
      if (!adviceVersion.isCurrent(current)) return;
      const retry = error instanceof PreparationClientError ? error.retryAfterSeconds : 0;
      setNow(Date.now()); setRetryUntil(retry ? Date.now() + retry * 1000 : 0);
      setAdviceBusy({kind: 'error', message: error instanceof PreparationClientError ? error.message : 'Priprava ni uspela. Poskusite znova.'});
    } finally { if (adviceVersion.isCurrent(current)) adviceBusyRef.current = false; }
  }

  if (!route) return <View style={styles.body}>
    {onBack && <Button title="Nazaj na načrt poti" variant="secondary" icon="arrow-left" onPress={onBack} />}
    <InlineStatus message="Najprej načrtujte pot." />
  </View>;
  const figures = routeFigures({distanceMeters: route.stats.distanceMeters, elevationGainMeters: route.stats.elevationGainMeters,
    durationSeconds: route.stats.providerDurationSeconds}, inputs.pace);
  const available = result?.status === 'available' ? result : null;
  const breakSeconds = route.stops.reduce((sum, stop) => sum + stop.breakMinutes * 60, 0);
  const walking = available ? available.totals.adjustedWalkingSeconds : figures.walkingSeconds;
  const warnings = deriveWarnings(result!, forecast?.weather ?? null, preferences.success ? preferences.data.availableMinutes : state.preferences.availableMinutes, now)
    .filter(warning => warning.code !== 'ESTIMATE_APPROXIMATE');
  const advice = state.preparation;
  const reasons = adviceOutdatedReasons(state, route, inputs);
  const stale = forecast?.weather.status !== undefined && forecast.weather.status !== 'unavailable' && isForecastStale(forecast.weather.retrievedAt, now);
  const departureText = available ? `${localDateLabel(available.departure)} · ${localClock(available.departure)}` : null;
  const paceNow: PacePreset = inputs.pace ?? 'standard';
  const primary: 'departure' | 'forecast' | 'advice' | null = result?.status !== 'available' ? (result?.status === 'unavailable' && ['no_departure', 'invalid_departure'].includes(result.reason) ? 'departure' : null)
    : !forecast ? 'forecast' : !advice || reasons.length ? 'advice' : null;
  const disabledAdvice = !preferences.success || adviceBusy.kind === 'loading' || remaining > 0;

  return <View style={styles.body} testID="preparation-panel">
    {onBack && <Button title="Nazaj na načrt poti" variant="secondary" icon="arrow-left" onPress={onBack} />}
    <View style={styles.header}>
      <Text accessibilityRole="header" style={styles.title}>Priprava na pohod</Text>
      <Text style={styles.headerText} accessibilityLabel={`Razdalja: ${formatHikingDistance(route.stats.distanceMeters)}`}>{formatHikingDistance(route.stats.distanceMeters)}
        {route.stats.elevationGainMeters === null ? '' : ` · ↑ ${formatSlovenianNumber(route.stats.elevationGainMeters)} m`}</Text>
      {walking !== null
        ? <Text style={styles.headline} accessibilityLabel={`${ROUTE_FIGURE_LABELS.walkingTime}: ${formatHikingDuration(walking)}`}>
          ≈ {formatHikingDuration(walking + breakSeconds)} {breakSeconds > 0 ? `(hoja ${formatHikingDuration(walking)} + odmori ${formatHikingDuration(breakSeconds)})` : 'hoje'}</Text>
        : <Text style={styles.headerText}>Čas poti za to pot ni na voljo.</Text>}
      {available && <Text style={styles.finish} testID="schedule-headline">Odhod {localClock(available.departure)} · prihod ≈ {localClock(available.completion)}
        {available.crossesMidnight ? ` (${localDateLabel(available.completion)})` : ''}</Text>}
    </View>
    <Disclosure title={prepStrings.approximateTitle} summary={prepStrings.approximateSummary}>
      <Text style={typography.body}>{SCHEDULE_WARNING_TEXT.ESTIMATE_APPROXIMATE}</Text>
      <Text style={typography.caption}>{PACE_NOTE}</Text>
    </Disclosure>

    {zone === null && <InlineStatus message={prepStrings.zoneUnknown} />}
    {primary === 'departure' && !formOpen && <Button title={prepStrings.setDeparture} icon="clock-edit-outline" onPress={openForm} />}
    {primary === 'forecast' && <Button title={forecastBusy.kind === 'loading' ? prepStrings.loadingForecast : prepStrings.refreshForecast} icon="weather-partly-cloudy"
      busy={forecastBusy.kind === 'loading'} onPress={() => { baseline.current = {route: route.fingerprint, schedule: scheduleFp}; void loadForecast(); }} />}

    <Disclosure title={prepStrings.departureSection} expanded={formOpen} onToggle={() => formOpen ? setFormOpen(false) : openForm()}
      summary={departureText ?? prepStrings.departureNotSet}>
      <View style={styles.preferences}>
        {zone && <Text style={typography.caption}>{prepStrings.localTimeNote(zone)}</Text>}
        <FormField label="Datum odhoda (LLLL-MM-DD)" hint="Datum v kraju začetka pohoda." accessibilityLabel="Datum odhoda" value={dateText} maxLength={10}
          autoCapitalize="none" autoCorrect={false} placeholder="2027-07-10" onChangeText={setDateText} />
        <FormField label="Ura odhoda (UU:MM)" hint="Krajevni čas začetka pohoda." accessibilityLabel="Ura odhoda" value={timeText} maxLength={5}
          autoCapitalize="none" autoCorrect={false} keyboardType="numbers-and-punctuation" placeholder="08:00" onChangeText={setTimeText} />
        {formMessage && <InlineStatus kind={formMessage === prepStrings.dstFold ? 'info' : 'error'} message={formMessage} />}
        <Button title={prepStrings.applyDeparture} disabled={!zone || !dateText.trim() || !timeText.trim()} onPress={applyDeparture} />
        {inputs.departureDateTime !== null && <Button title={prepStrings.clearDeparture} variant="ghost" icon="close"
          onPress={() => { schedule.patch({departureDateTime: null}); setFormOpen(false); }} />}
      </View>
    </Disclosure>
    {result?.status === 'unavailable' && result.reason !== 'no_departure' && <InlineStatus kind="error" message={prepStrings.unavailable[result.reason]} />}

    <View style={styles.card}>
      <Text accessibilityRole="header" style={typography.heading}>{prepStrings.paceTitle}</Text>
      <View style={styles.choices}>{paces.map(pace => <Pressable key={pace} accessibilityRole="radio" accessibilityLabel={`${PACE_LABELS[pace].name} — ${PACE_LABELS[pace].detail}`}
        accessibilityState={{selected: paceNow === pace}} onPress={() => setPace(pace)} style={[styles.choice, paceNow === pace && styles.selected]}>
        <Text style={paceNow === pace ? styles.selectedText : typography.body}>{PACE_LABELS[pace].name}</Text>
        <Text style={paceNow === pace ? styles.selectedCaption : typography.caption}>{PACE_LABELS[pace].detail}</Text>
      </Pressable>)}</View>
      {profilePace !== null && paceNow === profilePace && <Text testID="pace-from-profile" style={typography.caption}>Tvoj običajni tempo iz profila.</Text>}
      <Text style={typography.caption}>{PACE_NOTE}</Text>
    </View>

    {available && <View style={styles.card} testID="schedule-timeline">
      <Text accessibilityRole="header" style={typography.heading}>{prepStrings.timeline}</Text>
      {available.points.map(point => {
        const label = point.role === 'start' ? createStrings.start : point.role === 'end' ? createStrings.end : point.label ?? createStrings.via(point.index);
        const hour = forecast?.weather.points.find(entry => entry.pointIndex === point.index);
        const other = point.timeZone !== available.timeZone ? ` (${point.timeZone})` : '';
        return <View key={point.index} style={styles.row} accessible accessibilityLabel={`${label}: ${point.arrival ? `prihod ${localClock(point.arrival)}` : `odhod ${localClock(point.departure)}`}`}>
          <Text style={styles.rowTime}>{localClock(point.arrival ?? point.departure)}</Text>
          <View style={styles.rowText}>
            <Text style={styles.rowLabel}>{label}{other}</Text>
            {point.breakMinutes > 0 && <Text style={typography.caption}>Odmor {point.breakMinutes} min · odhod {localClock(point.departure)}</Text>}
            {hour && <Text style={typography.caption}>{formatSlovenianNumber(hour.temperatureC)} °C · padavine {formatSlovenianNumber(hour.precipitationProbability)} % · veter {formatSlovenianNumber(hour.windSpeedKmh)} km/h</Text>}
          </View>
        </View>;
      })}
      {forecast && <ForecastNote weather={forecast.weather} now={now} stale={stale} schedulePoints={available.points.length}
        sunrise={forecast.weather.daily[0]?.sunrise} sunset={forecast.weather.daily[0]?.sunset} />}
      {!forecast && forecastBusy.kind === 'loading' && <InlineStatus kind="loading" label={prepStrings.loadingForecast} message={prepStrings.loadingForecast} />}
      {forecastBusy.kind === 'error' && <InlineStatus kind="error" message={forecastBusy.message} />}
      {state.forecast && !forecast && <OutdatedForecast weather={state.forecast.weather} now={now} />}
      {forecast && <Button title={prepStrings.refreshForecast} variant="secondary" icon="refresh" onPress={() => { void loadForecast(); }} busy={forecastBusy.kind === 'loading'} />}
    </View>}

    {warnings.length > 0 && <View style={[styles.card, styles.warning]} testID="schedule-warnings">
      {warnings.slice(0, 3).map(warning => <Text key={warning.code} style={styles.warningText} accessibilityRole="alert">• {SCHEDULE_WARNING_TEXT[warning.code]}</Text>)}
      {warnings.length > 3 && <Disclosure title={`Več opozoril (${warnings.length - 3})`} flat>
        {warnings.slice(3).map(warning => <Text key={warning.code} style={typography.body}>• {SCHEDULE_WARNING_TEXT[warning.code]}</Text>)}
      </Disclosure>}
    </View>}

    <Disclosure title="Uredi nastavitve" expanded={prefsOpen} onToggle={() => setPrefsOpen(value => !value)}
      summary={`${experiences.find(option => option.value === state.preferences.experience)!.label} · ${preferences.success && preferences.data.availableMinutes !== null ? `${formatSlovenianNumber(preferences.data.availableMinutes)} min na voljo` : minutes.trim() ? 'Preverite čas' : 'Čas ni določen'}`}>
      <View style={styles.preferences}>
        <Text accessibilityRole="header" style={typography.heading}>Pohodniške izkušnje (izbirno)</Text>
        <View style={styles.choices}>{experiences.map(option => <Pressable key={option.label} accessibilityRole="radio" accessibilityLabel={option.label}
          accessibilityState={{selected: state.preferences.experience === option.value}} onPress={() => changeExperience(option.value)}
          style={[styles.choice, state.preferences.experience === option.value && styles.selected]}>
          <Text style={state.preferences.experience === option.value ? styles.selectedText : typography.body}>{option.label}</Text>
        </Pressable>)}</View>
        <FormField label="Razpoložljivi čas (minute, izbirno)" hint="Čas za celoten pohod, vključno z odmori. Pustite prazno, če še ni določen."
          accessibilityLabel="Razpoložljivi čas v minutah" keyboardType="number-pad" value={minutes} maxLength={5} placeholder="Brez omejitve"
          onChangeText={changeMinutes} />
        {!preferences.success && <InlineStatus kind="error" message="Vnesite celo število od 1 do 1.440 ali pustite prazno." />}
      </View>
    </Disclosure>

    {advice && reasons.length > 0 && <InlineStatus icon="history" message={`${prepStrings.adviceOutdated}: ${reasons.map(reason => outdatedText[reason]).join(', ')}.`} />}
    <Button title={adviceBusy.kind === 'loading' ? 'Pripravljam predloge…' : adviceBusy.kind === 'error' ? 'Poskusi znova' : advice ? 'Osveži AI priporočila' : 'Pripravi AI priporočila'}
      variant={primary === 'advice' || !advice ? 'primary' : 'secondary'} disabled={disabledAdvice} busy={adviceBusy.kind === 'loading'} onPress={() => { void prepare(); }} />
    {result?.status !== 'available' && <Text style={typography.caption}>{prepStrings.adviceWithoutSchedule}</Text>}
    {adviceBusy.kind === 'loading' && <View style={styles.loading} accessibilityLiveRegion="polite">
      <InlineStatus kind="loading" label="Priprava priporočil poteka" message="Pripravljamo predloge za izbrano pot…" />
    </View>}
    {adviceBusy.kind === 'error' && <InlineStatus kind="error" message={adviceBusy.message} />}
    {remaining > 0 && <Text accessibilityLiveRegion="polite" style={typography.body}>Ponovni poskus čez {formatSlovenianNumber(remaining)} s.</Text>}
    {advice && <View style={reasons.length ? styles.outdated : undefined}>
      <Text style={typography.caption}>{prepStrings.adviceAge(ageLabel(forecastAgeMinutes(advice.generatedAt, now)))}</Text>
      <PreparationContent key={advice.generatedAt} advice={advice} route={route} schedule={result!} />
    </View>}
    <Text style={styles.safety}>AI ni strokovno varnostno navodilo. Označena oprema ne potrjuje varnosti pohoda. Preverite uradno napoved in stanje poti.</Text>
    <PreparationDetails advice={advice} route={route} weather={forecast?.weather ?? null} />
  </View>;
}

function ForecastNote({weather, now, stale, schedulePoints, sunrise, sunset}: {weather: ScheduleWeather; now: number; stale: boolean; schedulePoints: number;
  sunrise?: string | undefined; sunset?: string | undefined}) {
  if (weather.status === 'unavailable') return <InlineStatus message={prepStrings.weatherUnavailable[weather.reason]} />;
  return <View style={styles.note} testID="forecast-note">
    {weather.status === 'partial' && <Text style={typography.caption}>{prepStrings.weatherPartial(weather.points.length, schedulePoints)}</Text>}
    {sunrise && sunset && <Text style={typography.caption}>Sončni vzhod {localClock(sunrise)} · zahod {localClock(sunset)}</Text>}
    <Text style={typography.caption} testID="forecast-age">{prepStrings.forecastAge(ageLabel(forecastAgeMinutes(weather.retrievedAt, now)))} · Open-Meteo · urne napovedi ob prihodu, ne vmes.</Text>
    {stale && <InlineStatus icon="clock-alert-outline" message={prepStrings.forecastStale} />}
  </View>;
}
function OutdatedForecast({weather, now}: {weather: ScheduleWeather; now: number}) {
  return <Disclosure title={prepStrings.forecastOutdated} summary={weather.status === 'unavailable' ? undefined : prepStrings.forecastAge(ageLabel(forecastAgeMinutes(weather.retrievedAt, now)))}>
    {weather.status === 'unavailable' ? <Text style={typography.caption}>{prepStrings.weatherUnavailable[weather.reason]}</Text>
      : weather.points.map(point => <Text key={point.pointIndex} style={typography.caption}>{localClock(point.at)} · {formatSlovenianNumber(point.temperatureC)} °C · padavine {formatSlovenianNumber(point.precipitationProbability)} % · veter {formatSlovenianNumber(point.windSpeedKmh)} km/h</Text>)}
  </Disclosure>;
}
const styles = StyleSheet.create({
  body: {gap: spacing.md},
  header: {backgroundColor: colors.forest, padding: spacing.lg, borderRadius: radii.control, gap: spacing.xs},
  title: {...typography.section, color: colors.surface}, headerText: {...typography.body, color: colors.soft},
  headline: {...typography.heading, color: colors.surface}, finish: {...typography.body, color: colors.surface, fontWeight: '700'},
  card: {gap: spacing.sm, padding: spacing.md, backgroundColor: colors.surface, borderRadius: radii.card},
  preferences: {gap: spacing.md}, choices: {flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm},
  choice: {minHeight: 48, minWidth: 48, padding: spacing.md, borderRadius: radii.control, borderWidth: 1, borderColor: colors.border, justifyContent: 'center', flexGrow: 1, flexBasis: 100},
  selected: {backgroundColor: colors.primary}, selectedText: {...typography.body, color: colors.surface, fontWeight: '700'}, selectedCaption: {...typography.caption, color: colors.surface},
  row: {flexDirection: 'row', gap: spacing.md, minHeight: 44, alignItems: 'flex-start'},
  rowTime: {...typography.heading, minWidth: 56, fontVariant: ['tabular-nums']}, rowText: {flex: 1, gap: 2}, rowLabel: {...typography.body, fontWeight: '700'},
  note: {gap: spacing.xs}, warning: {backgroundColor: colors.warning}, warningText: {...typography.body, fontWeight: '700'},
  outdated: {opacity: 0.7},
  loading: {minHeight: 48, padding: spacing.sm, backgroundColor: colors.soft, borderRadius: radii.control, gap: spacing.sm},
  safety: {...typography.caption, borderTopWidth: 1, borderTopColor: colors.divider, paddingTop: spacing.md},
});
