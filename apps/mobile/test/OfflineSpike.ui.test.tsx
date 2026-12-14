import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { act, render, screen, fireEvent, waitFor } from '@testing-library/react-native';
import { fixtureLine } from '../src/offline-spike/fixture-route';
import { planPack, terrainPath } from '../src/offline-spike/pack';
import { OfflineSpikeScreen } from '../src/offline-spike/OfflineSpikeScreen';

// Native boundaries only: the WebView (no native module in Jest) and the pack files (device storage). The screen, policy, replay and engine are real.
let mockWebProps: {onMessage(e: {nativeEvent: {data: string}}): void; onContentProcessDidTerminate(): void} | null = null;
const mockInjected: string[] = [];
jest.mock('react-native-webview', () => {
  const React = require('react'); const {View} = require('react-native');
  return {__esModule: true, default: React.forwardRef((p: any, ref: any) => {
    mockWebProps = p; React.useImperativeHandle(ref, () => ({injectJavaScript: (s: string) => { mockInjected.push(s); }}));
    return <View testID={p.testID} />;
  })};
});
jest.mock('react-native-safe-area-context', () => ({useSafeAreaInsets: () => ({top: 0, bottom: 0, left: 0, right: 0})}));
const mockStore = new Map<string, string>();
jest.mock('../src/offline-spike/native-pack-files', () => ({
  freeDiskBytes: () => 1e12,
  nativePackFiles: (id: string) => ({
    exists: async (p: string) => mockStore.has(`${id}/${p}`), size: async (p: string) => (mockStore.get(`${id}/${p}`) ?? '').length,
    write: async (p: string, b: Uint8Array) => { mockStore.set(`${id}/${p}`, 'x'.repeat(b.length)); }, writeTextAtomic: async (p: string, t: string) => { mockStore.set(`${id}/${p}`, t); },
    readBase64: async (p: string) => (mockStore.has(`${id}/${p}`) ? 'AAAA' : null), readText: async (p: string) => mockStore.get(`${id}/${p}`) ?? null, remove: () => { for (const k of [...mockStore.keys()]) if (k.startsWith(`${id}/`)) mockStore.delete(k); },
  }),
}));
jest.mock('../src/offline-spike/generated/maplibre-assets', () => ({maplibreJs: '/*js*/', maplibreCss: '/*css*/', maplibreVersion: 'test'}), {virtual: true});

