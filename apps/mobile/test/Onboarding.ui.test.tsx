import React from 'react';
import { afterEach, beforeEach, expect, jest, test } from '@jest/globals';
import { act, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react-native';
import { Alert, Dimensions, Text } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { File, Paths } from 'expo-file-system';
import { buildProfile, emptyAnswers, type HikerAnswers, type HikerProfile, type SavedPlan } from '@walkie/shared';
import { HikerProfileProvider, LOADING_LIMIT_MS, useHikerProfile, type HikerProfileContextValue } from '../src/profile/HikerProfileProvider';
import { ProfileGate } from '../src/profile/ProfileGate';
import { HikerProfileCard } from '../src/profile/HikerProfileCard';
import { FavoritesProvider } from '../src/FavoritesProvider';
import { HomeScreen } from '../src/screens/HomeScreen';
import { scheduleFromSaved, usePlanSchedule, type PlanSeed } from '../src/plan-schedule';
import { usePlanningSession } from '../src/use-planning-session';

jest.mock('../src/auth/AuthProvider', () => ({useAuth: () => ({user: null, busy: false})}));
const cloud = jest.requireMock<{fetchProfile: jest.Mock<(...args: unknown[]) => Promise<unknown>>; saveProfile: jest.Mock<(...args: unknown[]) => Promise<void>>}>('../src/profile/cloud');

const metrics = {frame: {x: 0, y: 0, width: 390, height: 844}, insets: {top: 47, bottom: 34, left: 0, right: 0}};
const originalWindow = {...Dimensions.get('window')};
const NOW = new Date('2026-12-06T10:00:00.000Z');
const profile = (answers: Partial<HikerAnswers> = {}, status: 'completed' | 'skipped' = 'completed', at = NOW): HikerProfile =>
  buildProfile({...emptyAnswers(), ...answers}, status, at);
let ctx: HikerProfileContextValue | null = null;
function Probe() { ctx = useHikerProfile(); return <Text>APP-READY</Text>; }
async function mountGate(uid = 'alice', children: React.ReactNode = <Probe />) {
  return render(<SafeAreaProvider initialMetrics={metrics}>
    <HikerProfileProvider key={uid} uid={uid}><ProfileGate displayName="Ana Novak">{children}</ProfileGate></HikerProfileProvider>
  </SafeAreaProvider>);
}
const press = (id: string) => fireEvent.press(screen.getByTestId(id));
const lastSaved = () => cloud.saveProfile.mock.calls.at(-1)?.[1] as HikerProfile;

beforeEach(() => {
  ctx = null;
  Dimensions.set({window: {...originalWindow, width: 390, fontScale: 1}});
  const file = new File(Paths.document, 'walkie-favorites-v1.json'); if (file.exists) file.delete();
});
afterEach(() => {Dimensions.set({window: originalWindow}); jest.restoreAllMocks(); jest.useRealTimers();});

test('F5P AC1/AC4: an account with a record goes straight to the app; onboarding is not shown', async () => {
  await mountGate();
  expect(await screen.findByText('APP-READY')).toBeTruthy();
  expect(screen.queryByText('Začniva')).toBeNull();
  expect(cloud.fetchProfile).toHaveBeenCalledWith('alice');
});

test('F5P AC1/AC2: no record → welcome; "Preskoči za zdaj" saves a skipped record and opens the app', async () => {
  cloud.fetchProfile.mockResolvedValue({kind: 'missing'});
  await mountGate();
  expect(await screen.findByText('Živjo, Ana!')).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', {name: 'Preskoči za zdaj'}));
  expect(await screen.findByText('APP-READY')).toBeTruthy();
  expect(lastSaved()).toMatchObject({onboarding: {status: 'skipped', version: 1}, homeRegion: null, preferredAreas: [], pace: null});
});

test('F5P AC2/AC3: full flow with back navigation, abroad answer, area cap, then Done with real suggestions', async () => {
  cloud.fetchProfile.mockResolvedValue({kind: 'missing'});
  await mountGate();
  await fireEvent.press(await screen.findByRole('button', {name: 'Začniva'}));
  expect(screen.getByTestId('onboarding-home')).toBeTruthy();
  expect(screen.getByRole('progressbar', {name: 'Vprašanje 1 od 4'})).toBeTruthy();
  // An empty answer is valid: the primary button says so instead of blocking.
  expect(screen.getByRole('button', {name: 'Raje ne povem'})).toBeTruthy();
  await press('region-outside');
  expect(screen.getByTestId('region-outside').props.accessibilityState).toMatchObject({selected: true});
  await press('region-gorenjska');
  expect(screen.getByTestId('region-outside').props.accessibilityState).toMatchObject({selected: false});
  await press('onboarding-primary');
  expect(screen.getByTestId('onboarding-areas')).toBeTruthy();
  expect(screen.getByRole('button', {name: 'Kjerkoli mi je prav'})).toBeTruthy();
  for (const area of ['julijske-alpe', 'karavanke', 'pohorje-kozjak']) await press(`area-${area}`);
  expect(screen.getByText('Izbrano 3 / 3')).toBeTruthy();
  expect(screen.getByTestId('area-severovzhod').props.accessibilityState).toMatchObject({disabled: true});
  await press('area-karavanke');
  expect(screen.getByTestId('area-severovzhod').props.accessibilityState).toMatchObject({disabled: false});
  await press('onboarding-primary');
  // Back keeps earlier answers.
  await fireEvent.press(screen.getByRole('button', {name: 'Nazaj'}));
  expect(screen.getByText('Izbrano 2 / 3')).toBeTruthy();
  await press('onboarding-primary');
  await press('experience-beginner');
  await press('onboarding-primary');
  await press('pace-brisk');
  await press('length-short');
  expect(cloud.saveProfile).not.toHaveBeenCalled();
  await fireEvent.press(screen.getByRole('button', {name: 'Končaj'}));
  expect(await screen.findByTestId('onboarding-done')).toBeTruthy();
  expect(lastSaved()).toMatchObject({onboarding: {status: 'completed'}, homeRegion: 'gorenjska', preferredAreas: ['julijske-alpe', 'pohorje-kozjak'],
    experience: 'beginner', pace: 'brisk', hikeLength: 'short'});
  // Done previews real catalogue routes with sourced reasons; the app stays hidden until the user leaves Done.
  expect(screen.getByText('Ojstrica')).toBeTruthy();
  expect(screen.getByText(/Rad hodiš tod: Julijske Alpe/)).toBeTruthy();
  expect(screen.queryByText('APP-READY')).toBeNull();
  await fireEvent.press(screen.getByRole('button', {name: 'Odpri Walkie'}));
  expect(await screen.findByText('APP-READY')).toBeTruthy();
});

test('F5P: skipping midway keeps the answers already given', async () => {
  cloud.fetchProfile.mockResolvedValue({kind: 'missing'});
  await mountGate();
  await fireEvent.press(await screen.findByRole('button', {name: 'Začniva'}));
  await press('region-podravska');
  await press('onboarding-primary');
  await fireEvent.press(screen.getByRole('button', {name: 'Preskoči vse'}));
  expect(await screen.findByText('APP-READY')).toBeTruthy();
  expect(lastSaved()).toMatchObject({onboarding: {status: 'skipped'}, homeRegion: 'podravska', preferredAreas: []});
});

test('F5P AC5 (E3): a read error never shows onboarding and never blocks the app', async () => {
  cloud.fetchProfile.mockRejectedValue(new Error('offline'));
  await mountGate();
  expect(await screen.findByText('APP-READY')).toBeTruthy();
  expect(ctx!.status).toBe('unknown');
  expect(screen.queryByText('Začniva')).toBeNull();
  expect(cloud.saveProfile).not.toHaveBeenCalled();
});

test('F5P AC5: a hanging read opens the app after the loading limit, and a late "missing" does not pop onboarding', async () => {
  jest.useFakeTimers();
  let answer: (value: unknown) => void = () => {};
  cloud.fetchProfile.mockImplementation(() => new Promise(resolve => {answer = resolve;}));
  await mountGate();
  expect(screen.getByText('Pripravljamo tvojo pot …')).toBeTruthy();
  await act(async () => {jest.advanceTimersByTime(LOADING_LIMIT_MS + 10);});
  expect(screen.getByText('APP-READY')).toBeTruthy();
  await act(async () => {answer({kind: 'missing'});});
  expect(screen.getByText('APP-READY')).toBeTruthy();
  expect(screen.queryByText('Začniva')).toBeNull();
});

test('F5P AC6 (E4): a failed save still opens the app; the device copy is pending and is retried', async () => {
  cloud.fetchProfile.mockResolvedValue({kind: 'missing'});
  cloud.saveProfile.mockRejectedValue(new Error('offline'));
  await mountGate();
  await fireEvent.press(await screen.findByRole('button', {name: 'Preskoči za zdaj'}));
  expect(await screen.findByText('APP-READY')).toBeTruthy();
  await waitFor(() => expect(ctx!.pending).toBe(true));
  const stored = JSON.parse((await AsyncStorage.getItem('walkie-f5p:alice:profile'))!);
  expect(stored).toMatchObject({pending: true, profile: {onboarding: {status: 'skipped'}}});
  cloud.saveProfile.mockResolvedValue(undefined);
  cloud.fetchProfile.mockResolvedValue({kind: 'found', data: stored.profile});
  await act(async () => {ctx!.retry();});
  await waitFor(() => expect(ctx!.pending).toBe(false));
  expect(cloud.saveProfile).toHaveBeenCalledTimes(2); // the failed attempt, then the successful retry
});

test('F5P: the device copy is used immediately (offline launch) and a newer remote copy replaces it', async () => {
  const local = profile({pace: 'relaxed'}, 'completed', new Date('2026-12-01T00:00:00Z'));
  await AsyncStorage.setItem('walkie-f5p:alice:profile', JSON.stringify({profile: local, pending: false}));
  const remote = profile({pace: 'brisk'}, 'completed', new Date('2026-12-05T00:00:00Z'));
  cloud.fetchProfile.mockResolvedValue({kind: 'found', data: remote});
  await mountGate();
  expect(await screen.findByText('APP-READY')).toBeTruthy();
  await waitFor(() => expect(ctx!.profile?.pace).toBe('brisk'));
});

test('F5P AC17: profiles and caches are isolated per account', async () => {
  await AsyncStorage.setItem('walkie-f5p:alice:profile', JSON.stringify({profile: profile({homeRegion: 'gorenjska'}), pending: false}));
  cloud.fetchProfile.mockResolvedValue({kind: 'missing'});
  await mountGate('bob');
  expect(await screen.findByText('Živjo, Ana!')).toBeTruthy();
  expect(cloud.fetchProfile).toHaveBeenLastCalledWith('bob');
});

test('F5P E8: an invalid remote document never crashes and counts as an existing record', async () => {
  cloud.fetchProfile.mockResolvedValue({kind: 'found', data: {homeRegion: 'mars', pace: 'warp'}});
  await mountGate();
  expect(await screen.findByText('APP-READY')).toBeTruthy();
  expect(ctx!.profile).toMatchObject({homeRegion: null, pace: null, onboarding: {status: 'skipped'}});
  expect(cloud.saveProfile).not.toHaveBeenCalled();
});

async function mountHome(answers: Partial<HikerAnswers> | null) {
  cloud.fetchProfile.mockResolvedValue({kind: 'found', data: answers ? profile(answers) : profile({}, 'skipped')});
  await mountGate('alice', <><Probe /><FavoritesProvider><HomeScreen onSelect={jest.fn()} /></FavoritesProvider></>);
  await screen.findByText('APP-READY');
  await waitFor(() => expect(ctx!.status).toBe('ready'));
}

test('F5P AC12/AC13: Home features the best personal match and explains why', async () => {
  await mountHome({homeRegion: 'gorenjska', preferredAreas: ['julijske-alpe'], hikeLength: 'short'});
  // Featured first (it is also listed in the Gorenjska section, without a reason line).
  await waitFor(() => expect(screen.getAllByRole('button', {name: 'Podrobnosti: Ojstrica'})[0]!.props.accessibilityValue.text).toMatch(/Predlagano: Rad hodiš tod: Julijske Alpe/));
  expect(screen.getAllByRole('button', {name: 'Podrobnosti: Ojstrica'})).toHaveLength(2);
  expect(screen.getByText('Rad hodiš tod: Julijske Alpe')).toBeTruthy();
  expect(screen.getByRole('header', {name: 'V tvoji regiji · Gorenjska'})).toBeTruthy();
  expect(screen.getAllByRole('button', {name: /^Podrobnosti:/}).length).toBeGreaterThanOrEqual(4);
  expect(screen.queryByTestId('personalize-entry')).toBeNull();
});

test('F5P AC14: a region without routes and choices without matches fall back to general recommendations', async () => {
  await mountHome({homeRegion: 'pomurska'});
  expect(await screen.findByTestId('region-fallback')).toBeTruthy();
  expect(screen.getByRole('header', {name: 'Okolica Maribora'})).toBeTruthy();
  expect(screen.getByTestId('general-suggestions')).toBeTruthy();
  expect(screen.getByText('Izpostavljena pot')).toBeTruthy();
});

test('F5P: after skipping, Home offers a quiet entry that opens the questions without saving on close', async () => {
  await mountHome(null);
  await fireEvent.press(await screen.findByTestId('personalize-entry'));
  expect(await screen.findByTestId('onboarding-home')).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', {name: 'Zapri brez shranjevanja'}));
  await waitFor(() => expect(screen.queryByTestId('onboarding-home')).toBeNull());
  expect(cloud.saveProfile).not.toHaveBeenCalled();
});

test('F5P AC7: Profile edits one answer at a time and reset keeps the record', async () => {
  cloud.fetchProfile.mockResolvedValue({kind: 'found', data: profile({pace: 'relaxed', experience: 'regular'})});
  await mountGate('alice', <><Probe /><HikerProfileCard /></>);
  await fireEvent.press(await screen.findByRole('button', {name: 'Običajni tempo: Počasen · približno +25 % časa'}));
  expect(await screen.findByTestId('onboarding-rhythm')).toBeTruthy();
  await press('pace-brisk');
  await fireEvent.press(screen.getByRole('button', {name: 'Shrani'}));
  await waitFor(() => expect(lastSaved()).toMatchObject({pace: 'brisk', experience: 'regular', onboarding: {status: 'completed'}}));
  expect(await screen.findByRole('button', {name: 'Običajni tempo: Hiter · približno −15 % časa'})).toBeTruthy();
  jest.spyOn(Alert, 'alert').mockImplementation((_title, _message, buttons) => {buttons?.[1]?.onPress?.();});
  await fireEvent.press(screen.getByRole('button', {name: 'Ponastavi personalizacijo'}));
  await waitFor(() => expect(lastSaved()).toMatchObject({pace: null, experience: null, onboarding: {status: 'completed'}}));
  expect(screen.getByRole('button', {name: 'Odgovori na uvodna vprašanja'})).toBeTruthy();
});

// ---------- planning seeds (D4) ----------

function wrapper(data: HikerProfile) {
  cloud.fetchProfile.mockResolvedValue({kind: 'found', data});
  return ({children}: {children: React.ReactNode}) => <HikerProfileProvider uid="alice">{children}</HikerProfileProvider>;
}

test('F5P AC9: a new plan starts with the profile pace and experience', async () => {
  const {result} = await renderHook(() => usePlanningSession(), {wrapper: wrapper(profile({pace: 'brisk', experience: 'beginner'}))});
  await waitFor(() => expect(result.current.schedule.state.pace).toBe('brisk'));
  expect(result.current.schedule.state.preferences.experience).toBe('beginner');
});

test('F5P AC10/AC11: saved plans keep their own pace; a touched session ignores later profile edits', async () => {
  const saved = {departureDateTime: null, results: {}, pace: undefined} as unknown as SavedPlan;
  expect(scheduleFromSaved(saved, 'beginner')).toMatchObject({pace: null, preferences: {experience: 'beginner'}});
  expect(scheduleFromSaved({...saved, pace: 'relaxed'} as SavedPlan).pace).toBe('relaxed');
  const hook = await renderHook(({seed}: {seed: PlanSeed}) => usePlanSchedule(seed), {initialProps: {seed: {pace: 'brisk', experience: null} as PlanSeed}});
  expect(hook.result.current.state.pace).toBe('brisk');
  // Untouched new state follows the profile.
  await hook.rerender({seed: {pace: 'relaxed', experience: null}});
  expect(hook.result.current.state.pace).toBe('relaxed');
  // A restored saved plan (or any user change) never follows.
  await act(async () => {hook.result.current.restore(scheduleFromSaved({...saved, pace: 'standard'} as SavedPlan));});
  await hook.rerender({seed: {pace: 'brisk', experience: null}});
  expect(hook.result.current.state.pace).toBe('standard');
  // A fresh selection uses the latest profile pace.
  await act(async () => {hook.result.current.reset();});
  expect(hook.result.current.state.pace).toBe('brisk');
});
