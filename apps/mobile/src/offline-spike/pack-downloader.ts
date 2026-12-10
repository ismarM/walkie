import { TERRAIN_SOURCE, terrainPath, terrainUrl, type PackManifest, type PackPlan } from './pack';
import type { TileId } from './tiles';

// SPIKE-ONLY minimal foreground fetcher (NOT the F8-2 downloader): bounded concurrency, resume by skipping existing files, retry with backoff,
// Retry-After on 429, PNG validation, manifest written LAST and atomically so an interrupted pack is never presented as complete.
// All I/O is injected so it is testable without a device or a network (and reused by the Node pack-build tool).
export interface PackFiles {
  exists(path: string): Promise<boolean>;
  write(path: string, bytes: Uint8Array): Promise<void>;
  /** Writes to a temporary name and moves into place. */
  writeTextAtomic(path: string, text: string): Promise<void>;
  size(path: string): Promise<number>;
}
export type TileResponse = {status: number; bytes: Uint8Array; retryAfterS?: number};
export type DownloadDeps = {
  fetchTile(url: string, signal?: AbortSignal): Promise<TileResponse>; files: PackFiles; now(): Date; sleep(ms: number): Promise<void>;
  concurrency?: number; maxAttempts?: number; onProgress?(done: number, total: number): void; signal?: AbortSignal;
};
const PNG = [0x89, 0x50, 0x4e, 0x47];
export const isPng = (b: Uint8Array) => b.length > 67 && PNG.every((v, i) => b[i] === v);

export class PackDownloadError extends Error {
  constructor(message: string, readonly tile?: TileId) { super(message); this.name = 'PackDownloadError'; }
}

export async function downloadPack(plan: PackPlan, deps: DownloadDeps): Promise<PackManifest> {
  if (!plan.tiles.length) throw new PackDownloadError('empty tile plan');
  const {files} = deps, concurrency = Math.max(1, deps.concurrency ?? 4), maxAttempts = Math.max(1, deps.maxAttempts ?? 3);
  const sizes = new Map<string, number>();
  let done = 0, next = 0, failure: Error | null = null;
  const one = async (tile: TileId) => {
    const path = terrainPath(tile);
    if (await files.exists(path)) { sizes.set(path, await files.size(path)); return; }
    for (let attempt = 1; ; attempt++) {
      if (deps.signal?.aborted) throw new PackDownloadError('cancelled', tile);
      let res: TileResponse | null = null;
      try { res = await deps.fetchTile(terrainUrl(tile), deps.signal); } catch (e) { if (attempt >= maxAttempts) throw new PackDownloadError(`network error: ${(e as Error).message}`, tile); }
      if (res && res.status === 200) {
        // A corrupt or truncated body must never be stored as a tile.
        if (!isPng(res.bytes)) throw new PackDownloadError('response is not a PNG tile', tile);
        await files.write(path, res.bytes); sizes.set(path, res.bytes.length); return;
      }
      if (res && res.status !== 429 && res.status < 500) throw new PackDownloadError(`HTTP ${res.status}`, tile);
      if (attempt >= maxAttempts) throw new PackDownloadError(res ? `HTTP ${res.status}` : 'no response', tile);
      await deps.sleep(res?.status === 429 && res.retryAfterS ? Math.min(60, res.retryAfterS) * 1000 : 500 * 2 ** (attempt - 1)); // capped: a hostile Retry-After must not stall a worker for hours
    }
  };
  const worker = async () => {
    while (!failure && next < plan.tiles.length) {
      const tile = plan.tiles[next++]!;
      try { await one(tile); deps.onProgress?.(++done, plan.tiles.length); } catch (e) { failure = failure ?? (e as Error); }
    }
  };
  await Promise.all(Array.from({length: Math.min(concurrency, plan.tiles.length)}, worker));
  if (failure) throw failure;
  const {id, name, urlTemplate, resolutionNote, licenceUrl, attribution} = TERRAIN_SOURCE;
  const manifest: PackManifest = {schemaVersion: 1, packId: plan.packId, routeId: plan.routeId, createdAt: deps.now().toISOString(), bufferM: plan.bufferM, zooms: plan.zooms,
    source: {id, name, urlTemplate, resolutionNote, licenceUrl, attribution}, bounds: plan.bounds,
    tiles: plan.tiles.map(t => ({...t, bytes: sizes.get(terrainPath(t)) ?? 0})), totalBytes: [...sizes.values()].reduce((a, b) => a + b, 0)};
  await files.writeTextAtomic('manifest.json', JSON.stringify(manifest));
  return manifest;
}

/** A pack is complete only when the manifest exists and every file it lists is present with the recorded size. */
export async function verifyPack(manifest: PackManifest, files: Pick<PackFiles, 'exists' | 'size'>): Promise<{complete: boolean; missing: number}> {
  let missing = 0;
  for (const t of manifest.tiles) {
    const p = terrainPath(t);
    if (!(await files.exists(p)) || (await files.size(p)) !== t.bytes) missing++;
  }
  return {complete: missing === 0, missing};
}
