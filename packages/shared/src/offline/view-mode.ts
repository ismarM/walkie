// F8-1: the view-mode policy (spec §4.1 "Fallback ladder", AC11, AC12). Pure and engine-independent: it never names a renderer.
// The caller reports capabilities and health; the policy decides 3D, 2D or line-only. Return to 3D is MANUAL: the caller keeps a trigger latched until the
// user asks (`manualReenable3d`), so there is no automatic flip-flopping. F7 tracking is independent of every outcome.
export type ViewMode = '3d' | '2d' | 'line-only';
export type ThermalState = 'nominal' | 'fair' | 'serious' | 'critical';
export type ViewModeInput = {
  /** A 3D-capable engine exists on this device/OS (set by the engine adapter once F8-4 chooses one). */
  engine3dAvailable: boolean;
  /** A 2D offline layer engine exists (may be the same engine). */
  engine2dAvailable: boolean;
  pack: {terrainComplete: boolean; flatLayerComplete: boolean};
  userPreference: '3d' | '2d';
  health: {engine3dFailed: boolean; engine2dFailed: boolean; fpsCollapsed: boolean; memoryWarning: boolean; thermal: ThermalState; missingTilesInView: boolean; uncleanExitWhile3d: boolean};
  manualReenable3d: boolean;
};
export type ViewModeReason = 'ok' | 'user-choice' | 'no-engine' | 'no-terrain' | 'engine-failure' | 'fps-collapse' | 'memory-pressure' | 'thermal-pressure' | 'missing-tiles' | 'unclean-exit';
export type ViewModeDecision = {mode: ViewMode; reason: ViewModeReason};

export function chooseViewMode(i: ViewModeInput): ViewModeDecision {
  const twoD = i.engine2dAvailable && i.pack.flatLayerComplete && !i.health.engine2dFailed;
  const flat = (reason: ViewModeReason): ViewModeDecision => (twoD ? {mode: '2d', reason} : {mode: 'line-only', reason});
  if (!i.engine2dAvailable && !i.engine3dAvailable) return {mode: 'line-only', reason: 'no-engine'};
  if (i.health.engine2dFailed) return {mode: 'line-only', reason: 'engine-failure'};
  if (i.health.engine3dFailed) return flat('engine-failure');   // a 3D failure falls back to the 2D layer (spec §4.1); one engine for both: report both flags
  if (i.userPreference === '2d') return flat('user-choice');
  if (!i.engine3dAvailable) return flat('no-engine');
  if (!i.pack.terrainComplete) return flat('no-terrain');
  if (i.health.uncleanExitWhile3d && !i.manualReenable3d) return flat('unclean-exit');
  if (i.health.fpsCollapsed) return flat('fps-collapse');
  if (i.health.memoryWarning) return flat('memory-pressure');
  if (i.health.thermal === 'serious' || i.health.thermal === 'critical') return flat('thermal-pressure');
  if (i.health.missingTilesInView) return flat('missing-tiles');
  return {mode: '3d', reason: 'ok'};
}
