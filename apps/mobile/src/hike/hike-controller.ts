import { HIKE, initialHike, stepHike, summarize, timelineOfSource, viewOf, type ActiveHike, type Fix, type FinishedHike, type HikeEvent, type HikeNotice, type HikeSource, type HikeState,
  type HikeView, type PlanTimeline } from '@walkie/shared';
import type { HikeStore } from './hike-store';
import type { AccessResult, FixSubscription, LocationSource } from './location-source';

/**
 * F7-3 foreground hike controller: the one owner of an active hike. It lives above navigation (like the planning sessions), so leaving
 * the hike screen never stops, pauses or disposes a hike. It never starts tracking without an explicit call (`begin`, `resume`,
 * `continueRestored`); a restored record is only *offered*. Foreground only: when iOS suspends the app, tracking stops and a gap is recorded.
 */
export type Interruption = 'permission' | 'services_off' | 'location_error' | null;
export type RecoveryProblem = 'corrupt' | 'version' | 'too_large' | null;
export type TrackingMode = 'foreground' | 'background';
export type HikePhase = 'none' | 'restorable' | 'running' | 'paused' | 'finished';
export type HikeSnapshot = {
  phase: HikePhase;
  ready: boolean;
  source: HikeSource | null;
  state: HikeState | null;
  view: HikeView | null;
  /** True while a location subscription exists. Never true in `paused`, `finished` or `restorable`. */
  tracking: boolean;
  interruption: Interruption;
  /** Fix accuracy is consistently > 500 m: iOS "Precise Location" is probably off. */
  reducedAccuracy: boolean;
  /** The latest saved record could not be written (tracking continues in memory). */
  saveError: boolean;
  recoveryProblem: RecoveryProblem;
  /** Restore offers "finish" instead of "continue" when the last fix is older than STALE_RESTORE_HOURS. */
  restoreStale: boolean;
  keepAwake: boolean;
  /** F7-4 (development gate): background tracking can be offered in this build. Always false in a normal build. */
  backgroundOffered: boolean;
  /** How the live subscription tracks. `null` when nothing tracks. */
  trackingMode: TrackingMode | null;
  /** The hike was started with background tracking (the user's explicit choice, shown in the UI). */
  backgroundWanted: boolean;
  /** Background was wanted but could not be started: the hike tracks in the foreground only, and says so. */
  backgroundFallback: boolean;
  /** One transient notice for the UI (an off-route haptic was due, tracking was interrupted while in the background, ...). */
  lastNotice: HikeNotice | null;
  backgroundGap: {fromT: number; toT: number} | null;
  finished: FinishedHike | null;
  now: number;
};
export type Haptics = {warn(): void};
export type KeepAwake = {activate(): void; deactivate(): void};
export type ControllerDeps = {
  uid: string; store: HikeStore; location: LocationSource; now: () => number; keepAwake: KeepAwake; haptics: Haptics; newId: () => string;
};
/** A fix stamped further ahead of the phone's clock than this is a clock glitch; one stamped before the tracking session began is a cached position. Neither may enter the engine. */
const FUTURE_FIX_MS = 120_000, CACHED_FIX_MS = 5_000;
const SAVE_EVERY_MS = 15_000, SAVE_EVERY_CRUMBS = 10, BACKGROUND_GAP_MS = 20_000;

export class HikeController {
  private snap: HikeSnapshot;
  private listeners = new Set<() => void>();
  private source: HikeSource | null = null;
  private timeline: PlanTimeline | null = null;
  private state: HikeState = initialHike();
  private id: string | null = null;
  private acknowledgedSafetyAt: number | null = null;
  private subscription: FixSubscription | null = null;
  private watching = false;
  private lastSavedAt = 0; private lastSavedCrumbs = 0;
  private offRouteWarnings = 0;
  private reducedFixes = 0;
  private backgroundedAt: number | null = null;
  private disposed = false;
  /** Bumped by every user action that changes the hike; an await that resumes after a newer action must not apply its result. */
  private epoch = 0;
  /** Set while finish/discard is writing: nothing may save the active record or track any more. */
  private closing = false;
  private isReady = false;
  // --- F7-4 (development gate) ---
  private wantBackground = false;
  private mode: TrackingMode | null = null;
  /** Timestamp of the last background fix applied to the engine (restore replays the journal beyond it). */
  private bgCursorT: number | null = null;
  /** Wall clock of the latest fix of any kind: tells a really silent background from a working one. */
  private lastFixAt: number | null = null;
  private pendingStops = new Set<Promise<void>>();

