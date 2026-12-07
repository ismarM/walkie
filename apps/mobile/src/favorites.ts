// Versioned device-local catalogue IDs only: never plans, coordinates or accounts.
export interface FavoriteStorage {
  read(): Promise<string | null>;
  write(value: string): Promise<void>;
}

/** F6C: catalogue routes are identified by `osm-r<relation id>`. They stay saved even when the current catalogue no longer lists them. */
export const isCatalogueRouteId = (id: string) => /^osm-r\d{1,12}$/.test(id);
/** The editorial ids in their canonical order, then catalogue ids in saved order; anything else is dropped. */
function acceptable(ids: readonly string[], knownIds: readonly string[]) {
  return [...knownIds.filter(id => ids.includes(id)), ...ids.filter((id, i) => isCatalogueRouteId(id) && ids.indexOf(id) === i)];
}

export function decodeFavorites(raw: string | null, knownIds: readonly string[]): string[] {
  if (raw === null) return [];
  if (raw.length > 16384) throw new Error('Invalid favorites data');
  const value: unknown = JSON.parse(raw);
  if (!value || typeof value !== 'object' || !('version' in value) || value.version !== 1 ||
      !('ids' in value) || !Array.isArray(value.ids) || value.ids.length > 256 ||
      !value.ids.every((id: unknown) => typeof id === 'string')) throw new Error('Invalid favorites data');
  // Removed editorial entries are ignored; duplicate IDs cannot create duplicate cards.
  return acceptable(value.ids, knownIds);
}

export function encodeFavorites(ids: readonly string[], knownIds: readonly string[]) {
  return JSON.stringify({version: 1, ids: acceptable(ids, knownIds)});
}
