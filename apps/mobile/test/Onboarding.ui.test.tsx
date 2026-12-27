import React from 'react';
import { afterEach, beforeEach, expect, jest, test } from '@jest/globals';
import { act, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react-native';
import { Dimensions, Text } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { File, Paths } from 'expo-file-system';
import { buildProfile, emptyAnswers, type HikerAnswers, type HikerProfile, type SavedPlan } from '@walkie/shared';
import { HikerProfileProvider, LOADING_LIMIT_MS, useHikerProfile, type HikerProfileContextValue } from '../src/profile/HikerProfileProvider';
import { ProfileGate } from '../src/profile/ProfileGate';
import { WalkingStyleScreen } from '../src/profile/WalkingStyleScreen';
import { FavoritesProvider } from '../src/FavoritesProvider';
import { HomeScreen } from '../src/screens/HomeScreen';
import { scheduleFromSaved, usePlanSchedule, type PlanSeed } from '../src/plan-schedule';
import { useRouteDraft } from '../src/use-route-draft';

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
    <HikerProfileProvider key={uid} uid={uid}><ProfileGate>{children}</ProfileGate></HikerProfileProvider>
  </SafeAreaProvider>);
}
const answer = (name: string) => screen.getByRole('radio', {name}), area = (name: string) => screen.getByRole('checkbox', {name});
const press = (name: string) => fireEvent.press(screen.getByRole('button', {name}));
const onlyScreen = () => screen.getByTestId('walking-style');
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
  expect(screen.queryByTestId('walking-style')).toBeNull();
  expect(cloud.fetchProfile).toHaveBeenCalledWith('alice');
});

test('UI7 AC3: no record → "Kako hodiš?"; "Preskoči" saves a skipped record and opens the app', async () => {
  cloud.fetchProfile.mockResolvedValue({kind: 'missing'});
  await mountGate();
  expect(await screen.findByRole('header', {name: 'Kako hodiš?'})).toBeTruthy();
  expect(screen.queryByText('APP-READY')).toBeNull();
  await press('Preskoči');
  expect(await screen.findByText('APP-READY')).toBeTruthy();
  expect(lastSaved()).toMatchObject({onboarding: {status: 'skipped', version: 1}, homeRegion: null, preferredAreas: [], pace: null});
});

test('UI7 AC3/AC4: all four answers on one screen; "Končaj" saves them once and opens the app without a summary', async () => {
  cloud.fetchProfile.mockResolvedValue({kind: 'missing'});
  await mountGate();
  await waitFor(() => onlyScreen());
  // The pace that the app uses anyway is shown as chosen; nothing else is.
  expect(screen.getAllByRole('radio', {selected: true}).map(item => item.props.accessibilityLabel)).toEqual(['Tempo: Običajen']);
  expect(screen.getAllByRole('checkbox').map(item => item.props.accessibilityLabel)).toEqual(['Julijske Alpe', 'Kamniško-Savinjske Alpe', 'Pohorje in Kozjak']);
  await fireEvent.press(answer('Tempo: Hiter'));
  await fireEvent.press(answer('Dolžina pohoda: Krajši, do 2 h'));
  await fireEvent.press(answer('Izkušnje: Malo'));
  await fireEvent.press(area('Julijske Alpe')); await fireEvent.press(area('Pohorje in Kozjak'));
  expect(cloud.saveProfile).not.toHaveBeenCalled();
  const finish = screen.getByRole('button', {name: 'Končaj'});
  await act(async () => {finish.props.onClick({}); finish.props.onClick({});}); // a double tap
  expect(await screen.findByText('APP-READY')).toBeTruthy();
  expect(cloud.saveProfile).toHaveBeenCalledTimes(1);
  expect(lastSaved()).toMatchObject({onboarding: {status: 'completed'}, homeRegion: null, preferredAreas: ['julijske-alpe', 'pohorje-kozjak'],
    experience: 'beginner', pace: 'brisk', hikeLength: 'short'});
});

test('UI7 AC4: a second tap removes an answer; a removed pace is the usual one again', async () => {
  cloud.fetchProfile.mockResolvedValue({kind: 'missing'});
  await mountGate();
  await waitFor(() => onlyScreen());
  for (const name of ['Tempo: Počasen', 'Dolžina pohoda: Cel dan, nad 5 h', 'Izkušnje: Veliko']) {
    await fireEvent.press(answer(name)); expect(answer(name).props.accessibilityState).toMatchObject({selected: true});
    await fireEvent.press(answer(name)); expect(answer(name).props.accessibilityState).toMatchObject({selected: false});
  }
  expect(answer('Tempo: Običajen').props.accessibilityState).toMatchObject({selected: true});
  await fireEvent.press(area('Julijske Alpe')); await fireEvent.press(area('Julijske Alpe'));
  await press('Končaj');
  await screen.findByText('APP-READY');
  expect(lastSaved()).toMatchObject({preferredAreas: [], experience: null, pace: null, hikeLength: null});
});

test('UI7 AC3: skipping keeps the answers already given', async () => {
  cloud.fetchProfile.mockResolvedValue({kind: 'missing'});
  await mountGate();
  await waitFor(() => onlyScreen());
  await fireEvent.press(area('Pohorje in Kozjak'));
  await press('Preskoči');
  expect(await screen.findByText('APP-READY')).toBeTruthy();
  expect(lastSaved()).toMatchObject({onboarding: {status: 'skipped'}, preferredAreas: ['pohorje-kozjak']});
});

