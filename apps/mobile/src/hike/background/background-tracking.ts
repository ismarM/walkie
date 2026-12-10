import type { BackgroundTracking } from '../location-source';
import type { BackgroundHub } from './background-hub';

/** The OS side (expo-location + expo-task-manager) behind a small port, so the lifecycle below is tested with the real hub and a fake OS. */
export interface OsLocationTask {
  /** Gate open AND the native build contains the background location mode. */
  available(): Promise<boolean>;
  running(): Promise<boolean>;
  start(): Promise<void>;
  stop(): Promise<void>;
}

export function createBackgroundTracking(hub: BackgroundHub, os: OsLocationTask): BackgroundTracking {
  return {
    isAvailable: async () => { try { return await os.available(); } catch { return false; } },
    isRunning: async () => { try { return await os.running(); } catch { return false; } },
    async start(session, onFixes, onError) {
      if (!await os.available()) throw new Error('Background tracking is not available in this build.');
      await hub.open(session);                                   // the marker is durable before the OS may deliver anything
      hub.setListener({onFixes, onError});
      try { await os.start(); }
      catch (error) { await hub.close().catch(() => undefined); throw error; }
      let removed: Promise<void> | null = null;
      return {remove: () => {
        removed ??= (async () => {
          await hub.close();                                     // the marker goes first: a late OS delivery becomes a no-op
          try { if (await os.running()) await os.stop(); } catch { /* the orphan rule in the hub stops it on its next delivery */ }
        })();
        return removed;
      }};
    },
    recovered: (hikeId, afterT) => hub.recovered(hikeId, afterT),
    clear: hikeId => hub.clear(hikeId),
    /** Stops an OS task that no active hike owns (a discard that could not reach it, an app update, a leftover marker). */
    async reconcile(activeHikeId) {
      const session = await hub.session();
      if (session && session.hikeId === activeHikeId) return;
      if (session) { await hub.close().catch(() => undefined); await hub.clear(session.hikeId).catch(() => undefined); }
      try { if (await os.running()) await os.stop(); } catch { /* retried at the next start */ }
    },
  };
}
