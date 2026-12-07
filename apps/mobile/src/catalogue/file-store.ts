import type { CatalogueStore } from '@walkie/shared';

// F6C C3: persists the catalogue client's cache as files. The file system is injected so the mapping is testable;
// `native-fs.ts` is the thin expo-file-system adapter. Keys are produced by the shared client (`manifest`, `index@<version>`,
// `route@<version>/<id>`, `detail-lru`, ...); anything else is refused so a key can never become a path.
export interface CatalogueFiles {
  read(name: string): Promise<string | null>;
  write(name: string, text: string): Promise<void>;
  remove(name: string): Promise<void>;
}

const KEY = /^[A-Za-z0-9@._-][A-Za-z0-9@._/-]{0,119}$/;
export const fileNameFor = (key: string): string => {
  if (!KEY.test(key) || key.includes('..')) throw new Error('Invalid catalogue cache key.');
  return key.replace(/\//g, '__') + '.json';
};

export function createFileCatalogueStore(files: CatalogueFiles): CatalogueStore {
  return {
    get: async key => files.read(fileNameFor(key)),
    set: async (key, value) => files.write(fileNameFor(key), value),
    remove: async key => files.remove(fileNameFor(key)),
  };
}
