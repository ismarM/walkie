import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, AppState, Linking, Pressable, ScrollView, Share, StyleSheet, Text, TextInput, View } from 'react-native';
import * as Location from 'expo-location';
import * as TaskManager from 'expo-task-manager';
import { SafeAreaView } from 'react-native-safe-area-context';
import { clearLog, appendEvent, readLog } from './log';
import { analyze, parseLog, report } from './analyze';
import { LAUNCH_ID, SPIKE_TASK, fixEvent } from './spike-task';
import { colors, radii, spacing, typography } from '../theme';

// F7-0 GPS feasibility spike. DEVELOPMENT TOOL ONLY: opened with EXPO_PUBLIC_F7_SPIKE=1, bypasses sign-in, makes no network request,
// writes a local log and nothing else. It answers measurable questions about background location on a physical iPhone; it is not F7.
const ACCURACIES = {BestForNavigation: Location.Accuracy.BestForNavigation, High: Location.Accuracy.High, Balanced: Location.Accuracy.Balanced} as const;
type AccuracyName = keyof typeof ACCURACIES;
const mark = (note: string) => appendEvent({t: Date.now(), launch: LAUNCH_ID, appState: (AppState.currentState ?? 'unknown'), kind: 'mark', note});

function Chip({label, on, onPress}: {label: string; on: boolean; onPress: () => void}) {
  return <Pressable accessibilityRole="button" accessibilityState={{selected: on}} onPress={onPress} style={[s.chip, on && s.chipOn]}><Text style={[s.chipText, on && s.chipTextOn]}>{label}</Text></Pressable>;
}
function Btn({title, onPress, tone = 'primary'}: {title: string; onPress: () => void; tone?: 'primary' | 'plain' | 'danger'}) {
  return <Pressable accessibilityRole="button" onPress={onPress} style={[s.btn, tone === 'plain' && s.btnPlain, tone === 'danger' && s.btnDanger]}>
    <Text style={[s.btnText, tone === 'plain' && {color: colors.primary}, tone === 'danger' && {color: colors.error}]}>{title}</Text></Pressable>;
}

