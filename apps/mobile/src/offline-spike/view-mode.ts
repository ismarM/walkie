// Spike version of the F8 view-mode policy (spec §4.1 "Fallback ladder"). Pure; F8-1 re-implements and extends it with the measured floors.
export type ViewMode = '3d' | '2d' | 'line-only';
export type ThermalState = 'nominal' | 'fair' | 'serious' | 'critical';
export type ModeInput = {
  /** WebView + WebGL available on this device/OS (the engine capability probe). */
  engineAvailable: boolean;
  pack: {terrainComplete: boolean; flatLayerComplete: boolean};
  userPreference: '3d' | '2d';
  health: {engineFailed: boolean; fpsCollapsed: boolean; memoryWarning: boolean; thermal: ThermalState; missingTilesInView: boolean; uncleanExitWhile3d: boolean};
  /** The manual "back to 3D" request after an automatic fallback (never automatic). */
  manualReenable3d: boolean;
};
export type ModeReason =
  | 'ok' | 'user-choice' | 'no-engine' | 'no-terrain' | 'engine-failure' | 'fps-collapse' | 'memory-pressure' | 'thermal-pressure' | 'missing-tiles' | 'unclean-exit' | 'no-flat-layer';
export type ModeDecision = {mode: ViewMode; reason: ModeReason};

/** First matching rule wins; 3D needs an engine, a complete terrain pack, a healthy engine and no automatic-fallback trigger. */
export function chooseViewMode(i: ModeInput): ModeDecision {
  // 2D needs the same engine and a complete flat layer; otherwise the native line-only canvas (never the WebView) takes over.
  const twoD = i.engineAvailable && i.pack.flatLayerComplete && !i.health.engineFailed;
  const flat = (reason: ModeReason): ModeDecision => twoD ? {mode: '2d', reason} : {mode: 'line-only', reason};
  if (!i.engineAvailable) return {mode: 'line-only', reason: 'no-engine'};
  if (i.health.engineFailed) return flat('engine-failure');
  if (i.userPreference === '2d') return flat('user-choice');
  if (!i.pack.terrainComplete) return flat('no-terrain');
  // A crash/memory kill during 3D lands in 2D until the user manually re-enables 3D (crash-loop guard).
  if (i.health.uncleanExitWhile3d && !i.manualReenable3d) return flat('unclean-exit');
  if (i.health.fpsCollapsed) return flat('fps-collapse');
  if (i.health.memoryWarning) return flat('memory-pressure');
  if (i.health.thermal === 'serious' || i.health.thermal === 'critical') return flat('thermal-pressure');
  if (i.health.missingTilesInView) return flat('missing-tiles');
  return {mode: '3d', reason: 'ok'};
}