  constructor(private deps: ControllerDeps) {
    this.snap = this.makeSnapshot({phase: 'none', ready: false});
  }

  // --- external store (useSyncExternalStore) ----------------------------------------------------------------------------
  subscribe = (listener: () => void) => { this.listeners.add(listener); return () => { this.listeners.delete(listener); }; };
  getSnapshot = () => this.snap;
  private extra: Partial<HikeSnapshot> = {};
  private publish(patch: Partial<HikeSnapshot> = {}) {
    this.extra = {...this.extra, ...patch};
    this.snap = this.makeSnapshot(this.extra);
    for (const listener of [...this.listeners]) listener();
  }
  private makeSnapshot(extra: Partial<HikeSnapshot>): HikeSnapshot {
    const now = this.deps.now();
    const phase: HikePhase = extra.phase ?? 'none';
    const live = this.source !== null && phase !== 'none';
    const state = live ? this.state : null;
    const view = live && this.source && state && phase !== 'restorable' ? viewOf(this.source.line, state, this.timeline, now) : null;
    return {phase, ready: extra.ready ?? false, source: live ? this.source : null, state, view, tracking: this.subscription !== null,
      interruption: extra.interruption ?? null, reducedAccuracy: extra.reducedAccuracy ?? false, saveError: extra.saveError ?? false,
      recoveryProblem: extra.recoveryProblem ?? null, restoreStale: extra.restoreStale ?? false, keepAwake: extra.keepAwake ?? true,
      backgroundOffered: extra.backgroundOffered ?? false, trackingMode: this.mode, backgroundWanted: this.wantBackground, backgroundFallback: extra.backgroundFallback ?? false,
      lastNotice: extra.lastNotice ?? null, backgroundGap: extra.backgroundGap ?? null, finished: extra.finished ?? null, now};
  }

  // --- startup ----------------------------------------------------------------------------------------------------------
  /** Loads the saved record (if any) and offers it. It never starts tracking. */
  async init(): Promise<void> {
    try {
      const loaded = await this.deps.store.loadActive(this.deps.uid);
      const bg = this.deps.location.background;
      const offered = bg ? await bg.isAvailable().catch(() => false) : false;
      // Nothing may keep tracking in the background without an active hike: stop any OS task the record does not own.
      if (bg) await bg.reconcile(loaded.kind === 'found' ? loaded.record.id : null).catch(() => undefined);
      this.isReady = true;
      if (this.snap.phase !== 'none') { this.publish({ready: true, backgroundOffered: offered}); return; }   // a hike was begun before the record was read
      if (loaded.kind === 'found') {
        const r = loaded.record;
        this.adopt(r);
        await this.replayJournal();
        const last = r.engine.lastUsableT ?? r.engine.lastShown?.t ?? r.savedAt;
        const stale = this.deps.now() - last > HIKE.STALE_RESTORE_HOURS * 3600_000;
        this.publish({ready: true, backgroundOffered: offered, phase: 'restorable', restoreStale: stale, recoveryProblem: null});
        if (stale && bg && this.wantBackground) { await this.save(true); await bg.reconcile(null).catch(() => undefined); }   // a stale hike can only be finished: its OS task must not keep recording
      } else this.publish({ready: true, backgroundOffered: offered, phase: 'none', recoveryProblem: loaded.kind === 'unreadable' ? loaded.reason : null});
    } catch { this.isReady = true; this.publish({ready: true, phase: 'none', recoveryProblem: 'corrupt'}); }
  }
  private adopt(r: ActiveHike) {
    this.id = r.id; this.state = r.engine; this.acknowledgedSafetyAt = r.acknowledgedSafetyAt;
    this.source = {plan: r.plan, line: r.line, alongs: r.alongs, points: r.points, plannedElapsedSeconds: r.plannedElapsedSeconds, plannedWalkingSeconds: r.plannedWalkingSeconds, ascentMeters: r.line.ascentTotalMeters};
    this.timeline = timelineOfSource(this.source);
    this.offRouteWarnings = r.offRouteWarnings;
    this.wantBackground = r.background === true; this.bgCursorT = r.backgroundCursorT ?? null;
  }

