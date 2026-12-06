/** Matching form of a name: NFD, no diacritics, lower case, punctuation collapsed. "Škrlatica" and "skrlatica" match. */
export function normalizeName(value: string): string {
  return value.normalize('NFD').replace(/\p{M}+/gu, '').replace(/đ/gi, 'd').toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}
export const tokensOf = (value: string) => normalizeName(value).split(' ').filter(Boolean);
