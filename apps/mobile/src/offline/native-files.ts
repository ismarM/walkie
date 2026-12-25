import { Directory, File, Paths } from 'expo-file-system';
import { TMP_SUFFIX, withJsonRecovery, type OfflineFiles } from './files';

// F8-2: device adapter (expo-file-system) rooted at Paths.document/walkie-maps/<uid>/. Document directory: packs survive until the user deletes them.
// writeAtomic = tmp + `move(overwrite)`; iOS implements that as remove-then-move, so JSON control files are wrapped in `withJsonRecovery` (see files.ts).
// Finding (F8-0): expo-file-system has no "exclude from iCloud backup" API; these re-downloadable files are NOT excluded (risk R8, needs a tiny native module).
const SAFE_UID = /^[a-zA-Z0-9_-]{1,128}$/;
export function nativeOfflineFiles(uid: string): OfflineFiles {
  if (!SAFE_UID.test(uid)) throw new Error('Unsafe account id');
  const root = () => new Directory(Paths.document, 'walkie-maps', uid);
  const parts = (p: string) => { if (p.split('/').some(s => s === '' || s === '.' || s === '..')) throw new Error('Unsafe path'); return p.split('/'); };
  const file = (p: string) => new File(root(), ...parts(p));
  const ensureParent = (p: string) => {
    let dir = root(); if (!dir.exists) dir.create({intermediates: true});
    for (const s of parts(p).slice(0, -1)) { dir = new Directory(dir, s); if (!dir.exists) dir.create({intermediates: true}); }
  };
  const walk = (dir: Directory, prefix: string, out: string[]) => {
    for (const e of dir.list()) { if (e instanceof Directory) walk(e, `${prefix}${e.name}/`, out); else out.push(`${prefix}${e.name}`); }
  };
  return withJsonRecovery({
    async read(p) { const f = file(p); return f.exists ? f.bytes() : null; },
    async readText(p) { const f = file(p); return f.exists ? f.text() : null; },
    async writeAtomic(p, data) {
      ensureParent(p);
      const tmp = file(p + TMP_SUFFIX); if (tmp.exists) tmp.delete(); tmp.create(); await tmp.write(data);
      await tmp.move(file(p), {overwrite: true});
    },
    async rename(from, to) { ensureParent(to); await file(from).move(file(to)); },
    async exists(p) { return file(p).exists; },
    async size(p) { const f = file(p); return f.exists ? (f.size ?? 0) : null; },
    async remove(p) { const f = file(p); if (f.exists) f.delete(); },
    async removeTree(p) { const d = new Directory(root(), ...parts(p)); if (d.exists) d.delete(); },
    async listFiles(dir) { const d = new Directory(root(), ...parts(dir)), out: string[] = []; if (d.exists) walk(d, `${dir}/`, out); return out.sort(); },
    diskSpace() { return {availableBytes: Paths.availableDiskSpace, totalBytes: Paths.totalDiskSpace}; },
  });
}