test('UI7 AC6: an area answered earlier stays until it is removed, and at most three can be chosen', async () => {
  const save = jest.fn<(...args: unknown[]) => Promise<void>>().mockResolvedValue(undefined);
  await render(<SafeAreaProvider initialMetrics={metrics}><WalkingStyleScreen initial={{...emptyAnswers(), preferredAreas: ['karavanke', 'severovzhod', 'julijske-alpe']}} onSave={save} onClose={jest.fn()} /></SafeAreaProvider>);
  expect(area('Pohorje in Kozjak').props.accessibilityState).toMatchObject({disabled: true});
  expect(screen.getByText('Izbereš lahko do 3 območja.')).toBeTruthy();
  await fireEvent.press(area('Karavanke'));
  // A wrong tap can be undone: the removed area stays on the screen.
  expect(area('Karavanke').props.accessibilityState).toMatchObject({checked: false, disabled: false});
  await fireEvent.press(area('Pohorje in Kozjak'));
  await press('Shrani');
  expect(save).toHaveBeenCalledWith(expect.objectContaining({preferredAreas: ['severovzhod', 'julijske-alpe', 'pohorje-kozjak']}), 'completed');
});

test('UI7 AC12: with large text or on a narrow screen the answers stand one below the other', async () => {
  const direction = () => screen.getAllByLabelText(/^Tempo: /)[0]!.parent!.props.style;
  const node = <SafeAreaProvider initialMetrics={metrics}><WalkingStyleScreen initial={emptyAnswers()} onSave={async () => {}} /></SafeAreaProvider>;
  const view = await render(node);
  expect(JSON.stringify(direction())).not.toContain('"column"');
  await act(async () => {Dimensions.set({window: {...originalWindow, width: 390, fontScale: 2}});});
  await view.rerender(node);
  expect(JSON.stringify(direction())).toContain('"column"');
});

test('F5P AC5 (E3): a read error never shows onboarding and never blocks the app', async () => {
  cloud.fetchProfile.mockRejectedValue(new Error('offline'));
  await mountGate();
  expect(await screen.findByText('APP-READY')).toBeTruthy();
  expect(ctx!.status).toBe('unknown');
  expect(screen.queryByTestId('walking-style')).toBeNull();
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
  expect(screen.queryByTestId('walking-style')).toBeNull();
});

test('F5P AC6 (E4): a failed save still opens the app; the device copy is pending and is retried', async () => {
  cloud.fetchProfile.mockResolvedValue({kind: 'missing'});
  cloud.saveProfile.mockRejectedValue(new Error('offline'));
  await mountGate();
  await fireEvent.press(await screen.findByRole('button', {name: 'Preskoči'}));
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
  await AsyncStorage.setItem('walkie-f5p:alice:profile', JSON.stringify({profile: profile({pace: 'brisk'}), pending: false}));
  cloud.fetchProfile.mockResolvedValue({kind: 'missing'});
  await mountGate('bob');
  expect(await screen.findByText('Kako hodiš?')).toBeTruthy();
  expect(answer('Tempo: Običajen').props.accessibilityState).toMatchObject({selected: true});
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
  await mountGate('alice', <><Probe /><FavoritesProvider><HomeScreen onOpen={jest.fn()} onOpenDiscover={jest.fn()} /></FavoritesProvider></>);
  await screen.findByText('APP-READY');
  await waitFor(() => expect(ctx!.status).toBe('ready'));
}

test('F5P AC12/AC13: Home features the best personal match and explains why', async () => {
  await mountHome({preferredAreas: ['julijske-alpe'], hikeLength: 'short'});
  await waitFor(() => expect(screen.getByRole('button', {name: 'Podrobnosti: Ojstrica'}).props.accessibilityValue.text).toMatch(/Predlagano: Tvoje območje: Julijske Alpe/));
  expect(screen.getByText('Tvoje območje: Julijske Alpe')).toBeTruthy();
  expect(screen.getAllByRole('button', {name: /^Podrobnosti:/})).toHaveLength(4);
});

test('F5P AC14: choices without matches fall back to general recommendations', async () => {
  await mountHome({preferredAreas: ['severovzhod']});
  expect(screen.getByText('Izpostavljena pot')).toBeTruthy();
  expect(screen.getAllByRole('button', {name: /^Podrobnosti:/})).toHaveLength(4);
  expect(screen.queryByText(/Tvoje območje|kot želiš/)).toBeNull();
});

test('UI7 AC5: a home region from an earlier version is read, changes nothing and is gone after the next save', async () => {
  cloud.fetchProfile.mockResolvedValue({kind: 'found', data: {...profile({pace: 'brisk'}), homeRegion: 'gorenjska'}});
  await mountGate();
  await screen.findByText('APP-READY');
  await waitFor(() => expect(ctx!.profile).toMatchObject({homeRegion: null, pace: 'brisk'}));
  await act(async () => {await ctx!.save(ctx!.answers, 'completed');});
  expect(lastSaved()).toMatchObject({homeRegion: null, pace: 'brisk'});
});

// ---------- planning seeds (D4) ----------

function wrapper(data: HikerProfile) {
  cloud.fetchProfile.mockResolvedValue({kind: 'found', data});
  return ({children}: {children: React.ReactNode}) => <HikerProfileProvider uid="alice">{children}</HikerProfileProvider>;
}

test('F5P AC9: a new plan starts with the profile pace and experience', async () => {
  const {result} = await renderHook(() => useRouteDraft(), {wrapper: wrapper(profile({pace: 'brisk', experience: 'beginner'}))});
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
