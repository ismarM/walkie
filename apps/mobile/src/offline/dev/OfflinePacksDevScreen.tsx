import { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { offline, verifiedTrail } from '@walkie/shared';
import { colors, spacing } from '../../theme';
import type { TileFetcher } from '../fetcher';
import { SUPPORTED_ACCESS, routedTileFetcher } from '../pmtiles/fetcher';
import type { OfflineFiles } from '../files';
import { nativeOfflineFiles } from '../native-files';
import { OfflinePackService, type Preparation, type Progress } from '../service';

// F8-2 DEVELOPMENT harness (dev builds only, English, no product UI: the real download UI is F8-5). It exists so the NATIVE parts (expo-file-system adapter,
// real fetch, hashing speed, disk space, kill/relaunch recovery) can be exercised on an iPhone. It uses the F8-0 terrain source in 'development' mode
// (offline status UNVERIFIED, never allowed in a production pack) and a fixed dev account id; it touches no F7 state and no plan.
const DEV_UID = 'dev-device';
const ROUTES = ['lovrenska-jezera', 'storzic'] as const;
// Dev-only source choice. The PMTiles sources are UNVERIFIED for production (docs/product/F8_DATA_SOURCES.md); development mode allows them for measurement.
const SOURCES = {
  aws: {label: 'AWS terrain (xyz)', source: offline.AWS_TERRAIN_TERRARIUM, zooms: [10, 11, 12, 13, 14]},
  mapterhorn: {label: 'Mapterhorn terrain (PMTiles)', source: offline.MAPTERHORN_TERRAIN, zooms: [13, 14]},
  protomaps: {label: 'Protomaps basemap (PMTiles)', source: offline.PROTOMAPS_BASEMAP, zooms: [10, 11, 12, 13, 14]},
} as const;
export function OfflinePacksDevScreen({onClose, files, fetcher}: {onClose: () => void; files?: OfflineFiles; fetcher?: TileFetcher}) {
  const insets = useSafeAreaInsets();
  const [routeId, setRouteId] = useState<(typeof ROUTES)[number]>('lovrenska-jezera');
  const [src, setSrc] = useState<keyof typeof SOURCES>('aws');
  const [log, setLog] = useState<string[]>([]);
  const [progress, setProgress] = useState<Progress | null>(null);
  const [prep, setPrep] = useState<Preparation | null>(null);
  const controller = useRef<AbortController | null>(null);
  const service = useMemo(() => new OfflinePackService({uid: DEV_UID, files: files ?? nativeOfflineFiles(DEV_UID), fetcher: fetcher ?? routedTileFetcher({userAgent: 'Walkie-f8-dev/0'}), supportedAccess: SUPPORTED_ACCESS, mode: 'development'}), [files, fetcher]);
  useEffect(() => () => controller.current?.abort(), []);   // closing the screen stops the download (it keeps its journal)
  const say = (m: string) => setLog(l => [`${new Date().toISOString().slice(11, 19)} ${m}`, ...l].slice(0, 60));
  const trail = verifiedTrail(routeId)!, line = trail.geometry.coordinates.map(c => [c[0]!, c[1]!] as const);
  const plan = () => offline.planPack({planId: `dev-${routeId}-${src}`, uid: DEV_UID, line, layers: [{source: SOURCES[src].source, zooms: [...SOURCES[src].zooms]}], mode: 'development'});
  const guard = (name: string, f: () => Promise<unknown>) => async () => { try { await f(); } catch (e) { say(`${name} FAILED: ${(e as {code?: string}).code ?? ''} ${(e as Error).message}`); } };
  const btn = (label: string, onPress: () => void) => <Pressable key={label} accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={styles.btn}><Text style={styles.btnText}>{label}</Text></Pressable>;
  return <View style={[styles.root, {paddingTop: insets.top}]}>
    <View style={styles.bar}><Text style={styles.title}>F8-2 offline packs (dev)</Text>{btn('Close', onClose)}</View>
    <View style={styles.row}>{(Object.keys(SOURCES) as Array<keyof typeof SOURCES>).map(k => btn(k === src ? `[${SOURCES[k].label}]` : SOURCES[k].label, () => { setSrc(k); setPrep(null); }))}</View>
    <View style={styles.row}>{ROUTES.map(id => btn(id === routeId ? `[${id}]` : id, () => { setRouteId(id); setPrep(null); }))}</View>
    <View style={styles.row}>
      {btn('1 Estimate', guard('estimate', async () => { const p = await service.prepare(plan()); setPrep(p); say(`estimate: ${p.estimate.tiles} tiles, ${p.estimate.newTiles} new, ~${(p.estimate.newBytes / 1e6).toFixed(1)} MB (gate ${(p.estimate.newUpperBytes / 1e6).toFixed(1)} MB); budget ${p.budget.ok ? 'ok' : p.budget.reasons.join(',')}; resumable ${p.resumable}`); }))}
      {prep?.canStart && btn('2 Confirm and download', guard('download', async () => {
        controller.current = new AbortController(); const started = Date.now();
        const m = await service.download({plan: plan(), routeHash: offline.routeHash(line), name: routeId}, prep, {confirmed: true, signal: controller.current.signal, onProgress: setProgress});
        say(`complete: ${m.tileCount} tiles, ${(m.totalBytes / 1e6).toFixed(2)} MB in ${((Date.now() - started) / 1000).toFixed(1)} s`); setPrep(null);
      }))}
      {btn('Cancel', () => { controller.current?.abort(); say('cancel requested'); })}
    </View>
    <View style={styles.row}>
      {btn('Verify (deep)', guard('verify', async () => { for (const p of await service.list()) { const t = Date.now(); const v = await service.verify(p.packId, {deep: true}); say(`${p.packId} ${p.status}: ok=${v.ok} checked=${v.checked} problems=${v.problems.length} in ${Date.now() - t} ms`); } }))}
      {btn('Reconcile', guard('reconcile', async () => say(`reconcile ${JSON.stringify(await service.reconcile())}`)))}
      {btn('Usage', guard('usage', async () => { const u = await service.usage(); say(`usage ${(u.usedBytes / 1e6).toFixed(2)} MB, ${u.packs} packs, ${u.tiles} tiles; free ${(u.availableBytes / 1e9).toFixed(1)} GB of ${(u.totalBytes / 1e9).toFixed(1)} GB`); }))}
      {btn('List', guard('list', async () => { for (const p of await service.list()) say(`${p.packId} ${p.planId} ${p.status} ${p.tileCount} tiles ${p.totalBytes} B`); }))}
      {btn('Delete this route pack', guard('delete', async () => { for (const p of (await service.list()).filter(x => x.planId === `dev-${routeId}-${src}`)) await service.delete(p.packId); say('deleted'); }))}
      {btn('Delete all', guard('deleteAll', async () => { await service.deleteAll(); say('all deleted'); }))}
    </View>
    {progress && <Text style={styles.small} testID="progress">{progress.phase} {progress.doneTiles}/{progress.totalTiles} (reused {progress.reusedTiles}, fetched {progress.fetchedTiles}, {(progress.bytesDownloaded / 1e6).toFixed(2)} MB)</Text>}
    <ScrollView style={styles.log}>{log.map((l, i) => <Text key={i} style={styles.logText}>{l}</Text>)}</ScrollView>
  </View>;
}
const styles = StyleSheet.create({
  root: {flex: 1, backgroundColor: colors.canvas, paddingHorizontal: spacing.md}, bar: {flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: spacing.sm},
  title: {fontWeight: '800', color: colors.forest, fontSize: 16}, row: {flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginVertical: 4},
  btn: {backgroundColor: colors.soft, borderColor: colors.border, borderWidth: 1, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 8, minHeight: 36}, btnText: {fontSize: 12, color: colors.forest, fontWeight: '600'},
  small: {fontSize: 11, color: colors.muted, marginVertical: 2}, log: {flex: 1, marginTop: 4}, logText: {fontSize: 10, color: colors.text},
});