  // --- user actions -----------------------------------------------------------------------------------------------------
  /** Starts a hike. Only after the safety card was accepted and location access exists. */
  async begin(source: HikeSource, safetyAcceptedAt: number, options: {background?: boolean} = {}): Promise<AccessResult> {
    if (!this.isReady || this.snap.phase === 'running' || this.snap.phase === 'paused' || this.snap.phase === 'restorable') return {ok: false, reason: 'unavailable'};
    const epoch = ++this.epoch;
    const access = await this.deps.location.ensureAccess();
    if (!access.ok) return access;
    if (epoch !== this.epoch || this.snap.phase !== 'none') return {ok: false, reason: 'unavailable'};
    this.closing = false;
    this.source = source; this.timeline = timelineOfSource(source); this.id = this.deps.newId(); this.acknowledgedSafetyAt = safetyAcceptedAt;
    this.state = stepHike(source.line, initialHike(), {type: 'start', t: this.deps.now()}).state;
    this.offRouteWarnings = 0; this.reducedFixes = 0; this.lastSavedAt = 0;
    // Background tracking is only ever the user's explicit per-hike choice, and only where this build offers it.
    this.wantBackground = options.background === true && this.snap.backgroundOffered; this.bgCursorT = null; this.lastFixAt = null;
    this.publish({keepAwake: !this.wantBackground, backgroundFallback: false, phase: 'running', interruption: null, reducedAccuracy: false, saveError: false, finished: null, lastNotice: null, backgroundGap: null, recoveryProblem: null, restoreStale: false});
    await this.save(true);
    await this.startWatching();
    return {ok: true};
  }
  async pause(): Promise<void> {
    if (this.snap.phase !== 'running') return;
    this.stopWatching();                                   // pause stops the GPS entirely (spec §4)
    this.dispatch({type: 'pause', t: this.deps.now()});
    this.publish({phase: 'paused', interruption: null});
    await this.save(true);
  }
  async resume(): Promise<AccessResult> {
    if (this.snap.phase !== 'paused') return {ok: false, reason: 'unavailable'};
    const epoch = ++this.epoch;
    const access = await this.deps.location.ensureAccess();
    if (epoch !== this.epoch || this.snap.phase !== 'paused' || !this.source) return {ok: false, reason: 'unavailable'};
    if (!access.ok) { this.publish({interruption: access.reason === 'services_off' ? 'services_off' : 'permission'}); return access; }
    this.dispatch({type: 'resume', t: this.deps.now()});
    this.publish({phase: 'running', interruption: null, reducedAccuracy: false});
    await this.save(true);
    await this.settleStops();
    await this.startWatching();
    return {ok: true};
  }
  /** "Nadaljuj" on the restore card: permission is re-checked, the gap is marked, the next fix is matched globally. */
  async continueRestored(): Promise<AccessResult> {
    if (this.snap.phase !== 'restorable' || this.snap.restoreStale) return {ok: false, reason: 'unavailable'};
    const wasPaused = this.state.lifecycle === 'paused';
    if (wasPaused) { this.publish({phase: 'paused'}); return {ok: true}; }          // stays paused until the user resumes
    const epoch = ++this.epoch;
    const access = await this.deps.location.ensureAccess();
    if (epoch !== this.epoch || this.snap.phase !== 'restorable' || !this.source) return {ok: false, reason: 'unavailable'};
    if (!access.ok) return access;
    await this.replayJournal();                            // fixes a surviving OS task recorded while only the restore card was showing
    this.dispatch({type: 'restore', t: this.deps.now()});
    this.publish({phase: 'running', interruption: null, restoreStale: false, keepAwake: !this.wantBackground});
    await this.save(true);
    await this.settleStops();
    await this.startWatching();
    return {ok: true};
  }
  /** Re-checks access after the user fixed a permission/services interruption, then resumes the subscription. */
  async retryTracking(): Promise<AccessResult> {
    if (this.snap.phase !== 'running') return {ok: false, reason: 'unavailable'};
    const epoch = ++this.epoch;
    const access = await this.deps.location.ensureAccess();
    if (epoch !== this.epoch || this.snap.phase !== 'running' || !this.source) return {ok: false, reason: 'unavailable'};
    if (!access.ok) return access;
    this.stopWatching(); await this.settleStops();
    this.dispatch({type: 'restore', t: this.deps.now()});
    this.publish({interruption: null, reducedAccuracy: false});
    await this.startWatching();
    return {ok: true};
  }
  async finish(): Promise<FinishedHike | null> {
    const phase = this.snap.phase;
    if (!this.source || this.closing || (phase !== 'running' && phase !== 'paused' && phase !== 'restorable') || this.state.lifecycle === 'idle' || !this.id) return null;
    this.epoch++; this.closing = true;
    this.stopWatching(); await this.settleStops();
    // A hike found after a restart ended when it was last seen, not now: the dead time is not hiking time (and the file may be hours old).
    const last = this.state.filter.last?.t ?? this.state.lastShown?.t ?? this.state.startedAt ?? this.deps.now();
    const t = phase === 'restorable' ? Math.min(this.deps.now(), Math.max(last, this.state.startedAt ?? last)) : this.deps.now();
    // The engine state only changes once the record is safely written: a failed write leaves a hike that can still be resumed or finished again.
    const finished = stepHike(this.source.line, this.state, {type: 'finish', t}).state;
    const summary = summarize(this.source.line, finished, this.source.plannedElapsedSeconds, this.offRouteWarnings);
    if (!summary) { this.closing = false; return null; }
    const record: FinishedHike = {v: 1, id: this.id, uid: this.deps.uid, plan: this.source.plan, summary, track: finished.breadcrumbs};
    try { await this.deps.store.finish(record); }
    catch {
      this.closing = false;
      if (phase === 'running') { this.dispatch({type: 'pause', t: this.deps.now()}); this.publish({phase: 'paused', saveError: true}); } else this.publish({saveError: true});
      return null;
    }
    this.state = finished;
    this.deps.keepAwake.deactivate();
    await this.releaseBackground();
    this.publish({phase: 'finished', finished: record, saveError: false});
    return record;
  }
  /** Drops the active hike (after the UI's confirmation). */
  async discard(): Promise<void> {
    this.epoch++; this.closing = true;
    this.stopWatching(); await this.settleStops();
    try { await this.deps.store.clearActive(this.deps.uid); } catch { this.closing = false; this.publish({saveError: true}); return; }   // never pretend it is gone
    await this.releaseBackground();
    this.reset();
  }
  /** Closes the summary screen. */
  closeSummary() { if (this.snap.phase === 'finished') this.reset(); }   // only the summary may be closed: a stray call must never orphan a live subscription
  private reset() {
    this.closing = false;
    this.source = null; this.timeline = null; this.state = initialHike(); this.id = null;
    this.wantBackground = false; this.bgCursorT = null; this.lastFixAt = null;
    this.deps.keepAwake.deactivate();
    this.extra = {ready: true, keepAwake: true, backgroundOffered: this.extra.backgroundOffered ?? false};
    this.publish({phase: 'none'});
  }
  setKeepAwake(on: boolean) {
    if (this.subscription) { if (on) this.deps.keepAwake.activate(); else this.deps.keepAwake.deactivate(); }
    this.publish({keepAwake: on});
  }
  acknowledgeOffRoute() { this.dispatch({type: 'acknowledge-off-route', t: this.deps.now()}); this.publish({}); }
  dismissNotice() { this.publish({lastNotice: null}); }

