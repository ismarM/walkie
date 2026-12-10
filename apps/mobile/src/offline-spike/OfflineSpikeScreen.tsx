import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, spacing } from '../theme';
import { fixtureLine, SPIKE_ROUTE_IDS, walkFixture, type SpikeRouteId } from './fixture-route';
import { LineOnlyCanvas } from './LineOnlyCanvas';
import { nativePackFiles, freeDiskBytes } from './native-pack-files';
import { estimateTerrain, parseManifest, planPack, type PackManifest } from './pack';
import { downloadPack, verifyPack } from './pack-downloader';
import { parseViewerEvent, type ViewerCommand, type ViewerEvent } from './protocol';
import { replayFrames, type Frame } from './replay';
import { lineBounds } from './tiles';
import { chooseViewMode, type ModeInput, type ViewMode } from './view-mode';
import { viewerHtml } from './viewer-page';

// F8-0 SPIKE screen (development only, English on purpose). It DISPLAYS a replay of recorded/fixture fixes run through a private copy of the pure F7
// engine; it imports nothing that can start, stop, write or alter a real hike (tested in offline-spike-isolation.test.ts).
type WebViewType = typeof import('react-native-webview').default;
function loadWebView(): WebViewType | null {
  try { return (require('react-native-webview') as {default: WebViewType}).default ?? null; } catch { return null; }
}
function loadAssets(): {maplibreJs: string; maplibreCss: string; maplibreVersion: string} | null {
  try { return require('./generated/maplibre-assets'); } catch { return null; }
}
const FLAG_PACK = '_flags';
type PackState = {kind: 'checking'} | {kind: 'missing'} | {kind: 'incomplete'; missing: number} | {kind: 'ready'; manifest: PackManifest};

