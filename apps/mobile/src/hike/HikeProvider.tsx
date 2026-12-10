import { createContext, useContext, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { AppState, Vibration } from 'react-native';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import type { HikeSource } from '@walkie/shared';
import { HikeController, type ControllerDeps, type HikeSnapshot } from './hike-controller';
import { nativeHikeFiles } from './hike-files';
import { createHikeStore, type HikeStore } from './hike-store';
import { deviceLocationSource } from './location-source';

// One controller per account, mounted above navigation: leaving the hike screen never stops or disposes a hike. Switching account
// remounts it (AuthGate keys everything by uid), which stops tracking; the file stays for the same account only.
type Value = {
  snapshot: HikeSnapshot; controller: HikeController; store: HikeStore; uid: string;
  /** A plan waiting for the start sheet. It is not a hike: nothing tracks until the sheet's explicit start. */
  pending: HikeSource | null; prepare(source: HikeSource): void; clearPending(): void;
};
const Context = createContext<Value | null>(null);
const KEEP_AWAKE_TAG = 'walkie-hike';
// Keeping the screen awake is a convenience: a failure (or a missing native module) must never affect tracking.
const swallow = (job: () => unknown) => { try { void Promise.resolve(job()).catch(() => undefined); } catch { /* ignore */ } };

export const defaultDeps = (uid: string, store: HikeStore): ControllerDeps => ({
  uid, store, location: deviceLocationSource, now: () => Date.now(), newId: () => `hike-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
  keepAwake: {activate: () => swallow(() => activateKeepAwakeAsync(KEEP_AWAKE_TAG)), deactivate: () => swallow(() => deactivateKeepAwake(KEEP_AWAKE_TAG))},
  haptics: {warn: () => Vibration.vibrate(400)},
});

export function HikeProvider({uid, children, deps}: {uid: string; children: ReactNode; deps?: Partial<ControllerDeps>}) {
  const store = useMemo(() => deps?.store ?? createHikeStore(nativeHikeFiles), [deps?.store]);
  const controller = useMemo(() => new HikeController({...defaultDeps(uid, store), ...deps}), [uid, store, deps]);
  const [pending, setPending] = useState<HikeSource | null>(null);
  const snapshot = useSyncExternalStore(controller.subscribe, controller.getSnapshot, controller.getSnapshot);
  useEffect(() => { void controller.init(); return () => controller.dispose(); }, [controller]);
  // The 1 Hz tick only refreshes figures and GPS-silence detection; it never touches the radio.
  const active = snapshot.phase === 'running' || snapshot.phase === 'paused';
  const background = snapshot.trackingMode === 'background';
  const [appActive, setAppActive] = useState(AppState.currentState !== 'background');
  // Battery: a hike tracking in the background does not wake the JS thread every second for a UI nobody sees; GPS-silence detection still runs every 15 s.
  const tickMs = background && !appActive ? 15_000 : 1000;
  useEffect(() => {
    if (!active) return;
    const id = setInterval(() => controller.tick(), tickMs);
    return () => clearInterval(id);
  }, [controller, active, tickMs]);
  useEffect(() => {
    const sub = AppState.addEventListener('change', next => { setAppActive(next !== 'background'); void controller.appStateChanged(next === 'active' || next === 'background' ? next : 'inactive'); });
    return () => sub.remove();
  }, [controller]);
  const latest = useRef(snapshot); latest.current = snapshot;
  const value = useMemo<Value>(() => ({snapshot, controller, store, uid, pending, prepare: setPending, clearPending: () => setPending(null)}), [snapshot, controller, store, uid, pending]);
  return <Context.Provider value={value}>{children}</Context.Provider>;
}

export function useHike(): Value {
  const value = useContext(Context);
  if (!value) throw new Error('useHike needs a HikeProvider.');
  return value;
}
export const useOptionalHike = () => useContext(Context);
