import {jest, test, expect, beforeEach} from '@jest/globals';
import {renderHook, act, waitFor} from '@testing-library/react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {File, Paths} from 'expo-file-system';
import {AuthProvider, useAuth} from '../src/auth/AuthProvider';
import {accountFavoriteFile} from '../src/favorite-storage';
import {nativeHikeFiles} from '../src/hike/hike-files';

// UI7 §6 with the real provider and the real local data; only Firebase and Google are replaced.
type Listener = (user: unknown) => void;
const mockSteps: string[] = [];
const mockAuth: {currentUser: any; listener: Listener} = {currentUser: null, listener: () => {}};
const mockFail: Record<string, unknown> = {};
const mockStep = async (name: string) => {mockSteps.push(name); if (mockFail[name]) throw mockFail[name];};
jest.mock('../src/auth/firebase', () => ({firebaseAuth: () => mockAuth}));
jest.mock('../src/use-route-preview', () => ({resetRoutePreviews: jest.fn()}));
jest.mock('firebase/auth', () => ({
  onAuthStateChanged: (_: unknown, next: Listener) => {mockAuth.listener = next; return () => {};},
  EmailAuthProvider: {credential: (email: string, password: string) => ({email, password})}, GoogleAuthProvider: {credential: (token: string) => ({token})},
  reauthenticateWithCredential: (_user: unknown, credential: unknown) => mockStep(`confirm ${JSON.stringify(credential)}`.slice(0, 7)),
  deleteUser: async () => {await mockStep('account'); mockAuth.currentUser = null; mockAuth.listener(null);},
  signOut: async () => {mockSteps.push('signOut'); mockAuth.currentUser = null; mockAuth.listener(null);},
}));
const mockGoogle = {result: {type: 'success', data: {idToken: 'token'}} as unknown};
jest.mock('@react-native-google-signin/google-signin', () => ({
  GoogleSignin: {configure: jest.fn(), hasPlayServices: jest.fn(async () => true), signIn: jest.fn(async () => mockGoogle.result), revokeAccess: jest.fn(async () => {mockSteps.push('revoke');}), signOut: jest.fn(async () => {})},
  isSuccessResponse: (value: {type: string}) => value.type === 'success', isErrorWithCode: () => false, statusCodes: {},
}));
const cloud = jest.requireMock<{deleteCloudData: jest.Mock<(uid: string) => Promise<void>>}>('../src/account/cloud-data');

const user = (uid: string, provider = 'password') => ({uid, email: `${uid}@example.com`, providerData: [{providerId: provider}]});
const keys = (uid: string) => [`walkie-f2:${uid}:plans`, `walkie-f2:${uid}:favorites`, `walkie-f2-import:${uid}`, `walkie-packing-v1:${uid}`, `walkie-f5p:${uid}:profile`];
const PENDING = 'walkie-delete-local';
const files = (uid: string) => [`hike-active-${uid}.unreadable-1.json`, `hike-active-${uid}.json.tmp`, `hike-finished-${uid}.hike-1.json`];
const favorites = (uid: string) => new File(Paths.document, accountFavoriteFile(uid));
async function fill(uid: string) {
  for (const key of keys(uid)) await AsyncStorage.setItem(key, '{}');
  for (const name of files(uid)) await nativeHikeFiles.write(name, '{}');
  await favorites(uid).write('{"version":1,"ids":[]}');
}
async function left(uid: string) {
  const stored = await AsyncStorage.getAllKeys(), names = await nativeHikeFiles.list();
  return [...keys(uid).filter(key => stored.includes(key)), ...files(uid).filter(name => names.includes(name)), ...(favorites(uid).exists ? ['favorites'] : [])];
}
const ALL = 9;
async function signedIn(account = user('alice')) {
  mockAuth.currentUser = account;
  const hook = await renderHook(() => useAuth(), {wrapper: AuthProvider});
  await act(async () => mockAuth.listener(account));
  return hook;
}
beforeEach(async () => {
  mockSteps.length = 0; for (const key of Object.keys(mockFail)) delete mockFail[key];
  cloud.deleteCloudData.mockReset(); cloud.deleteCloudData.mockImplementation(() => mockStep('cloud'));
  mockGoogle.result = {type: 'success', data: {idToken: 'token'}};
  process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID = 'web'; process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID = 'ios';
  for (const name of await nativeHikeFiles.list()) await nativeHikeFiles.remove(name);
  await fill('alice'); await fill('alice2');
});

