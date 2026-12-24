import { latitudeAt, longitudeAt, mercatorX, mercatorY, metersPerUnit, tilesInFrame, type MapFrame, type MapRelief } from '@walkie/shared';
import { decodeRgbPng, encodePalettePng } from './png';

// UI3: shading and contour lines from the open Terrain Tiles (Terrarium PNG, height = R*256 + G + B/256 - 32768).
const TILE = 256;
const MAX_ZOOM = 14; // the source data in Slovenia is about 25 m, zoom 14 is ≈ 6.6 m a pixel
export const RELIEF_MAX_TILES = 30;
const TIMEOUT_MS = 12_000;
const CACHE_TILES = 120; // 256 KB each
const tileUrl = (z: number, x: number, y: number) => `https://elevation-tiles-prod.s3.amazonaws.com/terrarium/${z}/${x}/${y}.png`;

export type HeightTiles = (z: number, x: number, y: number, signal: AbortSignal) => Promise<Float32Array>;
export function createHeightTiles(fetcher: typeof fetch = fetch, cacheSize = CACHE_TILES): HeightTiles {
  const cache = new Map<string, Float32Array>();
  return async (z, x, y, signal) => {
    const url = tileUrl(z, x, y), cached = cache.get(url);
    if (cached) { cache.delete(url); cache.set(url, cached); return cached; }
    for (let attempt = 0; ; attempt++) {
      try {
        const response = await fetcher(url, {signal});
        if (!response.ok) { await response.body?.cancel(); throw new Error(`http_${response.status}`); }
        const {width, height, rgb} = decodeRgbPng(Buffer.from(await response.arrayBuffer()));
        if (width !== TILE || height !== TILE) throw new Error('tile_size');
        const heights = new Float32Array(TILE * TILE);
        for (let i = 0; i < heights.length; i++) heights[i] = rgb[i * 3]! * 256 + rgb[i * 3 + 1]! + rgb[i * 3 + 2]! / 256 - 32768;
        cache.set(url, heights);
        while (cache.size > cacheSize) cache.delete(cache.keys().next().value!);
        return heights;
      } catch (error) { if (attempt || signal.aborted) throw error; }
    }
  };
}

/** Cubic B-spline weights: they smooth the coarse height data, so contour lines have no corners. */
function weights(start: number, step: number, count: number) {
  const index = new Int32Array(count), w = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) {
    const at = start + i * step - 0.5, base = Math.floor(at), t = at - base;
    index[i] = base - 1;
    w.set([(1 - t) ** 3 / 6, (3 * t ** 3 - 6 * t * t + 4) / 6, (-3 * t ** 3 + 3 * t * t + 3 * t + 1) / 6, t ** 3 / 6], i * 4);
  }
  return {index, w};
}

const SHADES = 48, MAX_SHADE = 0.4;
const LINES = [[176, 140, 98, 0.28], [176, 140, 98, 0.55], [146, 104, 62, 0.45], [146, 104, 62, 0.9]] as const;
const PALETTE = [null, ...LINES].flatMap(line => Array.from({length: SHADES}, (_, i): [number, number, number, number] => {
  const shade = i / (SHADES - 1) * MAX_SHADE;
  if (!line) return [40, 44, 40, Math.round(shade * 255)];
  const [r, g, b, a] = line, alpha = a + shade * (1 - a), mix = (c: number, dark: number) => Math.round((c * a + dark * shade * (1 - a)) / alpha);
  return [mix(r, 40), mix(g, 44), mix(b, 40), Math.round(alpha * 255)];
}));