export function GpsSpikeScreen() {
  const [status, setStatus] = useState('…');
  const [accuracy, setAccuracy] = useState<AccuracyName>('High');
  const [distance, setDistance] = useState(5);
  const [pauses, setPauses] = useState(false);
  const [note, setNote] = useState('');
  const [summary, setSummary] = useState('');
  const [liveCount, setLiveCount] = useState({watch: 0, task: 0});
  const watch = useRef<Location.LocationSubscription | null>(null);

  const refresh = useCallback(async () => {
    const lines: string[] = [`launch ${LAUNCH_ID} · app ${(AppState.currentState ?? 'unknown')}`];
    try {
      const fg = await Location.getForegroundPermissionsAsync();
      const bg = await Location.getBackgroundPermissionsAsync();
      const task = await Location.hasStartedLocationUpdatesAsync(SPIKE_TASK).catch(() => false);
      lines.push(`services enabled: ${await Location.hasServicesEnabledAsync()}`,
        `foreground: ${fg.status} (granted ${fg.granted}, canAskAgain ${fg.canAskAgain}, scope ${fg.ios?.scope ?? '-'}, accuracy ${fg.ios?.accuracy ?? '-'})`,
        `background: ${bg.status} (granted ${bg.granted}, scope ${bg.ios?.scope ?? '-'})`,
        `background mode available: ${await Location.isBackgroundLocationAvailableAsync().catch(() => 'error')}`,
        `task registered with the OS: ${task} · task defined: ${TaskManager.isTaskDefined(SPIKE_TASK)} · JS watch active: ${watch.current !== null}`);
    } catch (e) { lines.push(`status error: ${String(e)}`); }
    setStatus(lines.join('\n'));
    setLiveCount(c => ({...c}));
  }, []);

  useEffect(() => {
    mark('launch');
    void Location.hasStartedLocationUpdatesAsync(SPIKE_TASK).then(started => { if (started) mark('launch: background task was ALREADY registered (survived a kill or relaunch)'); }).catch(() => {});
    const sub = AppState.addEventListener('change', state => { mark(`appstate -> ${state}`); if (state === 'active') void refresh(); });
    void refresh();
    return () => sub.remove();
  }, [refresh]);

  const options = () => ({accuracy: ACCURACIES[accuracy], distanceInterval: distance, timeInterval: 2000});
  async function ensureForeground(): Promise<boolean> {
    const fg = await Location.requestForegroundPermissionsAsync();
    mark(`requestForeground -> ${fg.status} scope ${fg.ios?.scope ?? '-'}`);
    await refresh();
    return fg.granted;
  }
  async function startWatch() {
    if (!await ensureForeground()) return;
    watch.current?.remove();
    mark(`start watch ${accuracy} d=${distance}`);
    watch.current = await Location.watchPositionAsync(options(), location => { appendEvent(fixEvent('watch', location)); setLiveCount(c => ({...c, watch: c.watch + 1})); });
    await refresh();
  }
  async function startTask() {
    if (!await ensureForeground()) return;
    mark(`start task ${accuracy} d=${distance} pauses=${pauses}`);
    try {
      await Location.startLocationUpdatesAsync(SPIKE_TASK, {...options(), activityType: Location.ActivityType.Fitness, pausesUpdatesAutomatically: pauses,
        showsBackgroundLocationIndicator: true});
    } catch (e) { mark(`start task FAILED: ${String(e)}`); Alert.alert('startLocationUpdatesAsync failed', String(e)); }
    await refresh();
  }
  async function stopAll() {
    watch.current?.remove(); watch.current = null;
    if (await Location.hasStartedLocationUpdatesAsync(SPIKE_TASK).catch(() => false)) await Location.stopLocationUpdatesAsync(SPIKE_TASK);
    mark('stop all');
    await refresh();
  }
  async function askAlways() {
    const bg = await Location.requestBackgroundPermissionsAsync();
    mark(`requestBackground (Always) -> ${bg.status} scope ${bg.ios?.scope ?? '-'}`);
    await refresh();
  }
  const showSummary = () => { const text = readLog(); setSummary(report(parseLog(text))); setLiveCount({watch: analyze(parseLog(text)).sources[0]!.fixes, task: analyze(parseLog(text)).sources[1]!.fixes}); };
  const shareRaw = () => Alert.alert('Share the raw log?', 'It contains your coordinates. It is shared only through the system share sheet you choose.', [
    {text: 'Cancel', style: 'cancel'}, {text: 'Share', onPress: () => void Share.share({message: readLog()})}]);

  return <SafeAreaView style={s.root}><ScrollView contentContainerStyle={s.body}>
    <Text style={typography.title}>F7-0 GPS spike</Text>
    <Text style={typography.caption}>Development tool. No sign-in, no network, local log only. Not part of the app.</Text>

    <Text style={s.h}>1 · State and permissions</Text>
    <Text selectable style={s.mono}>{status}</Text>
    <View style={s.row}><Btn title="Refresh" tone="plain" onPress={() => void refresh()} /><Btn title="Open Settings" tone="plain" onPress={() => void Linking.openSettings()} /></View>
    <View style={s.row}><Btn title="Request While Using" onPress={() => void ensureForeground()} /><Btn title="Request Always (test only)" tone="plain" onPress={() => void askAlways()} /></View>

    <Text style={s.h}>2 · Configuration</Text>
    <View style={s.row}>{(Object.keys(ACCURACIES) as AccuracyName[]).map(name => <Chip key={name} label={name} on={accuracy === name} onPress={() => setAccuracy(name)} />)}</View>
    <View style={s.row}>{[0, 5, 10].map(d => <Chip key={d} label={`distance ${d} m`} on={distance === d} onPress={() => setDistance(d)} />)}
      <Chip label={`auto-pause ${pauses ? 'on' : 'off'}`} on={pauses} onPress={() => setPauses(p => !p)} /></View>

    <Text style={s.h}>3 · Start / stop</Text>
    <View style={s.row}><Btn title="Start JS watch (foreground API)" onPress={() => void startWatch()} /></View>
    <View style={s.row}><Btn title="Start background task" onPress={() => void startTask()} /></View>
    <View style={s.row}><Btn title="Stop everything" tone="danger" onPress={() => void stopAll()} /></View>

    <Text style={s.h}>4 · Marks (what you did, e.g. "screen locked", "battery 82%")</Text>
    <TextInput value={note} onChangeText={setNote} placeholder="note" style={s.input} accessibilityLabel="Mark text" />
    <View style={s.row}><Btn title="Add mark" onPress={() => { if (note.trim()) { mark(note.trim()); setNote(''); } }} tone="plain" /></View>
    <View style={s.row}>{['screen locked', 'screen unlocked', 'other app', 'phone call', 'killed app'].map(n => <Chip key={n} label={n} on={false} onPress={() => mark(n)} />)}</View>

    <Text style={s.h}>5 · Report ({liveCount.watch} watch / {liveCount.task} task fixes read)</Text>
    <View style={s.row}><Btn title="Build summary" onPress={showSummary} /><Btn title="Share summary" tone="plain" onPress={() => void Share.share({message: summary || report(parseLog(readLog()))})} /></View>
    <View style={s.row}><Btn title="Share raw log" tone="plain" onPress={shareRaw} /><Btn title="Delete log" tone="danger" onPress={() => Alert.alert('Delete the log?', undefined, [{text: 'Cancel', style: 'cancel'}, {text: 'Delete', style: 'destructive', onPress: () => { clearLog(); setSummary(''); }}])} /></View>
    {summary !== '' && <Text selectable style={s.mono}>{summary}</Text>}
  </ScrollView></SafeAreaView>;
}

const s = StyleSheet.create({
  root: {flex: 1, backgroundColor: colors.canvas}, body: {padding: spacing.lg, gap: spacing.md, paddingBottom: 60},
  h: {...typography.heading, marginTop: spacing.md}, mono: {fontFamily: 'Menlo', fontSize: 12, lineHeight: 17, color: colors.text, backgroundColor: colors.surface, padding: spacing.md, borderRadius: radii.control},
  row: {flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm},
  btn: {backgroundColor: colors.forest, borderRadius: radii.control, paddingVertical: 12, paddingHorizontal: 14, minHeight: 44, justifyContent: 'center'},
  btnPlain: {backgroundColor: colors.soft}, btnDanger: {backgroundColor: colors.errorSoft}, btnText: {color: colors.onForest, fontWeight: '700'},
  chip: {borderRadius: radii.pill, borderWidth: 1, borderColor: colors.border, paddingVertical: 8, paddingHorizontal: 12, backgroundColor: colors.surface},
  chipOn: {backgroundColor: colors.forest}, chipText: {color: colors.text}, chipTextOn: {color: colors.onForest, fontWeight: '700'},
  input: {borderWidth: 1, borderColor: colors.border, borderRadius: radii.control, padding: 10, backgroundColor: colors.surface},
});
