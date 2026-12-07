import { Directory, File, Paths } from 'expo-file-system';
import type { CatalogueFiles } from './file-store';

// The catalogue is public, re-downloadable data. It lives in the document directory (not the OS-purgeable cache) so an
// opened route keeps working offline for as long as the app is installed.
const directory = () => new Directory(Paths.document, 'walkie-catalogue');
export const nativeCatalogueFiles: CatalogueFiles = {
  async read(name) {
    const file = new File(directory(), name);
    return file.exists ? file.text() : null;
  },
  async write(name, text) {
    const dir = directory();
    if (!dir.exists) dir.create({intermediates: true});
    const file = new File(dir, name);
    if (!file.exists) file.create();
    await file.write(text);
  },
  async remove(name) {
    const file = new File(directory(), name);
    if (file.exists) file.delete();
  },
};
