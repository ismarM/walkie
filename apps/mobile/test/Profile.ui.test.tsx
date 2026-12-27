import React from 'react';
import {beforeEach, expect, jest, test} from '@jest/globals';
import {fireEvent, render, screen, waitFor} from '@testing-library/react-native';
import {Linking} from 'react-native';
import {SafeAreaProvider} from 'react-native-safe-area-context';
import {buildProfile, emptyAnswers, homeRoutes, type HikerAnswers} from '@walkie/shared';
import {HikerProfileProvider} from '../src/profile/HikerProfileProvider';
import {ProfileScreen} from '../src/profile/ProfileScreen';
import {PRIVACY, SOURCES} from '../src/profile/about';
import {authStrings, deletionStrings, profileStrings} from '../src/strings';

const mockState = {user: null as unknown, busy: false, error: null as string | null, notice: null as string | null, clear: jest.fn(), saveName: jest.fn(), reset: jest.fn(), logout: jest.fn(), deleteAccount: jest.fn()};
const mockHike = {phase: 'none'};
jest.mock('../src/auth/AuthProvider', () => ({useAuth: () => mockState}));
jest.mock('../src/hike/HikeProvider', () => ({useOptionalHike: () => ({snapshot: mockHike})}));
const cloud = jest.requireMock<{fetchProfile: jest.Mock<(...args: unknown[]) => Promise<unknown>>; saveProfile: jest.Mock<(...args: unknown[]) => Promise<void>>}>('../src/profile/cloud');
const person = (...providers: string[]) => ({uid: 'alice', displayName: 'Ana Novak', email: 'ana@example.com', photoURL: null, providerData: providers.map(providerId => ({providerId}))});
const press = (name: string | RegExp) => fireEvent.press(screen.getByRole('button', {name}));
const onBrowseRemote = jest.fn();
async function mount(answers: Partial<HikerAnswers> = {}) {
  cloud.fetchProfile.mockResolvedValue({kind: 'found', data: buildProfile({...emptyAnswers(), ...answers}, 'completed', new Date('2026-12-06T10:00:00Z'))});
  const view = () => <SafeAreaProvider initialMetrics={{frame: {x: 0, y: 0, width: 390, height: 844}, insets: {top: 0, left: 0, right: 0, bottom: 34}}}><HikerProfileProvider uid="alice"><ProfileScreen onBrowseRemote={onBrowseRemote} /></HikerProfileProvider></SafeAreaProvider>;
  const result = await render(view());
  return {again: () => result.rerender(view())};
}
beforeEach(() => { jest.clearAllMocks(); Object.assign(mockState, {user: person('password'), busy: false, error: null, notice: null}); mockHike.phase = 'none'; });