  // --- clock and lifecycle hooks (called by the provider) -------------------------------------------------------------
  /** 1 Hz UI tick: GPS-lost detection and figures that depend on the clock. Does not touch the radio. */
  tick() {
    if (this.snap.phase === 'running' && !this.closing) { this.dispatch({type: 'tick', t: this.deps.now()}); this.maybeSave(); }
    if (this.snap.phase !== 'none') this.publish({});
  }
  /** Foreground-only honesty: leaving the app suspends tracking, so the record is saved now and the gap is explained on return. */
  async appStateChanged(next: 'active' | 'inactive' | 'background') {
    if (next === 'background') {
      if (this.backgroundedAt === null) this.backgroundedAt = this.deps.now();
      if (this.snap.phase === 'running' || this.snap.phase === 'paused') await this.save(true);
      return;
    }
    if (next !== 'active') return;
    const away = this.backgroundedAt === null ? 0 : this.deps.now() - this.backgroundedAt;
    const from = this.backgroundedAt; this.backgroundedAt = null;
    if (this.snap.phase !== 'running') return;
    const epoch = this.epoch;
    const access = await this.deps.location.checkAccess();
    if (epoch !== this.epoch || this.snap.phase !== 'running' || this.closing) return;
    if (!access.ok) {
      this.stopWatching();
      this.publish({interruption: access.reason === 'services_off' ? 'services_off' : 'permission'});
      return;
    }
    if (this.snap.interruption !== null || !this.subscription) {
      // Access is back (e.g. granted in Settings): tracking restarts right away, with the gap marked; it never stays silently dead.
      this.stopWatching(); await this.settleStops();
      this.dispatch({type: 'restore', t: this.deps.now()});
      this.publish({interruption: null, backgroundGap: from !== null ? {fromT: from, toT: this.deps.now()} : null});
      await this.startWatching();
      return;
    }
    if (this.mode === 'background') {
      // Background tracking: no gap is assumed. Tracking is restarted, with the gap marked, only when the OS task is gone. Silence alone is
      // ambiguous (a 5 m distance filter delivers nothing while resting), so it is not a reason to tear tracking down; the engine's own GPS-silence
      // rules (15 s / 60 s) and its gap record still describe a real hole in the data.
      const running = await (this.deps.location.background?.isRunning() ?? Promise.resolve(false)).catch(() => false);
      if (epoch !== this.epoch || this.snap.phase !== 'running' || this.closing) return;
      if (running) return;
      this.stopWatching(); await this.settleStops();
      this.dispatch({type: 'restore', t: this.deps.now()});
      this.publish({backgroundGap: from !== null ? {fromT: from, toT: this.deps.now()} : null});
      await this.startWatching();
      return;
    }
    if (from !== null && away >= BACKGROUND_GAP_MS) {
      // Tracking was suspended by iOS while the app was away: mark the gap and match the next fix globally.
      this.dispatch({type: 'restore', t: this.deps.now()});
      this.publish({backgroundGap: {fromT: from, toT: this.deps.now()}});
    }
  }
  dismissBackgroundGap() { this.publish({backgroundGap: null}); }

