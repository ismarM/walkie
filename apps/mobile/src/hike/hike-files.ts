import { Directory, File, FileMode, Paths } from 'expo-file-system';

/** The device-local file boundary of F7-3 (injected so the store and controller are testable). Nothing here ever leaves the device. */
export interface HikeFiles {
  read(name: string): Promise<string | null>;
  /** Atomic: the content is written to a temporary file and moved into place, so a crash never leaves half a record. */
  write(name: string, text: string): Promise<void>;
  /** Appends to the end of the file (created when missing). Not atomic: a torn last line is possible and readers must tolerate it. */
  append(name: string, text: string): Promise<void>;
  remove(name: string): Promise<void>;
  rename(from: string, to: string): Promise<void>;
  list(): Promise<string[]>;
}
// Document directory (not the OS-purgeable cache): a hike and its recorded track survive until the user deletes them.
const directory = () => new Directory(Paths.document, 'walkie-hikes');
const ensure = () => { const dir = directory(); if (!dir.exists) dir.create({intermediates: true}); return dir; };
export const nativeHikeFiles: HikeFiles = {
  async read(name) { const file = new File(directory(), name); return file.exists ? file.text() : null; },
  async write(name, text) {
    const dir = ensure();
    const tmp = new File(dir, `${name}.tmp`);
    if (tmp.exists) tmp.delete();
    tmp.create(); await tmp.write(text);
    await tmp.move(new File(dir, name), {overwrite: true});
  },
  async append(name, text) {
    const file = new File(ensure(), name);
    if (!file.exists) file.create();
    const handle = file.open(FileMode.ReadWrite);
    try { handle.offset = handle.size ?? 0; handle.writeBytesSync(new TextEncoder().encode(text)); } finally { handle.close(); }
  },
  async remove(name) { const file = new File(directory(), name); if (file.exists) file.delete(); },
  async rename(from, to) { const file = new File(directory(), from); if (file.exists) await file.move(new File(directory(), to), {overwrite: true}); },
  async list() { const dir = directory(); return dir.exists ? dir.list().filter((e): e is File => e instanceof File).map(f => f.name) : []; },
};