export async function drawRelief(frame: MapFrame, width: number, height: number, heights: HeightTiles, timeoutMs = TIMEOUT_MS): Promise<MapRelief> {
  let zoom = MAX_ZOOM;
  while (zoom > 5 && tilesInFrame(frame, zoom).length > RELIEF_MAX_TILES) zoom--;
  const n = 2 ** zoom, tiles = tilesInFrame(frame, zoom), first = tiles[0]!, last = tiles.at(-1)!;
  const columns = (last.x - first.x + 1) * TILE, rows = (last.y - first.y + 1) * TILE, grid = new Float32Array(columns * rows);
  const signal = AbortSignal.timeout(timeoutMs);
  await Promise.all(tiles.map(async ({x, y}) => {
    const tile = await heights(zoom, x, y, signal);
    for (let row = 0; row < TILE; row++) grid.set(tile.subarray(row * TILE, (row + 1) * TILE), ((y - first.y) * TILE + row) * columns + (x - first.x) * TILE);
  }));

  // Heights at every picture point, one direction after the other.
  const x0 = mercatorX(frame.west), y0 = mercatorY(frame.north), stepX = (mercatorX(frame.east) - x0) / width, stepY = (mercatorY(frame.south) - y0) / height;
  const across = weights((x0 * n - first.x) * TILE + stepX * n * TILE / 2, stepX * n * TILE, width), down = weights((y0 * n - first.y) * TILE + stepY * n * TILE / 2, stepY * n * TILE, height);
  const clamp = (value: number, max: number) => value < 0 ? 0 : value > max ? max : value;
  const wide = new Float32Array(rows * width), field = new Float32Array(width * height);
  for (let row = 0; row < rows; row++) for (let i = 0; i < width; i++) {
    let sum = 0;
    for (let k = 0; k < 4; k++) sum += across.w[i * 4 + k]! * grid[row * columns + clamp(across.index[i]! + k, columns - 1)]!;
    wide[row * width + i] = sum;
  }
  for (let j = 0; j < height; j++) for (let k = 0; k < 4; k++) {
    const weight = down.w[j * 4 + k]!, from = clamp(down.index[j]! + k, rows - 1) * width;
    for (let i = 0; i < width; i++) field[j * width + i]! += weight * wide[from + i]!;
  }

  const metersPerPixel = stepX * metersPerUnit((frame.north + frame.south) / 2);
  const contourMeters = metersPerPixel <= 4.2 ? 20 : metersPerPixel <= 10 ? 50 : 100, major = contourMeters === 20 ? 100 : contourMeters === 50 ? 250 : 500;
  const pixels = new Uint8Array(width * height), labels: MapRelief['labels'] = [], perHeight = new Map<number, number>();
  for (let j = 0; j < height; j++) for (let i = 0; i < width; i++) {
    const at = j * width + i, value = field[at]!;
    const dx = (field[j * width + Math.min(width - 1, i + 1)]! - field[j * width + Math.max(0, i - 1)]!) / 2, dy = (field[Math.min(height - 1, j + 1) * width + i]! - field[Math.max(0, j - 1) * width + i]!) / 2;
    const slopeX = dx / metersPerPixel, slopeY = dy / metersPerPixel, light = (0.5 * slopeX + 0.5 * slopeY + 0.7071) / Math.sqrt(slopeX * slopeX + slopeY * slopeY + 1);
    const shade = Math.round(clamp(1 - (0.62 + 0.54 * light), MAX_SHADE) / MAX_SHADE * (SHADES - 1));
    // Distance to the nearest contour in pixels gives lines of even width with soft edges.
    const gradient = Math.max(Math.hypot(dx, dy), 0.02), nearest = Math.round(value / contourMeters) * contourMeters, distance = Math.abs(value - nearest) / gradient;
    const isMajor = nearest % major === 0, half = isMajor ? 0.9 : 0.6;
    const line = distance <= half ? (isMajor ? 4 : 2) : distance <= half + 0.6 ? (isMajor ? 3 : 1) : 0;
    pixels[at] = line * SHADES + shade;
    if (isMajor && line === 4 && nearest > 0 && j % 110 === 55 && i > 40 && i < width - 40 && gradient > 0.05) {
      const used = perHeight.get(nearest) ?? 0;
      if (used < 6 && !labels.some(label => Math.hypot((mercatorX(label[0]) - x0) / stepX - i, (mercatorY(label[1]) - y0) / stepY - j) < 60)) {
        perHeight.set(nearest, used + 1);
        let angle = Math.atan2(dx, -dy) * 180 / Math.PI;
        if (angle > 90) angle -= 180; else if (angle < -90) angle += 180;
        labels.push([longitudeAt(x0 + (i + 0.5) * stepX), latitudeAt(y0 + (j + 0.5) * stepY), nearest, Math.round(angle)]);
      }
    }
  }
  return {png: encodePalettePng(pixels, width, height, PALETTE).toString('base64'), contourMeters, labels};
}