  dispose() { this.disposed = true; this.stopWatching(); this.listeners.clear(); }

  // --- internals --------------------------------------------------------------------------------------------------------
  private async startWatching() {
    if (this.subscription || this.watching || !this.source) return;
    this.watching = true;
    try {
      let sub: FixSubscription | null = null;
      let mode: TrackingMode = 'foreground', fallback = false;
      if (this.wantBackground) {
        const bg = this.deps.location.background;
        try {
          if (!bg || !this.id) throw new Error('Background tracking is not available.');
          sub = await bg.start({uid: this.deps.uid, hikeId: this.id}, fixes => this.onBackgroundFixes(fixes), () => this.onTrackingError());
          mode = 'background';
        } catch { fallback = true; }   // never silent: the UI shows that this hike tracks in the foreground only
      }
      if (!sub) sub = await this.deps.location.watch(fix => this.onFix(fix), () => this.onTrackingError());
      if (this.disposed || this.snap.phase !== 'running' || this.closing) { this.track(sub.remove()); return; }   // paused/finished while the subscription was being created
      this.subscription = sub; this.mode = mode;
      // Fixes the OS stamped before this moment belong to an earlier session (e.g. in flight when the hike was paused): never replayed.
      if (mode === 'background') this.bgCursorT = Math.max(this.bgCursorT ?? 0, this.deps.now());
      // The screen must stay on for a foreground-only hike; a background hike defaults to letting the phone sleep.
      const awake = fallback ? true : this.snap.keepAwake;
      if (awake) this.deps.keepAwake.activate();
      this.publish({keepAwake: awake, backgroundFallback: fallback});
    } finally { this.watching = false; }
  }
  private stopWatching() {
    const sub = this.subscription; this.subscription = null; this.mode = null;
    if (sub) this.track(sub.remove());
    this.deps.keepAwake.deactivate();
  }
  /** Stopping a background subscription is asynchronous (the marker is closed before the OS is told); finish/discard wait for it. */
  private track(result: void | Promise<void>) {
    if (!result) return;
    const job: Promise<void> = result.catch(() => undefined).then(() => { this.pendingStops.delete(job); });
    this.pendingStops.add(job);
  }
  private async settleStops() { await Promise.all([...this.pendingStops]); }
  /** After finish or discard: the hike's OS tracking, marker and journal are gone (best effort; the next start reconciles anyway). */
  private async releaseBackground() {
    const bg = this.deps.location.background;
    if (!bg) return;
    if (this.id) await bg.clear(this.id).catch(() => undefined);
    await bg.reconcile(null).catch(() => undefined);
  }
  private onTrackingError() { this.publish({interruption: 'location_error'}); }
  private onBackgroundFixes(fixes: Fix[]) {
    // The cursor moves BEFORE the engine step so a save inside it always stores a cursor that matches the engine state.
    for (const fix of fixes) { if (this.snap.phase !== 'running' || this.closing || !this.plausible(fix)) continue; this.bgCursorT = Math.max(this.bgCursorT ?? 0, fix.t); this.onFix(fix); }
  }
  /** Replays what the OS task recorded for a restorable hike after the controller's cursor (app killed between two saves, or relaunched headless). */
  private async replayJournal() {
    const bg = this.deps.location.background;
    if (!bg || !this.id || !this.source || !this.wantBackground || this.state.lifecycle !== 'active') return;
    const after = this.bgCursorT ?? this.state.startedAt ?? 0;
    const fixes = await bg.recovered(this.id, after).catch(() => []);
    if (fixes.length === 0) return;
    // A real hole before the first replayed fix means the app was not following: that time is a gap and the next fix is matched globally.
    const known = this.state.filter.last?.t ?? this.state.lastShown?.t ?? this.state.startedAt ?? fixes[0]!.t;
    let state = fixes[0]!.t - known >= BACKGROUND_GAP_MS ? stepHike(this.source.line, this.state, {type: 'restore', t: fixes[0]!.t}).state : this.state;
    for (const fix of fixes) {
      const r = stepHike(this.source.line, state, {type: 'fix', fix});
      state = r.state;
      for (const n of r.notices) if (n.kind === 'off-route' && n.event.kind === 'enter') this.offRouteWarnings += 1;   // counted, never a haptic: it is history
    }
    this.state = state; this.bgCursorT = fixes[fixes.length - 1]!.t;
    this.lastSavedAt = 0;
  }
  private plausible(fix: Fix): boolean {
    if (!Number.isFinite(fix.t)) return false;
    if (fix.t > this.deps.now() + FUTURE_FIX_MS) return false;
    const since = this.state.activeSince;
    return since === null || fix.t >= since - CACHED_FIX_MS;
  }
  private onFix(fix: Fix): boolean {
    if (this.snap.phase !== 'running' || this.closing || !this.plausible(fix)) return false;
    this.lastFixAt = this.deps.now();
    this.dispatch({type: 'fix', fix});
    this.maybeSave();
    this.publish({});
    return true;
  }
  private dispatch(event: HikeEvent) {
    if (!this.source) return;
    const r = stepHike(this.source.line, this.state, event);
    this.state = r.state;
    for (const notice of r.notices) {
      if (notice.kind === 'off-route') {
        if (notice.event.kind === 'enter') this.offRouteWarnings += 1;
        if ((notice.event.kind === 'enter' || notice.event.kind === 'renotify') && notice.event.haptic) this.deps.haptics.warn();
      }
      if (notice.kind === 'rejected' && event.type === 'fix') {
        if (notice.reason === 'too_inaccurate' && (event.fix.accuracyM ?? 0) > 500) { this.reducedFixes += 1; if (this.reducedFixes >= 3) this.extra = {...this.extra, reducedAccuracy: true}; }
      } else if (notice.kind !== 'rejected') this.extra = {...this.extra, lastNotice: notice};
    }
    if (event.type === 'fix' && this.reducedFixes > 0 && !r.notices.some(n => n.kind === 'rejected')) { this.reducedFixes = 0; this.extra = {...this.extra, reducedAccuracy: false}; }
  }
  private maybeSave() {
    const crumbs = this.state.breadcrumbs.length;
    if (this.deps.now() - this.lastSavedAt >= SAVE_EVERY_MS || crumbs - this.lastSavedCrumbs >= SAVE_EVERY_CRUMBS) void this.save(false);
  }
  private async save(force: boolean): Promise<void> {
    if (this.closing || !this.source || !this.id || (!force && this.snap.phase !== 'running')) return;
    this.lastSavedAt = this.deps.now(); this.lastSavedCrumbs = this.state.breadcrumbs.length;
    const record: ActiveHike = {v: 1, id: this.id, uid: this.deps.uid, savedAt: this.lastSavedAt, plan: this.source.plan, line: this.source.line, alongs: this.source.alongs, points: this.source.points,
      plannedElapsedSeconds: this.source.plannedElapsedSeconds, plannedWalkingSeconds: this.source.plannedWalkingSeconds, acknowledgedSafetyAt: this.acknowledgedSafetyAt, offRouteWarnings: this.offRouteWarnings, engine: this.state,
      ...(this.wantBackground ? {background: true, backgroundCursorT: this.bgCursorT} : {})};
    try { await this.deps.store.saveActive(record); if (this.extra.saveError) this.publish({saveError: false}); }
    catch { if (!this.extra.saveError) this.publish({saveError: true}); }
  }
}
