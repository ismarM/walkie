import { Directory, File, FileMode, Paths } from 'expo-file-system';

// F7-0 spike only. An append-only JSON-lines log in the app's document directory. It is written both by the foreground UI and by the
// background location task (which can run without any React tree), so it uses synchronous appends and shares no in-memory state.
// Nothing here is ever uploaded: the file stays on the device until the tester shares it explicitly or deletes it.
export type SpikeEvent = {
  /** Wall clock when the entry was written (ms since epoch). */
  t: number;
  /** One JS runtime per launch (also a headless relaunch by the OS): a new id after a kill proves the process was restarted. */
  launch: string;
  appState: string;
  kind: 'fix' | 'mark';
  /** Which mechanism delivered the fix. */
  src?: 'watch' | 'task';
  /** Fix timestamp from the OS (ms since epoch). */
  ts?: number;
  lat?: number; lon?: number; acc?: number | null; alt?: number | null; altAcc?: number | null; speed?: number | null;
  note?: string;
};

const file = () => new File(new Directory(Paths.document, 'walkie-spike'), 'f7-0-gps-log.jsonl');
const ensure = () => {
  const dir = new Directory(Paths.document, 'walkie-spike');
  if (!dir.exists) dir.create({intermediates: true});
  const f = file();
  if (!f.exists) f.create();
  return f;
};
export function appendEvent(event: SpikeEvent): void {
  try {
    const handle = ensure().open(FileMode.ReadWrite);
    handle.offset = handle.size ?? 0;
    handle.writeBytesSync(new TextEncoder().encode(JSON.stringify(event) + '\n'));
    handle.close();
  } catch { /* A logging failure must never break tracking. */ }
}
export const readLog = (): string => { const f = file(); return f.exists ? f.textSync() : ''; };
export const clearLog = (): void => { const f = file(); if (f.exists) f.delete(); };
