import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Pressable, StyleSheet, Text, View } from 'react-native';
import { PreparationPreferencesSchema, formatSlovenianNumber, type HikePlanRequest, type PreparationPreferences, type PlannedRoute } from '@walkie/shared';
import { requestPreparation } from './api';
import { PreparationClientError, type PreparationResult } from './preparation-api';
import { createRequestVersion } from './planning';
import { Button, Disclosure, FormField, InlineStatus } from './components/ui';
import { RouteSummary } from './components/RouteSummary';
import { PreparationContent, PreparationDetails } from './components/PreparationContent';
import { colors, radii, spacing, typography } from './theme';

const experiences: {value: PreparationPreferences['experience']; label: string}[] = [
  {value: null, label: 'Brez izbire'}, {value: 'beginner', label: 'Začetnik'},
  {value: 'regular', label: 'Redni pohodnik'}, {value: 'experienced', label: 'Izkušen pohodnik'},
];

// Correlation only: session-local sequence, with no device/user identifiers.
let requestSequence = 0;

type State = {status: 'idle' | 'loading'} | {status: 'success'; result: PreparationResult} | {status: 'error'; message: string};
// App keys this boundary by plan revision: even an equal-input replan unmounts it.
export function PreparationPanel({hike,route,active = true,onBack}: {onBack?: () => void; hike: HikePlanRequest | null; route: Pick<PlannedRoute, 'distanceMeters' | 'durationSeconds' | 'elevationGainMeters'>; active?: boolean}) {
  const [experience, setExperience] = useState<PreparationPreferences['experience']>(null);
  const [minutes, setMinutes] = useState('');
  const [state, setState] = useState<State>({status: 'idle'});
  const [invalidated, setInvalidated] = useState(false);
  const [preferencesExpanded, setPreferencesExpanded] = useState(false);
  const [retryUntil, setRetryUntil] = useState(0);
  const [now, setNow] = useState(Date.now);
  const version = useRef(createRequestVersion()).current;
  const controller = useRef<AbortController | null>(null);
  const pending = useRef(false);
  const preferences = PreparationPreferencesSchema.safeParse({experience,
    availableMinutes: minutes.trim() === '' ? null : /^\d+$/.test(minutes) ? Number(minutes) : NaN});
  const remaining = Math.max(0, Math.ceil((retryUntil - now) / 1000));
  useEffect(() => () => { version.next(); controller.current?.abort(); }, [version]);
  useEffect(() => {
    if (!active) return;
    if (state.status === 'loading') AccessibilityInfo.announceForAccessibility('Priprava priporočil poteka.');
    else if (state.status === 'error') AccessibilityInfo.announceForAccessibility(state.message);
    else if (state.status === 'success') AccessibilityInfo.announceForAccessibility('Predlogi priprave so prikazani.');
  }, [state, active]);
  useEffect(() => {
    if (!retryUntil) return;
    const timer = setInterval(() => {
      const time = Date.now(); setNow(time);
      if (time >= retryUntil) clearInterval(timer);
    }, 1000);
    return () => clearInterval(timer);
  }, [retryUntil]);
  function invalidate() {
    version.next(); controller.current?.abort(); pending.current = false; setState({status: 'idle'});setInvalidated(true);
  }
  async function prepare() {
    if (!hike || !preferences.success || pending.current || Date.now() < retryUntil) return;
    const current = version.next();
    const requestId = `preparation_${++requestSequence}`;
    const abort = new AbortController(); controller.current = abort;
    pending.current = true; setState({status: 'loading'});setInvalidated(false);
    try {
      const url = process.env.EXPO_PUBLIC_API_URL;
      if (!url) throw new PreparationClientError('Povezava za pripravo ni nastavljena. Znova zaženite aplikacijo ali se obrnite na skrbnika.');
      const result = await requestPreparation(url, {schemaVersion: 1, requestId, hike, preferences: preferences.data}, abort.signal);
      if (version.isCurrent(current)) {setState({status: 'success', result});setPreferencesExpanded(false);}
    } catch (error) {
      if (!version.isCurrent(current)) return;
      const retry = error instanceof PreparationClientError ? error.retryAfterSeconds : 0;
      setNow(Date.now()); setRetryUntil(retry ? Date.now() + retry * 1000 : 0);
      setState({status: 'error', message: error instanceof PreparationClientError ? error.message : 'Priprava ni uspela. Poskusite znova.'});
    } finally { if (version.isCurrent(current)) pending.current = false; }
  }
  const disabled = !hike || !preferences.success || state.status === 'loading' || remaining > 0;
  const shownRoute = state.status === 'success' ? state.result.context.route : route;
  return <View style={styles.body}>
    {onBack && <Button title="Nazaj na načrt poti" variant="secondary" icon="arrow-left" onPress={onBack} />}
    <View style={styles.header}>
      <Text accessibilityRole="header" style={styles.title}>Priprava na pohod</Text>
      <Text style={styles.headerText}>{state.status === 'success' ? 'Osveženo za pripravo' : 'Načrtovana pot'}</Text>
      <View style={styles.route}><RouteSummary route={shownRoute} compact /></View>
    </View>
    <Disclosure title="Uredi nastavitve" expanded={preferencesExpanded} onToggle={() => setPreferencesExpanded(value => !value)}
      summary={`${experiences.find(option => option.value === experience)!.label} · ${preferences.success && preferences.data.availableMinutes !== null ? `${formatSlovenianNumber(preferences.data.availableMinutes)} min na voljo` : minutes.trim() ? 'Preverite čas' : 'Čas ni določen'}`}>
    <View style={styles.preferences}>
      <Text accessibilityRole="header" style={typography.heading}>Pohodniške izkušnje (izbirno)</Text>
      <View style={styles.choices}>{experiences.map(option => <Pressable key={option.label}
        accessibilityRole="radio" accessibilityLabel={option.label} accessibilityState={{selected: experience === option.value}}
        onPress={() => { invalidate(); setExperience(option.value); }}
        style={[styles.choice, experience === option.value && styles.selected]}>
        <Text style={experience === option.value ? styles.selectedText : typography.body}>{option.label}</Text>
      </Pressable>)}</View>
      <FormField label="Razpoložljivi čas (minute, izbirno)" hint="Čas za celoten pohod, vključno z odmori. Pustite prazno, če še ni določen."
        accessibilityLabel="Razpoložljivi čas v minutah" keyboardType="number-pad" value={minutes} maxLength={5}
        placeholder="Brez omejitve" onChangeText={value => { invalidate(); setMinutes(value); }} />
      {!preferences.success && <InlineStatus kind="error" message="Vnesite celo število od 1 do 1.440 ali pustite prazno." />}
    </View>
    </Disclosure>
    {!hike && <InlineStatus message="Najprej načrtujte pohod." />}
    {hike && invalidated && state.status === 'idle' && <InlineStatus message="Nastavitve so spremenjene. Za aktualne predloge znova zahtevajte pripravo." />}
    <Button title={state.status === 'loading' ? 'Pripravljam predloge…' : state.status === 'error' ? 'Poskusi znova' : state.status === 'success' ? 'Osveži AI priporočila' : 'Pripravi AI priporočila'}
      disabled={disabled} busy={state.status === 'loading'} onPress={() => { void prepare(); }} />
    {state.status === 'loading' && <View style={styles.loading} accessibilityLiveRegion="polite">
      <InlineStatus kind="loading" label="Priprava priporočil poteka" message="Pripravljamo predloge za izbrano pot…" />
    </View>}
    {state.status === 'error' && <InlineStatus kind="error" message={state.message} />}
    {remaining > 0 && <Text accessibilityLiveRegion="polite" style={typography.body}>Ponovni poskus čez {formatSlovenianNumber(remaining)} s.</Text>}
    {state.status === 'success' && <PreparationContent key={state.result.requestId} result={state.result} />}
    <Text style={styles.safety}>AI ni strokovno varnostno navodilo. Označena oprema ne potrjuje varnosti pohoda. Preverite uradno napoved in stanje poti.</Text>
    <PreparationDetails result={state.status === 'success' ? state.result : undefined} />
  </View>;
}
const styles = StyleSheet.create({
  body: {gap:spacing.md}, route:{backgroundColor:colors.surface,borderRadius:radii.control,padding:spacing.md},
  header: {backgroundColor:colors.forest, padding:spacing.lg, borderRadius:radii.control, gap:spacing.sm},
  title: {...typography.section, color:colors.surface}, headerText: {...typography.body, color:colors.soft},
  preferences: {gap:spacing.md}, choices: {flexDirection:'row', flexWrap:'wrap', gap:spacing.sm},
  choice: {minHeight:48, minWidth:48, padding:spacing.md, borderRadius:radii.control,
    borderWidth:1, borderColor:colors.border, justifyContent:'center', flexGrow:1, flexBasis:120},
  selected: {backgroundColor:colors.primary}, selectedText: {...typography.body, color:colors.surface, fontWeight:'700'},
  loading: {minHeight:48, padding:spacing.sm, backgroundColor:colors.soft, borderRadius:radii.control, gap:spacing.sm},
  safety: {...typography.caption, borderTopWidth:1, borderTopColor:colors.divider, paddingTop:spacing.md},
});
