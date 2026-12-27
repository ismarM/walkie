export const errorCode = (error: unknown): string =>
  error && typeof error === 'object' && 'code' in error ? String(error.code) : error instanceof Error ? error.message : '';
const OFFLINE = 'Povezava ni uspela. Preveri internet in poskusi znova.';
export function authError(error: unknown): string {
  const messages: Record<string, string> = {
    'auth/configuration': 'Prijava še ni nastavljena. Preveri nastavitve Firebase.',
    'auth/invalid-email': 'Vnesi veljaven e-poštni naslov.',
    'auth/invalid-credential': 'E-pošta ali geslo ni pravilno.',
    'auth/email-already-in-use': 'Račun s tem naslovom že obstaja. Prijavi se ali ponastavi geslo.',
    'auth/weak-password': 'Izberi močnejše geslo z vsaj 8 znaki.',
    'auth/network-request-failed': OFFLINE,
    // Firestore, and our own limit on waiting for it, while an account is being deleted.
    unavailable: OFFLINE, 'cloud/timeout': OFFLINE,
    'auth/user-mismatch': 'To ni Googlov račun te prijave. Izberi pravega.',
    'auth/requires-recent-login': 'Potrditev je potekla. Vrni se v aplikacijo in začni znova.',
    'auth/user-token-expired': 'Prijava je potekla. Prijavi se še enkrat.',
    'auth/too-many-requests': 'Preveč poskusov. Počakaj in poskusi znova.',
    'auth/account-exists-with-different-credential': 'Račun že obstaja z drugim načinom prijave. Uporabi prvotni način prijave.',
    'auth/user-disabled': 'Ta račun je onemogočen. Obrni se na podporo.',
  };
  return messages[errorCode(error)] ?? 'Dejanje ni uspelo. Poskusi znova.';
}
export function validEmail(value: string) { return value.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value); }
export function validName(value: string) { return value.trim().length > 0 && value.trim().length <= 80; }