test('AC10: identity, cloud, account, phone, in this order; another account keeps everything', async () => {
  await nativeHikeFiles.write('hike-bgsession.json', JSON.stringify({v: 1, uid: 'alice', hikeId: 'hike-1', startedAt: 1}));
  await nativeHikeFiles.write('hike-bgfixes-hike-1.jsonl', ''); await nativeHikeFiles.write('hike-bgfixes-other.jsonl', '');
  let duringAccount: string[] = [];
  cloud.deleteCloudData.mockImplementation(async uid => {expect(uid).toBe('alice'); duringAccount = await left('alice'); await mockStep('cloud');});
  const hook = await signedIn();
  await act(async () => hook.result.current.deleteAccount({password: 'secret-1'}));
  expect(mockSteps).toEqual(['confirm', 'cloud', 'account']);
  expect(duringAccount).toHaveLength(ALL); // nothing on the phone goes before the account
  expect(await left('alice')).toEqual([]);
  expect(await left('alice2')).toHaveLength(ALL);
  const names = await nativeHikeFiles.list();
  expect(names).not.toContain('hike-bgsession.json'); expect(names).not.toContain('hike-bgfixes-hike-1.jsonl'); expect(names).toContain('hike-bgfixes-other.jsonl');
  expect(hook.result.current).toMatchObject({user: null, deletion: null, notice: 'Račun je izbrisan.', error: null, busy: false});
  expect(await AsyncStorage.getItem(PENDING)).toBeNull();
});
test('AC10: a wrong or missing password deletes nothing and keeps the app open', async () => {
  const hook = await signedIn();
  await act(async () => hook.result.current.deleteAccount({password: ''}));
  expect(hook.result.current.error).toBe('Vnesi geslo.'); expect(mockSteps).toEqual([]);
  mockFail.confirm = {code: 'auth/invalid-credential'};
  await act(async () => hook.result.current.deleteAccount({password: 'wrong'}));
  expect(hook.result.current).toMatchObject({error: 'Geslo ni pravilno.', deletion: null});
  expect(mockSteps).toEqual(['confirm']); expect(await left('alice')).toHaveLength(ALL);
});
test('AC10: Google confirms with its own window; closing it changes nothing, and access is revoked at the end', async () => {
  const hook = await signedIn(user('alice', 'google.com'));
  mockGoogle.result = {type: 'cancelled', data: null};
  await act(async () => hook.result.current.deleteAccount('google'));
  expect(mockSteps).toEqual([]); expect(hook.result.current).toMatchObject({deletion: null, error: null});
  mockGoogle.result = {type: 'success', data: {idToken: 'token'}};
  await act(async () => hook.result.current.deleteAccount('google'));
  expect(mockSteps).toEqual(['confirm', 'cloud', 'account', 'revoke']);
  expect(await left('alice')).toEqual([]);
});
test('AC10: a failure in the cloud keeps the account and the phone; the same button continues', async () => {
  const hook = await signedIn();
  mockFail.cloud = {code: 'unavailable'};
  await act(async () => hook.result.current.deleteAccount({password: 'secret-1'}));
  expect(hook.result.current.deletion).toMatchObject({state: 'failed', message: 'Povezava ni uspela. Preveri internet in poskusi znova.'});
  expect(mockSteps).toEqual(['confirm', 'cloud']); expect(await left('alice')).toHaveLength(ALL);
  delete mockFail.cloud;
  await act(async () => hook.result.current.retryDeletion());
  expect(mockSteps).toEqual(['confirm', 'cloud', 'cloud', 'account']); // no second password
  expect(hook.result.current).toMatchObject({deletion: null, notice: 'Račun je izbrisan.'});
  expect(await left('alice')).toEqual([]);
});
test('AC10: back in the app after a failure, a later sign-out deletes nothing', async () => {
  const hook = await signedIn();
  mockFail.account = {code: 'auth/network-request-failed'};
  await act(async () => hook.result.current.deleteAccount({password: 'secret-1'}));
  expect(await AsyncStorage.getItem(PENDING)).toBe('alice');
  await act(async () => hook.result.current.leaveDeletion());
  expect(hook.result.current).toMatchObject({deletion: null, user: {uid: 'alice'}});
  await act(async () => hook.result.current.logout());
  expect(hook.result.current.user).toBeNull();
  expect(await left('alice')).toHaveLength(ALL);
});
test('AC10: the answer was lost but the account is gone: the next attempt finishes the work', async () => {
  const hook = await signedIn();
  mockFail.account = {code: 'auth/network-request-failed'};
  await act(async () => hook.result.current.deleteAccount({password: 'secret-1'}));
  mockFail.account = {code: 'auth/user-not-found'};
  await act(async () => hook.result.current.retryDeletion());
  expect(hook.result.current).toMatchObject({user: null, deletion: null, notice: 'Račun je izbrisan.'});
  expect(await left('alice')).toEqual([]);
});
test('AC10: the sign-in expired meanwhile: the user is asked to sign in, and nothing on the phone is lost', async () => {
  const hook = await signedIn();
  mockFail.account = {code: 'auth/user-token-expired'};
  await act(async () => hook.result.current.deleteAccount({password: 'secret-1'}));
  await act(async () => {mockAuth.currentUser = null; mockAuth.listener(null);});
  await act(async () => hook.result.current.retryDeletion());
  expect(hook.result.current).toMatchObject({deletion: null, user: null, error: 'Prijava je potekla. Prijavi se še enkrat.'});
  expect(await left('alice')).toHaveLength(ALL);
});
test('AC10: the app was closed after the account was deleted: the next start clears the phone, for that account only', async () => {
  await AsyncStorage.setItem(PENDING, 'alice');
  const hook = await renderHook(() => useAuth(), {wrapper: AuthProvider});
  await act(async () => mockAuth.listener(null));
  await waitFor(async () => expect(await left('alice')).toEqual([]));
  expect(await left('alice2')).toHaveLength(ALL); expect(await AsyncStorage.getItem(PENDING)).toBeNull();
  expect(hook.result.current.user).toBeNull();
});
test('AC10: the app was closed before the account was deleted: signed in again, everything stays', async () => {
  await AsyncStorage.setItem(PENDING, 'alice');
  await signedIn();
  await waitFor(async () => expect(await AsyncStorage.getItem(PENDING)).toBeNull());
  expect(await left('alice')).toHaveLength(ALL);
});
