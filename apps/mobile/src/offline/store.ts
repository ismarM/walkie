import { offline } from '@walkie/shared';
import { INDEX_PATH, PACKS_DIR, TILES_DIR, journalPath, manifestPath, packDir, refOfTilePath, refPath } from './layout';
import { TMP_SUFFIX, type OfflineFiles } from './files';
import { defaultHasher, type Hasher } from './integrity';

// F8-2: persistent state of one account's packs on top of OfflineFiles. All writes are atomic; all reads are validated (files are untrusted input).
export type Clock = () => Date;
const enc = (s: string) => new TextEncoder().encode(s);

export class PackStore {
  constructor(readonly uid: string, readonly files: OfflineFiles, readonly hash: Hasher = defaultHasher) {}

  /** The index; `null` when absent, `'corrupt'` when unreadable or not this account's (never used, rebuilt by reconcile). */
  async readIndex(): Promise<offline.PackIndex | null | 'corrupt'> {
    const text = await this.files.readText(INDEX_PATH);
    if (text === null) return null;
    try { const r = offline.parseIndex(JSON.parse(text), this.uid); return r.ok ? r.index : 'corrupt'; } catch { return 'corrupt'; }
  }
  async loadIndex(): Promise<offline.PackIndex> { const i = await this.readIndex(); return i && i !== 'corrupt' ? i : offline.emptyIndex(this.uid); }
  writeIndex(index: offline.PackIndex) { return this.files.writeAtomic(INDEX_PATH, JSON.stringify(index)); }

  async readManifest(packId: string): Promise<{manifest: offline.PackManifest; sha256: string} | null> {
    const text = await this.files.readText(manifestPath(packId));
    if (text === null) return null;
    try {
      const r = offline.parseManifest(JSON.parse(text));
      return r.ok && r.manifest.uid === this.uid && r.manifest.packId === packId ? {manifest: r.manifest, sha256: this.hash(enc(text))} : null;
    } catch { return null; }
  }
  async writeManifest(manifest: offline.PackManifest): Promise<string> {
    const text = JSON.stringify(manifest);
    await this.files.writeAtomic(manifestPath(manifest.packId), text);
    return this.hash(enc(text));
  }
  async readJournal(packId: string): Promise<offline.Journal | null> {
    const text = await this.files.readText(journalPath(packId));
    if (text === null) return null;
    try { const r = offline.parseJournal(JSON.parse(text), this.uid); return r.ok && r.journal.packId === packId ? r.journal : null; } catch { return null; }
  }
  writeJournal(j: offline.Journal) { return this.files.writeAtomic(journalPath(j.packId), JSON.stringify(j)); }

  /** Every pack directory name that has a manifest or journal file. */
  async packIdsOnDisk(): Promise<string[]> {
    const ids = new Set<string>();
    for (const f of await this.files.listFiles(PACKS_DIR)) { const m = /^packs\/([a-zA-Z0-9_-]{1,100})\//.exec(f); if (m) ids.add(m[1]!); }
    return [...ids].sort();
  }

  /** What each pack references (complete: manifest tiles; downloading: journal tiles). `extra` adds in-memory references of running downloads. */
  async loadRefs(index: offline.PackIndex, extra: ReadonlyMap<string, ReadonlySet<string>> = new Map()): Promise<offline.PackRefs[]> {
    const out: offline.PackRefs[] = [];
    for (const e of index.packs) {
      let tiles = new Map<string, number>();
      if (e.status === 'complete') { const m = await this.readManifest(e.packId); if (m) tiles = new Map(offline.manifestTiles(m.manifest).map(t => [t.ref, t.bytes] as [string, number])); }
      else if (e.status === 'downloading') { const j = await this.readJournal(e.packId); if (j) tiles = offline.journalRefs(j); }
      // A pack being deleted references nothing: its own deletion must be able to finish, and it must not pin tiles forever.
      for (const ref of extra.get(e.packId) ?? []) if (!tiles.has(ref)) tiles.set(ref, 0);
      out.push({packId: e.packId, tiles, lastOpenedAt: e.lastOpenedAt, createdAt: e.createdAt, status: e.status});
    }
    return out;
  }

  async deleteTileFiles(refs: readonly string[], formatOf: (ref: string) => offline.TileFormat | null) {
    for (const ref of refs) { const f = formatOf(ref); if (f) await this.files.remove(refPath(ref, f)); }
  }
  /** Tile files on disk as refs (with the format their extension implies). */
  async tilesOnDisk(): Promise<Map<string, offline.TileFormat>> {
    const out = new Map<string, offline.TileFormat>();
    for (const f of await this.files.listFiles(TILES_DIR)) { const r = refOfTilePath(f); if (r) out.set(r.ref, r.format); }
    return out;
  }
  async usage(): Promise<{usedBytes: number; packs: number; tiles: number}> {
    const index = await this.loadIndex(), refs = await this.loadRefs(index);
    return {usedBytes: offline.usedBytes(refs), packs: index.packs.length, tiles: new Set(refs.flatMap(r => [...r.tiles.keys()])).size};
  }
}
export const isTmp = (path: string) => path.endsWith(TMP_SUFFIX);
export {packDir};
