import { decodePolyline, type LngLat } from '@walkie/shared';

// F6C C4: the small "terrain card" drawing. A catalogue route has no photograph, but it does have a measured line: the encoded
// overview (≤ 48 points) is drawn as a quiet trace on its card. Pure geometry here; `RouteTrace.tsx` renders the segments.
export type TraceSegment = {x: number; y: number; length: number; angleDeg: number};
export type Trace = {segments: TraceSegment[]; start: {x: number; y: number}; end: {x: number; y: number}};

/** Fit an encoded overview or a list of points into width × height (aspect kept, centred, `pad` px margin). Longitude is scaled by cos(latitude). */
export function traceOf(line: string | readonly LngLat[], width: number, height: number, pad = 6, maxPoints = 26): Trace | null {
  const all = typeof line === 'string' ? decodePolyline(line) : line;
  // A card is small: thin the line (ends kept) so a screen of cards stays light on the native view tree.
  const step = Math.max(1, Math.ceil((all.length - 1) / (maxPoints - 1)));
  const points = all.filter((_, i) => i % step === 0 || i === all.length - 1);
  if (points.length < 2 || width <= 2 * pad || height <= 2 * pad) return null;
  const lat0 = points.reduce((sum, p) => sum + p[1], 0) / points.length;
  const kx = Math.cos(lat0 * Math.PI / 180);
  const xs = points.map(p => p[0] * kx), ys = points.map(p => -p[1]);
  const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
  const spanX = Math.max(maxX - minX, 1e-9), spanY = Math.max(maxY - minY, 1e-9);
  const scale = Math.min((width - 2 * pad) / spanX, (height - 2 * pad) / spanY);
  const offX = (width - spanX * scale) / 2, offY = (height - spanY * scale) / 2;
  const mapped = points.map((_, i) => ({x: offX + (xs[i]! - minX) * scale, y: offY + (ys[i]! - minY) * scale}));
  const segments: TraceSegment[] = [];
  for (let i = 1; i < mapped.length; i++) {
    const a = mapped[i - 1]!, b = mapped[i]!;
    const dx = b.x - a.x, dy = b.y - a.y, length = Math.hypot(dx, dy);
    if (length < 0.01) continue;
    segments.push({x: (a.x + b.x) / 2 - length / 2, y: (a.y + b.y) / 2, length, angleDeg: Math.atan2(dy, dx) * 180 / Math.PI});
  }
  return segments.length ? {segments, start: mapped[0]!, end: mapped.at(-1)!} : null;
}
