// Messages between the React Native screen and the MapLibre GL JS page in the WebView. Everything from the page is untrusted input and is
// validated before use (AGENTS.md rule 7).
export type ViewerCommand =
  | {type: 'tile'; id: number; ok: true; base64: string}
  | {type: 'tile'; id: number; ok: false}
  | {type: 'position'; lng: number; lat: number; accuracyM: number; headingDeg: number | null; alongMeters: number | null}
  | {type: 'mode'; mode: '3d' | '2d'}
  | {type: 'recenter'}
  | {type: 'camera'; action: 'rotate-left' | 'rotate-right' | 'zoom-in' | 'zoom-out' | 'pitch-up' | 'pitch-down'};
export type ViewerEvent =
  | {type: 'ready'}
  | {type: 'tile-request'; id: number; z: number; x: number; y: number}
  | {type: 'fps'; fps: number; worstFrameMs: number; frames: number; mode: '3d' | '2d'; pitch: number}
  | {type: 'tile-miss'; z: number; x: number; y: number}
  | {type: 'engine-error'; message: string}
  | {type: 'context-lost'}
  | {type: 'log'; message: string};

const isInt = (v: unknown, min: number, max: number): v is number => typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max;
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
/** Parses a raw WebView message; returns null for anything malformed. Never throws. */
export function parseViewerEvent(raw: string): ViewerEvent | null {
  if (typeof raw !== 'string' || raw.length > 4000) return null;
  let m: unknown; try { m = JSON.parse(raw); } catch { return null; }
  if (typeof m !== 'object' || m === null) return null;
  const o = m as Record<string, unknown>;
  switch (o.type) {
    case 'ready': return {type: 'ready'};
    case 'context-lost': return {type: 'context-lost'};
    case 'tile-request': return isInt(o.id, 0, 1e9) && isInt(o.z, 0, 22) && isInt(o.x, 0, 2 ** 22) && isInt(o.y, 0, 2 ** 22) && o.x < 2 ** (o.z as number) && o.y < 2 ** (o.z as number)
      ? {type: 'tile-request', id: o.id, z: o.z as number, x: o.x as number, y: o.y as number} : null;
    case 'tile-miss': return isInt(o.z, 0, 22) && isInt(o.x, 0, 2 ** 22) && isInt(o.y, 0, 2 ** 22) ? {type: 'tile-miss', z: o.z as number, x: o.x as number, y: o.y as number} : null;
    case 'fps': return isNum(o.fps) && isNum(o.worstFrameMs) && isInt(o.frames, 0, 1e9) && (o.mode === '3d' || o.mode === '2d') && isNum(o.pitch)
      ? {type: 'fps', fps: o.fps, worstFrameMs: o.worstFrameMs, frames: o.frames as number, mode: o.mode, pitch: o.pitch} : null;
    case 'engine-error': return typeof o.message === 'string' ? {type: 'engine-error', message: o.message.slice(0, 300)} : null;
    case 'log': return typeof o.message === 'string' ? {type: 'log', message: o.message.slice(0, 300)} : null;
    default: return null;
  }
}
