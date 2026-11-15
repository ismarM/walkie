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
