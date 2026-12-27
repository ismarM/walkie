import { File, Paths } from 'expo-file-system';
import type { FavoriteStorage } from './favorites';

// Paths.document survives ordinary app restarts. Nothing is stored in cache or sent remotely.
export const favoriteStorage: FavoriteStorage = {
  async read() {
    const file = new File(Paths.document, 'walkie-favorites-v1.json');
    if (!file.exists) return null;
    if (file.size > 16384) throw new Error('Invalid favorites data');
    return file.text();
  },
  async write(value) {
    await new File(Paths.document, 'walkie-favorites-v1.json').write(value);
  },
};


export const accountFavoriteFile = (uid: string) => 'walkie-account-' + Array.from(uid).map(c => c.codePointAt(0)!.toString(16)).join('-') + '-favorites-v1.json';
// Legacy device favorites remain untouched and are never adopted by a signed-in user.
export function accountFavoriteStorage(uid: string): FavoriteStorage {
  const filename = accountFavoriteFile(uid);
  return {
    async read() {
      const file = new File(Paths.document, filename);
      if (!file.exists) return null;
      if (file.size > 16384) throw new Error('Invalid favorites data');
      return file.text();
    },
    async write(value) {await new File(Paths.document, filename).write(value);},
  };
}