export function OfflineSpikeScreen({onClose}: {onClose: () => void}) {
  const insets = useSafeAreaInsets();
  const WebView = useMemo(loadWebView, []);
  const assets = useMemo(loadAssets, []);
  const [routeId, setRouteId] = useState<SpikeRouteId>('lovrenska-jezera');
  const line = useMemo(() => fixtureLine(routeId), [routeId]);
  const frames = useMemo(() => replayFrames(line, walkFixture(line)), [line]);
  const files = useMemo(() => nativePackFiles(`spike-${routeId}`), [routeId]);
  const [pack, setPack] = useState<PackState>({kind: 'checking'});
  const [progress, setProgress] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(10);
  const [index, setIndex] = useState(0);
  const [userPref, setUserPref] = useState<'3d' | '2d'>('3d');
  const [manual3d, setManual3d] = useState(false);
  const [health, setHealth] = useState<ModeInput['health']>({engineFailed: false, fpsCollapsed: false, memoryWarning: false, thermal: 'nominal', missingTilesInView: false, uncleanExitWhile3d: false});
  const [flagsReady, setFlagsReady] = useState(false);
  const [log, setLog] = useState<string[]>([]);
  const [stats, setStats] = useState({fps: 0, worst: 0, requested: 0, served: 0, missed: 0, bridgeMsAvg: 0});
  const abort = useRef(new AbortController());
  useEffect(() => () => abort.current.abort(), []);
  const web = useRef<{injectJavaScript(s: string): void} | null>(null);
  const lowFps = useRef(0);
  const latest = useRef<{mode: ViewMode; frame: Frame | null}>({mode: 'line-only', frame: null});
  const corridor = useRef<Set<string>>(new Set());
  const started = useRef(new Map<number, number>());
  const addLog = useCallback((m: string) => setLog(l => [`${new Date().toISOString().slice(11, 19)} ${m}`, ...l].slice(0, 40)), []);

  const decision = chooseViewMode({engineAvailable: !!WebView && !!assets && Platform.OS === 'ios' && true, pack: {terrainComplete: pack.kind === 'ready' && flagsReady, flatLayerComplete: pack.kind === 'ready'},
    userPreference: userPref, health, manualReenable3d: manual3d});

  const refresh = useCallback(async () => {
    setPack({kind: 'checking'});
    try {
      const text = await files.readText('manifest.json');
      if (!text) { setPack({kind: 'missing'}); return; }
      const manifest = parseManifest(JSON.parse(text));
      corridor.current = new Set(manifest.tiles.map(t => `${t.z}/${t.x}/${t.y}`));
      const v = await verifyPack(manifest, files);
      setPack(v.complete ? {kind: 'ready', manifest} : {kind: 'incomplete', missing: v.missing});
    } catch (e) { setPack({kind: 'missing'}); addLog(`pack check failed: ${(e as Error).message}`); }
  }, [files, addLog]);
  useEffect(() => { void refresh(); }, [refresh]);

  // Crash-loop guard: a flag file exists while 3D is on screen; a flag found at start means the last session died in 3D. A clean unmount removes it.
  useEffect(() => {
    const flags = nativePackFiles(FLAG_PACK);
    void flags.exists('3d-active').then(was => {
      if (was) { setHealth(h => ({...h, uncleanExitWhile3d: true})); addLog('previous session ended while 3D was active -> starting in 2D'); flags.remove(); }
      setFlagsReady(true);
    }).catch(() => setFlagsReady(true));
    return () => { flags.remove(); };
  }, [addLog]);
  useEffect(() => {
    if (!flagsReady) return;
    const flags = nativePackFiles(FLAG_PACK);
    if (decision.mode === '3d') void flags.writeTextAtomic('3d-active', String(Date.now()));
    else flags.remove();
  }, [decision.mode, flagsReady]);
  useEffect(() => {
    const sub = AppState.addEventListener('memoryWarning', () => { setHealth(h => ({...h, memoryWarning: true})); addLog('OS memory warning'); });
    return () => sub.remove();
  }, [addLog]);

  const send = useCallback((c: ViewerCommand) => { web.current?.injectJavaScript(`window.__walkie&&window.__walkie.receive(${JSON.stringify(c).replace(/</g, '\\u003c')});true;`); }, []);
  useEffect(() => { if (decision.mode === '3d' || decision.mode === '2d') send({type: 'mode', mode: decision.mode}); }, [decision.mode, send]);

  // Replay: a timer advances through the recorded fixes; every frame is only DISPLAYED.
  useEffect(() => {
    if (!playing) return;
    const id = setInterval(() => setIndex(i => Math.min(frames.length - 1, i + Math.max(1, Math.round(speed / 5)))), 1000);
    return () => clearInterval(id);
  }, [playing, speed, frames.length]);
  const frame: Frame | null = frames[Math.min(index, frames.length - 1)] ?? null;
  latest.current = {mode: decision.mode, frame};
  useEffect(() => { if (frame) send({type: 'position', lng: frame.longitude, lat: frame.latitude, accuracyM: frame.accuracyM, headingDeg: frame.headingDeg, alongMeters: frame.alongMeters}); }, [frame, send]);

  const onMessage = useCallback(async (raw: string) => {
    const ev: ViewerEvent | null = parseViewerEvent(raw);
    if (!ev) { addLog('rejected malformed WebView message'); return; }
    if (ev.type === 'tile-request') {
      started.current.set(ev.id, Date.now());
      const b64 = await files.readBase64(`terrain/${ev.z}/${ev.x}/${ev.y}.png`).catch(() => null);
      const ms = Date.now() - (started.current.get(ev.id) ?? Date.now()); started.current.delete(ev.id);
      setStats(s => ({...s, requested: s.requested + 1, served: s.served + (b64 ? 1 : 0), bridgeMsAvg: Math.round((s.bridgeMsAvg * s.requested + ms) / (s.requested + 1))}));
      send(b64 ? {type: 'tile', id: ev.id, ok: true, base64: b64} : {type: 'tile', id: ev.id, ok: false});
    } else if (ev.type === 'fps') {
      setStats(s => ({...s, fps: ev.fps, worst: ev.worstFrameMs}));
      // Provisional floor for the spike: below 15 fps for 3 consecutive samples (6 s) latches the fallback. F8-0 measurements set the real value.
      lowFps.current = ev.mode === '3d' && ev.fps < 15 ? lowFps.current + 1 : 0;
      if (lowFps.current >= 3) { setHealth(h => ({...h, fpsCollapsed: true})); addLog('fps collapse -> 2D'); }
    } else if (ev.type === 'tile-miss') {
      // Tiles outside the corridor are expected (the terrain mesh asks beyond the buffer): only a tile the manifest LISTS but cannot be read is a failure.
      const listed = corridor.current.has(`${ev.z}/${ev.x}/${ev.y}`);
      setStats(s => ({...s, missed: s.missed + 1})); addLog(`tile missing ${ev.z}/${ev.x}/${ev.y}${listed ? ' (IN PACK -> fallback)' : ' (outside corridor, ignored)'}`);
      if (listed) setHealth(h => ({...h, missingTilesInView: true}));
    }
    else if (ev.type === 'engine-error') { setHealth(h => ({...h, engineFailed: true})); addLog(`engine error: ${ev.message}`); }
    else if (ev.type === 'context-lost') { setHealth(h => ({...h, engineFailed: true})); addLog('WebGL context lost'); }
    else if (ev.type === 'ready') {
      // The page starts in 3D with no marker: push the CURRENT mode and position (also after a remount or while paused).
      addLog('viewer ready');
      const {mode, frame: f} = latest.current;
      if (mode === '3d' || mode === '2d') send({type: 'mode', mode});
      if (f) send({type: 'position', lng: f.longitude, lat: f.latitude, accuracyM: f.accuracyM, headingDeg: f.headingDeg, alongMeters: f.alongMeters});
    }
    else if (ev.type === 'log') addLog(ev.message);
  }, [files, send, addLog]);

  const download = async () => {
    setError(null);
    const plan = planPack(routeId, line.coordinates, {zooms: [8, 9, 10, 11, 12, 13, 14]});
    const est = estimateTerrain(plan);
    try {
      if (freeDiskBytes() < est.bytes * 3) throw new Error('Not enough free space');
      setProgress(`0/${plan.tiles.length} (~${(est.bytes / 1e6).toFixed(1)} MB estimated)`);
      await downloadPack(plan, {files, now: () => new Date(), sleep: ms => new Promise(r => setTimeout(r, ms)), concurrency: 4, signal: abort.current.signal,
        onProgress: (d, t) => setProgress(`${d}/${t}`),
        async fetchTile(url, signal) {
          const res = await fetch(url, {signal, headers: {'User-Agent': 'walkie-f8-0-spike/0'}});
          return {status: res.status, bytes: new Uint8Array(await res.arrayBuffer()), retryAfterS: Number(res.headers.get('retry-after')) || undefined};
        }});
      addLog('pack downloaded');
    } catch (e) { if (!abort.current.signal.aborted) setError((e as Error).message); }
    if (abort.current.signal.aborted) return;
    setProgress(null); await refresh();
  };
  const html = useMemo(() => pack.kind === 'ready' && assets ? viewerHtml(assets, {route: line.coordinates.map(c => [c[0], c[1]]), cumulative: line.cumulative, bounds: lineBounds(line.coordinates),
    manifest: pack.manifest, exaggeration: 1.3, maxZoom: Math.max(...pack.manifest.zooms),
    labels: {attribution: pack.manifest.source.attribution, limits: 'Terrain ~30 m. 3D is an aid, not a navigation authority.'}}) : null, [pack, assets, line]);

  const btn = (label: string, onPress: () => void, extra?: object | false) => <Pressable key={label} accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={[styles.btn, extra || undefined]}><Text style={styles.btnText}>{label}</Text></Pressable>;
  const showWeb = !!WebView && !!html && decision.mode !== 'line-only';
  return <View style={[styles.root, {paddingTop: insets.top}]}>
    <View style={styles.bar}><Text style={styles.title}>F8-0 offline 3D spike (dev)</Text>{btn('Close', onClose)}</View>
    <View style={styles.row}>{SPIKE_ROUTE_IDS.map(id => btn(id, () => { setRouteId(id); setIndex(0); setPlaying(false); }, id === routeId && styles.btnOn))}</View>
    <Text style={styles.small}>pack: {pack.kind}{pack.kind === 'incomplete' ? ` (${pack.missing} missing)` : ''}{progress ? ` · downloading ${progress}` : ''}{error ? ` · ERROR ${error}` : ''}</Text>
    {pack.kind !== 'ready' && <View style={styles.row}>{btn('Download test pack (needs network)', () => { void download(); })}</View>}
    <View style={styles.mapBox}>
      {showWeb ? <WebView ref={web as never} source={{html: html!}} originWhitelist={['about:*']} javaScriptEnabled domStorageEnabled={false} allowFileAccess={false} setSupportMultipleWindows={false}
        onShouldStartLoadWithRequest={r => r.url === 'about:blank' || r.url.startsWith('about:')} onMessage={e => { void onMessage(e.nativeEvent.data); }}
        onContentProcessDidTerminate={() => { setHealth(h => ({...h, engineFailed: true})); addLog('WebView content process terminated'); }}
        onError={e => { setHealth(h => ({...h, engineFailed: true})); addLog(`WebView error ${e.nativeEvent.description}`); }} testID="spike-webview" style={styles.web} />
        : <LineOnlyCanvas line={line.coordinates} frame={frame} note="Line only: no map layer (engine or pack unavailable, or fallback active)" />}
    </View>
    <Text style={styles.small} testID="spike-mode">mode {decision.mode} ({decision.reason}) · fps {stats.fps} (worst frame {stats.worst} ms) · tiles req {stats.requested}/ok {stats.served}/miss {stats.missed} · bridge {stats.bridgeMsAvg} ms avg</Text>
    <Text style={styles.small}>replay {index + 1}/{frames.length}{frame?.remainingMeters != null ? ` · remaining ${Math.round(frame.remainingMeters)} m` : ''}{frame ? ` · ${frame.offRoute}` : ''}</Text>
    <View style={styles.row}>
      {btn(playing ? 'Pause' : 'Play', () => setPlaying(p => !p))}{btn(`x${speed}`, () => setSpeed(s => (s === 5 ? 10 : s === 10 ? 60 : 5)))}{btn('Restart', () => setIndex(0))}
      {btn(userPref === '3d' ? 'Switch to 2D' : 'Switch to 3D', () => setUserPref(p => (p === '3d' ? '2d' : '3d')))}
    </View>
    <View style={styles.row}>
      {(['rotate-left', 'rotate-right', 'zoom-in', 'zoom-out', 'pitch-up', 'pitch-down'] as const).map(a => btn(a, () => send({type: 'camera', action: a})))}{btn('recenter', () => send({type: 'recenter'}))}
    </View>
    <View style={styles.row}>
      {btn('Re-enable 3D (manual)', () => { setHealth(h => ({...h, engineFailed: false, fpsCollapsed: false, memoryWarning: false, missingTilesInView: false, uncleanExitWhile3d: false})); setManual3d(true); setUserPref('3d'); lowFps.current = 0; })}
      {btn('Force engine failure', () => setHealth(h => ({...h, engineFailed: true})))}{btn('Force thermal serious', () => setHealth(h => ({...h, thermal: 'serious'})))}
    </View>
    <ScrollView style={styles.log}>{log.map((l, i) => <Text key={i} style={styles.logText}>{l}</Text>)}</ScrollView>
  </View>;
}
const styles = StyleSheet.create({
  root: {flex: 1, backgroundColor: colors.canvas, paddingHorizontal: spacing.md},
  bar: {flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: spacing.sm}, title: {fontWeight: '800', color: colors.forest, fontSize: 16},
  row: {flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginVertical: 4},
  btn: {backgroundColor: colors.soft, borderColor: colors.border, borderWidth: 1, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 8, minHeight: 36}, btnOn: {backgroundColor: colors.mint}, btnText: {fontSize: 12, color: colors.forest, fontWeight: '600'},
  small: {fontSize: 11, color: colors.muted, marginVertical: 2},
  mapBox: {height: 360, borderRadius: 12, overflow: 'hidden', backgroundColor: '#0f2a1c'}, web: {flex: 1, backgroundColor: 'transparent'},
  log: {flex: 1, marginTop: 4}, logText: {fontSize: 10, color: colors.text, fontFamily: Platform.select({ios: 'Menlo', default: 'monospace'})},
});
