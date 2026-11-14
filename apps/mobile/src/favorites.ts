// Versioned device-local catalogue IDs only: never plans, coordinates, accounts or AI content.
export interface FavoriteStorage {
  read(): Promise<string | null>;
  write(value: string): Promise<void>;
}

export function decodeFavorites(raw: string | null, knownIds: readonly string[]): string[] {
  if (raw === null) return [];
  if (raw.length > 16384) throw new Error('Invalid favorites data');
  const value: unknown = JSON.parse(raw);
  if (!value || typeof value !== 'object' || !('version' in value) || value.version !== 1 ||
      !('ids' in value) || !Array.isArray(value.ids) || value.ids.length > 256 ||
      !value.ids.every((id: unknown) => typeof id === 'string')) throw new Error('Invalid favorites data');
  // Removed catalogue entries are ignored; duplicate IDs cannot create duplicate cards.
  const ids = value.ids;
  return knownIds.filter(id => ids.includes(id));
}

export function encodeFavorites(ids: readonly string[], knownIds: readonly string[]) {
  return JSON.stringify({version: 1, ids: knownIds.filter(id => ids.includes(id))});
}