describe('F8-0 spike screen', () => {
  beforeEach(() => mockStore.clear());
  it('without a pack it shows the line-only fallback and the download button (never a map)', async () => {
    await render(<OfflineSpikeScreen onClose={() => {}} />);
    await waitFor(() => expect(screen.getByText(/pack: missing/)).toBeTruthy());
    expect(screen.getByTestId('line-only-canvas')).toBeTruthy();
    expect(screen.queryByTestId('spike-webview')).toBeNull();
    expect(screen.getByLabelText('Download test pack (needs network)')).toBeTruthy();
    expect(screen.getByTestId('spike-mode').props.children.join('')).toContain('line-only');
  });
  it('close calls back and the replay shows F7-engine figures', async () => {
    const onClose = jest.fn();
    await render(<OfflineSpikeScreen onClose={onClose} />);
    await fireEvent.press(screen.getByLabelText("Close")); expect(onClose).toHaveBeenCalled();
    await waitFor(() => expect(screen.getByText(/replay 1\//)).toBeTruthy());
  });
  // A complete pack for the default route in the fake storage.
  const seedPack = () => {
    const plan = planPack('lovrenska-jezera', fixtureLine('lovrenska-jezera').coordinates, {zooms: [10, 11, 12]});
    const manifest = {schemaVersion: 1, packId: plan.packId, routeId: plan.routeId, createdAt: 'x', bufferM: 1500, zooms: plan.zooms, bounds: plan.bounds, totalBytes: 10 * plan.tiles.length,
      source: {id: 's', name: 'n', urlTemplate: 'u', resolutionNote: 'r', licenceUrl: 'l', attribution: 'attr'}, tiles: plan.tiles.map(t => ({...t, bytes: 10}))};
    mockStore.set('spike-lovrenska-jezera/manifest.json', JSON.stringify(manifest));
    plan.tiles.forEach(t => mockStore.set(`spike-lovrenska-jezera/${terrainPath(t)}`, 'x'.repeat(10)));
    return plan;
  };
  const modeText = () => String(screen.getByTestId('spike-mode').props.children.join(''));
  const send = async (m: object) => { await act(async () => { mockWebProps!.onMessage({nativeEvent: {data: JSON.stringify(m)}}); }); };

  it('with a complete pack it starts in 3D and serves tiles from storage through the bridge', async () => {
    const plan = seedPack(); mockInjected.length = 0;
    await render(<OfflineSpikeScreen onClose={() => {}} />);
    await waitFor(() => expect(screen.getByTestId('spike-webview')).toBeTruthy());
    expect(modeText()).toContain('mode 3d (ok)');
    const t = plan.tiles[0]!;
    await send({type: 'tile-request', id: 5, z: t.z, x: t.x, y: t.y});
    expect(mockInjected.some(s => s.includes('"id":5') && s.includes('"ok":true'))).toBe(true);
    await send({type: 'tile-request', id: 6, z: 12, x: 1, y: 1});
    expect(mockInjected.some(s => s.includes('"id":6') && s.includes('"ok":false'))).toBe(true);
  });
  it('forced failures land in 2D or line-only with a reason, and 3D returns only manually', async () => {
    const plan = seedPack();
    await render(<OfflineSpikeScreen onClose={() => {}} />);
    await waitFor(() => expect(screen.getByTestId('spike-webview')).toBeTruthy());
    const outside = {type: 'tile-miss', z: 12, x: 1, y: 1};            // not listed in the manifest: expected near the corridor edge, no fallback
    await send(outside); expect(modeText()).toContain('mode 3d (ok)');
    const listed = plan.tiles.find(t => t.z === 12)!;                     // listed but unreadable: that IS a failure
    await send({type: 'tile-miss', z: 12, x: listed.x, y: listed.y}); expect(modeText()).toContain('mode 2d (missing-tiles)');
    await fireEvent.press(screen.getByLabelText('Re-enable 3D (manual)')); expect(modeText()).toContain('mode 3d (ok)');
    for (let i = 0; i < 3; i++) await send({type: 'fps', fps: 5, worstFrameMs: 400, frames: 10, mode: '3d', pitch: 50});
    expect(modeText()).toContain('mode 2d (fps-collapse)');
    await fireEvent.press(screen.getByLabelText('Re-enable 3D (manual)'));
    await send({type: 'context-lost'}); expect(modeText()).toContain('mode line-only (engine-failure)');
    expect(screen.getByTestId('line-only-canvas')).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('Re-enable 3D (manual)'));
    await act(async () => { mockWebProps!.onContentProcessDidTerminate(); }); expect(modeText()).toContain('line-only');
    await fireEvent.press(screen.getByLabelText('Re-enable 3D (manual)')); expect(modeText()).toContain('mode 3d (ok)');
  });
  it('ignores malformed WebView messages', async () => {
    seedPack();
    await render(<OfflineSpikeScreen onClose={() => {}} />);
    await waitFor(() => expect(screen.getByTestId('spike-webview')).toBeTruthy());
    await act(async () => { mockWebProps!.onMessage({nativeEvent: {data: '{"type":"tile-request","id":1,"z":99,"x":0,"y":0}'}}); });
    expect(modeText()).toContain('mode 3d (ok)');
  });
  it('after ready the page receives the CURRENT mode and position (also when starting in 2D)', async () => {
    seedPack(); mockInjected.length = 0;
    await render(<OfflineSpikeScreen onClose={() => {}} />);
    await waitFor(() => expect(screen.getByTestId('spike-webview')).toBeTruthy());
    await fireEvent.press(screen.getByLabelText('Switch to 2D'));
    mockInjected.length = 0;
    await send({type: 'ready'});
    expect(mockInjected.some(s => s.includes('"type":"mode"') && s.includes('"mode":"2d"'))).toBe(true);
    expect(mockInjected.some(s => s.includes('"type":"position"'))).toBe(true);
  });
  it('a clean close does not leave the crash flag; a leftover flag starts in 2D until re-enabled', async () => {
    seedPack();
    const first = await render(<OfflineSpikeScreen onClose={() => {}} />);
    await waitFor(() => expect(screen.getByTestId('spike-webview')).toBeTruthy());
    await waitFor(() => expect(mockStore.has('_flags/3d-active')).toBe(true));
    await first.unmount();
    expect(mockStore.has('_flags/3d-active')).toBe(false);                 // clean exit
    mockStore.set('_flags/3d-active', '1');                               // simulates a kill during 3D
    await render(<OfflineSpikeScreen onClose={() => {}} />);
    await waitFor(() => expect(modeText()).toContain('mode 2d (unclean-exit)'));
    await fireEvent.press(screen.getByLabelText('Re-enable 3D (manual)')); expect(modeText()).toContain('mode 3d (ok)');
  });
});
