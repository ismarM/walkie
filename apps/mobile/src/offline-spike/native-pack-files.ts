import { Directory, File, Paths } from 'expo-file-system';
import type { PackFiles } from './pack-downloader';

// Device adapter for the spike pack: Paths.document/walkie-spike-f8/<packId>/... (document directory so it survives until deleted).
// NOTE (F8-0 finding): expo-file-system exposes no "exclude from iCloud backup" API; the spike does NOT exclude the pack (risk R8).
const root = () => new Directory(Paths.document, 'walkie-spike-f8');
export const packDirectory = (packId: string) => new Directory(root(), packId);
const fileAt = (packId: string, path: string) => new File(packDirectory(packId), ...path.split('/'));
const ensureParent = (packId: string, path: string) => {
  const parts = path.split('/').slice(0, -1);
  let dir = packDirectory(packId);
  if (!dir.exists) dir.create({intermediates: true});
  for (const p of parts) { dir = new Directory(dir, p); if (!dir.exists) dir.create({intermediates: true}); }
};
export function nativePackFiles(packId: string): PackFiles & {readBase64(path: string): Promise<string | null>; readText(path: string): Promise<string | null>; remove(): void} {
  return {
    async exists(path) { return fileAt(packId, path).exists; },
    async size(path) { const f = fileAt(packId, path); return f.exists ? (f.size ?? 0) : 0; },
    // Temp file + move, so a kill mid-write can never leave a truncated tile that resume would trust.
    async write(path, bytes) {
      ensureParent(packId, path);
      const tmp = fileAt(packId, `${path}.tmp`); if (tmp.exists) tmp.delete(); tmp.create(); await tmp.write(bytes);
      await tmp.move(fileAt(packId, path), {overwrite: true});
    },
    async writeTextAtomic(path, text) {
      ensureParent(packId, path);
      const tmp = fileAt(packId, `${path}.tmp`); if (tmp.exists) tmp.delete(); tmp.create(); await tmp.write(text);
      await tmp.move(fileAt(packId, path), {overwrite: true});
    },
    async readBase64(path) { const f = fileAt(packId, path); return f.exists ? f.base64() : null; },
    async readText(path) { const f = fileAt(packId, path); return f.exists ? f.text() : null; },
    remove() { const d = packDirectory(packId); if (d.exists) d.delete(); },
  };
}
export const freeDiskBytes = () => Paths.availableDiskSpace;