test('AC9: the four answers with their values; a tap opens "Kako hodiš?" and "Shrani" stores them', async () => {
  await mount({pace: 'relaxed', preferredAreas: ['pohorje-kozjak']});
  await waitFor(() => screen.getByRole('button', {name: 'Tempo: Počasen'}));
  for (const name of ['Dolžina: Ni izbrano', 'Izkušnje: Ni izbrano', 'Območja: Pohorje in Kozjak']) expect(screen.getByRole('button', {name})).toBeTruthy();
  await press('Izkušnje: Ni izbrano');
  expect(screen.queryByRole('button', {name: 'Preskoči'})).toBeNull();
  await fireEvent.press(screen.getByRole('radio', {name: 'Izkušnje: Nekaj'}));
  await press('Shrani');
  await waitFor(() => screen.getByRole('button', {name: 'Izkušnje: Nekaj'}));
  expect(screen.queryByTestId('walking-style')).toBeNull();
  expect(cloud.saveProfile.mock.calls.at(-1)![1]).toMatchObject({onboarding: {status: 'completed'}, experience: 'regular', pace: 'relaxed', preferredAreas: ['pohorje-kozjak']});
});
test('AC9: closing "Kako hodiš?" changes nothing; without an answer the usual pace is shown', async () => {
  await mount();
  await press('Tempo: Običajen');
  await fireEvent.press(screen.getByRole('radio', {name: 'Tempo: Hiter'}));
  await press('Zapri');
  expect(screen.getByRole('button', {name: 'Tempo: Običajen'})).toBeTruthy();
  expect(cloud.saveProfile).not.toHaveBeenCalled();
});
test('AC9: answers that wait for a connection say so', async () => {
  cloud.saveProfile.mockRejectedValue(new Error('offline'));
  await mount();
  expect(screen.queryByText(profileStrings.pending)).toBeNull();
  await press('Tempo: Običajen'); await fireEvent.press(screen.getByRole('radio', {name: 'Tempo: Hiter'})); await press('Shrani');
  expect(await screen.findByText(profileStrings.pending)).toBeTruthy();
});
test('AC9: "Račun" changes the name and sends a password link, the link only for password accounts', async () => {
  await mount();
  await press('Račun: Ana Novak, ana@example.com');
  expect(screen.getByText('Prijava: e-pošta in geslo')).toBeTruthy();
  await fireEvent.changeText(screen.getByLabelText('Ime'), 'Ana N.');
  await press('Shrani ime'); expect(mockState.saveName).toHaveBeenCalledWith('Ana N.');
  await press('Pošlji povezavo za novo geslo'); expect(mockState.reset).toHaveBeenCalledWith('ana@example.com');
  await press('Zapri');
  mockState.user = {...person('google.com'), displayName: null};
  await press(/^Račun: /);
  expect(screen.getByText('Prijava: Google')).toBeTruthy();
  expect(screen.queryByRole('button', {name: 'Pošlji povezavo za novo geslo'})).toBeNull();
});
test('AC9: messages stay where they belong; sign-out and the gRPC screen still work', async () => {
  const view = await mount();
  await press('Poti s spleta'); expect(onBrowseRemote).toHaveBeenCalledTimes(1);
  await press('Odjava'); expect(mockState.logout).toHaveBeenCalledTimes(1);
  mockState.error = 'Povezava ni uspela.'; await view.again();
  expect(screen.getAllByRole('alert')).toHaveLength(1);
  mockState.clear.mockClear(); await press('Zasebnost'); expect(mockState.clear).toHaveBeenCalledTimes(1);
});
test('AC10: deleting asks for the password or for Google, whichever the account has', async () => {
  const view = await mount();
  await press('Izbriši račun');
  for (const item of deletionStrings.items) expect(screen.getByText(`• ${item}`)).toBeTruthy();
  expect(screen.queryByRole('button', {name: 'Potrdi z Googlom in izbriši'})).toBeNull();
  await fireEvent.changeText(screen.getByLabelText('Geslo'), 'secret-1');
  await fireEvent.press(screen.getAllByRole('button', {name: 'Izbriši račun'}).at(-1)!);
  expect(mockState.deleteAccount).toHaveBeenLastCalledWith({password: 'secret-1'});
  mockState.user = person('google.com'); await view.again();
  expect(screen.queryByLabelText('Geslo')).toBeNull();
  await press('Potrdi z Googlom in izbriši'); expect(mockState.deleteAccount).toHaveBeenLastCalledWith('google');
});
test.each(['running', 'paused', 'restorable'])('AC10: with a %s hike the user is asked to finish it first', async phase => {
  mockHike.phase = phase;
  await mount();
  await press('Izbriši račun');
  expect(screen.getByText(deletionStrings.hike)).toBeTruthy();
  expect(screen.queryByLabelText('Geslo')).toBeNull();
});
test('AC9: "Viri in licence" credits every photo with its author, licence and working links', async () => {
  const open = jest.spyOn(Linking, 'openURL').mockResolvedValueOnce(true as never).mockRejectedValueOnce(new Error('no browser'));
  await mount();
  await press('Viri in licence');
  for (const {photo} of homeRoutes) expect(screen.getByText(`${photo.title}, ${photo.author}`)).toBeTruthy();
  const licence = screen.getByRole('link', {name: /^CC BY-SA 3\.0/});
  await fireEvent.press(licence); expect(open).toHaveBeenCalledWith('https://creativecommons.org/licenses/by-sa/3.0/');
  await fireEvent.press(licence); expect(screen.getByText('Povezave ni mogoče odpreti.')).toBeTruthy();
  for (const {items} of SOURCES) for (const {links} of items) for (const {url} of links) expect(new URL(url).protocol).toBe('https:');
});
test('AC11: "Zasebnost" shows every paragraph, and none of the new texts uses a gendered form', async () => {
  await mount();
  await press('Zasebnost');
  for (const {title, lines} of PRIVACY) { expect(screen.getByRole('header', {name: title})).toBeTruthy(); for (const line of lines) expect(screen.getByText(line)).toBeTruthy(); }
  const texts = [authStrings, profileStrings, deletionStrings, PRIVACY].flatMap(function all(value: unknown): string[] {
    return typeof value === 'string' ? [value] : typeof value === 'function' ? [String((value as (...args: unknown[]) => unknown)(3))] : value && typeof value === 'object' ? Object.values(value).flatMap(all) : [];
  });
  expect(texts.length).toBeGreaterThan(80);
  // Participles and nouns that would address only men or only women ("si odprl", "boš prejel", "dobrodošel", "pohodnik").
  expect(texts.filter(text => /\b(si|boš|bi)\s+(\S+\s+)?\S+(l|la)\b|\S+(l|la)\s+(si|boš)\b|dobrodoš|pohodni[kc]|začetni[kc]|izkušen\b|\brad(a)?\b/i.test(text))).toEqual([]);
});
