import React from 'react';
import { afterEach, beforeEach, expect, jest, test } from '@jest/globals';
import { act, fireEvent, render, screen, within } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { PreparationClientError } from '../src/preparation-api';
import { requestForecast } from '../src/api';
import { PreparationScreen, type PreparationScreenProps } from '../src/preparation/PreparationScreen';
import { normalizeClock, suggestedDay } from '../src/preparation/ScheduleSheet';
import { usePlanSchedule } from '../src/plan-schedule';
import { newRouteStrings } from '../src/strings';
import { colors } from '../src/theme';
import { choosePace, confirmSchedule, openSchedule, setDeparture, typeDeparture } from './preparation-actions';
import { forecastFixture, LJ, routeSnapshot } from './preparation-fixtures';
import type { ForecastResponse, SelectedRouteSnapshot } from '@walkie/shared';

jest.mock('../src/api', () => ({
  requestForecast: jest.fn(),
}));
const forecast = jest.mocked(requestForecast);
const NOW = new Date('2027-07-09T10:20:00.000Z');

let route: SelectedRouteSnapshot;
let sessionRef: ReturnType<typeof usePlanSchedule>;
const metrics = {frame: {x: 0, y: 0, width: 390, height: 844}, insets: {top: 47, left: 0, right: 0, bottom: 34}};
const saveActions = {setName: jest.fn(), save: jest.fn()};
const unsaved = {version: null, dirty: true, name: 'Testni pohod', canSave: true, busy: false, error: null, ...saveActions};
type Props = {snapshot: SelectedRouteSnapshot} & Partial<PreparationScreenProps>;
function Harness({snapshot, ...rest}: Props) {
  const schedule = usePlanSchedule(); sessionRef = schedule;
  const zones = schedule.state.zones;
  // Mirrors the app: a zone resolved by the forecast endpoint is merged into the snapshot.
  const merged = zones ? {...snapshot, waypoints: snapshot.waypoints.map((point, index) => ({...point, timeZone: point.timeZone ?? zones[index] ?? null}))} : snapshot;
  return <SafeAreaProvider initialMetrics={metrics}><PreparationScreen title="Testni pohod" route={merged} schedule={schedule} active onBack={() => {}} onStart={() => {}} save={unsaved} {...rest} /></SafeAreaProvider>;
}
async function mount(snapshot = routeSnapshot(), rest: Partial<PreparationScreenProps> = {}) {
  route = snapshot;
  const view = await render(<Harness snapshot={snapshot} {...rest} />);
  return view;
}
/** What a screen reader says for the schedule: "Odhod ob 8.00, prihod približno ob 9.30, trajanje približno 1 h 30 min". */
const headline = () => screen.getByTestId('schedule-headline').props.accessibilityLabel as string;
const row = (index: number) => screen.getByTestId(`weather-row-${index}`);
async function settle() { await act(async () => { jest.advanceTimersByTime(800); }); }

beforeEach(() => {
  jest.useFakeTimers({now: NOW});
  process.env.EXPO_PUBLIC_API_URL = 'https://test.trycloudflare.com';
  forecast.mockImplementation(async (_url, input) => forecastFixture(input));
});
afterEach(() => { jest.useRealTimers(); jest.clearAllMocks(); });

test('AC-UX1 without a departure: walking time only, one next action, no ETAs, no forecast request, base checklist with a reason why weather is missing', async () => {
  await mount();
  expect(screen.getByTestId('walking-time')).toHaveTextContent('Čas hoje: ≈ 1 h 30 min');   // 70 min walking + 20 min break
  expect(screen.getByText('hoja 1 h 10 min + odmori 20 min')).toBeTruthy();
  expect(screen.getAllByRole('button', {name: 'Izberi dan in uro'})).toHaveLength(1);
  expect(screen.queryByTestId('schedule-timeline')).toBeNull(); expect(screen.queryByTestId('schedule-headline')).toBeNull();
  expect(screen.queryByRole('button', {name: 'Osveži'})).toBeNull(); expect(screen.queryByRole('button', {name: 'Naloži napoved'})).toBeNull();
  expect(forecast).not.toHaveBeenCalled();
  expect(screen.getByTestId('checklist-note-NO_DEPARTURE')).toHaveTextContent(/Ura odhoda ni določena, zato oblačila po vremenu niso vključena/);
  expect(screen.getByRole('checkbox', {name: 'Vetrovka'})).toBeTruthy();
  expect(screen.queryByTestId('checklist-item-warm-layer')).toBeNull();      // no forecast → no weather item, nothing guessed
  expect(screen.queryByText(/\bAI\b|Mistral|ustvarjen z UI/)).toBeNull();
  expect(screen.queryByText(/[0-9a-f]{28}/)).toBeNull(); // fingerprints are never shown
});

test('AC-S1/AC-W1/AC-W2 departure → exact local timeline, hourly forecast follows, freshness is shown, one forecast request', async () => {
  await mount();
  await setDeparture();
  expect(headline()).toBe('Odhod ob 8.00, prihod približno ob 9.30, trajanje približno 1 h 30 min');
  expect(screen.getByText('Sobota, 10. 7. 2027')).toBeTruthy();
  const stop = within(row(1));
  expect(stop.getByText('8.40')).toBeTruthy();                            // arrival at the stop (40 min leg)
  expect(stop.getByText('Odmor 20 min, odhod ob 9.00')).toBeTruthy();
  expect(stop.getByText('Testna koča')).toBeTruthy();
  expect(forecast).not.toHaveBeenCalled();                               // debounced, never at once
  await settle();
  expect(forecast).toHaveBeenCalledTimes(1);
  const sent = forecast.mock.calls[0]![1];
  expect(sent.schedule).toEqual({departureDateTime: '2027-07-10T08:00:00+02:00', pace: null});
  expect(sent.route.fingerprint).toBe(route.fingerprint);
  expect(JSON.stringify(sent)).not.toContain('"coordinates"');
  for (const index of [0, 1, 2]) for (const value of ['8 °C', '30 %', '12 km/h']) expect(within(row(index)).getByText(value)).toBeTruthy();   // start, stop, finish
  expect(row(1).props.accessibilityLabel).toBe('Testna koča: prihod ob 8.40. Odmor 20 min, odhod ob 9.00. 8 °C, verjetnost dežja 30 %, veter 12 km/h');
  expect(screen.getByTestId('forecast-age')).toHaveTextContent('Open-Meteo ob 12.00');   // 10:00 UTC in the hike's own zone
  expect(screen.getByTestId('sunset')).toHaveTextContent('Sončni zahod na cilju ob 20.50');
  // F5R: the checklist follows the loaded forecast at once (8 °C, 30 % at every ETA).
  expect(screen.getByRole('checkbox', {name: 'Topla plast'})).toBeTruthy();
  expect(screen.getByRole('checkbox', {name: 'Nepremočljiva jakna'})).toBeTruthy();
  expect(screen.queryByTestId('checklist-note-NO_FORECAST')).toBeNull();
});

test('AC-W2 a forecast older than 180 minutes is flagged and can be refreshed explicitly; no silent refresh on open', async () => {
  await mount(); await setDeparture(); await settle();
  expect(screen.queryByText(/Napoved je starejša/)).toBeNull();
  await act(async () => { jest.setSystemTime(new Date('2027-07-09T13:05:00.000Z')); jest.advanceTimersByTime(31000); });
  expect(screen.getByText('Napoved je starejša. Osveži jo pred odhodom.')).toBeTruthy();
  expect(forecast).toHaveBeenCalledTimes(1);
  await fireEvent.press(screen.getByRole('button', {name: 'Osveži'}));
  expect(forecast).toHaveBeenCalledTimes(2);
});

test('AC-P1 pace presets change every time at once (no network for the schedule), each labelled approximate; forecast follows for the new times', async () => {
  await mount(); await setDeparture(); await settle();
  const sheet = await openSchedule();
  expect(sheet.getByRole('radio', {name: 'Običajen — po oceni poti'})).toBeSelected();
  expect(sheet.getByText('Približna prilagoditev ocene poti; ne temelji na tvoji izmerjeni hitrosti.')).toBeTruthy();
  await fireEvent.press(sheet.getByRole('radio', {name: 'Počasen — približno +25 % časa'}));
  expect(headline()).toMatch(/prihod približno ob 9\.30/);                // nothing changes before "Potrdi"
  await confirmSchedule();
  expect(headline()).toMatch(/^Odhod ob 8\.00, prihod približno ob 9\.47,/); // 70 min × 1.25 = 87.5 min + 20 min break → 09:47:30
  expect(forecast).toHaveBeenCalledTimes(1);
  await settle();
  expect(forecast).toHaveBeenCalledTimes(2);
  expect(forecast.mock.calls[1]![1].schedule.pace).toBe('relaxed');
  await choosePace(/^Hiter — približno −15 % časa$/);
  expect(headline()).toMatch(/^Odhod ob 8\.00, prihod približno ob 9\.19,/);
  await settle();
  expect(sessionRef.state.pace).toBe('brisk');
});

test('AC-T1 cross-timezone routes: every waypoint is shown in its own local time; the instant stays absolute', async () => {
  await mount(routeSnapshot({waypoints: routeSnapshot().waypoints.map((point, index) => ({...point, timeZone: index === 2 ? 'Atlantic/Canary' : LJ}))}));
  await setDeparture(); await settle();
  expect(within(row(2)).getByText('Cilj (Atlantic/Canary)')).toBeTruthy();
  expect(within(row(2)).getByText('8.30')).toBeTruthy();                           // 09:30 CEST == 08:30 WEST
  expect(headline()).toMatch(/^Odhod ob 8\.00, prihod približno ob 8\.30,/);
  expect((await openSchedule()).getByText('Vsi časi so v krajevnem času pohoda (Europe/Ljubljana).')).toBeTruthy();
});

test('AC-T3 DST: a nonexistent local time is rejected, an ambiguous one resolves to the earlier occurrence and says so', async () => {
  await mount();
  await setDeparture('2027-03-28', '02:30');
  expect(screen.getByText('Te ure zaradi preklopa ure ta dan ni. Izberi drugo uro.')).toBeTruthy();
  expect(screen.queryByTestId('schedule-timeline')).toBeNull(); expect(sessionRef.state.departureDateTime).toBeNull();
  await typeDeparture('2027-10-31', '2.30'); await confirmSchedule();
  expect(screen.queryByTestId('schedule-sheet')).toBeNull();
  expect(screen.getByText(/Ta ura se zaradi preklopa ure ponovi/)).toBeTruthy();
  expect(sessionRef.state.departureDateTime).toBe('2027-10-31T02:30:00+02:00');
  await setDeparture('2027-10-31', '25:99');
  expect(screen.getByText('Vnesi veljaven datum (LLLL-MM-DD) in uro, na primer 8.00.')).toBeTruthy();
  expect(sessionRef.state.departureDateTime).toBe('2027-10-31T02:30:00+02:00');   // the rejected entry changed nothing
});

test('AC-W5 deterministic warnings: after sunset first, available time, and the estimate explained in one tap', async () => {
  await mount(); await setDeparture('2027-07-10', '20.00'); await settle();     // finish 21:30, sunset 20:50
  expect(within(screen.getByTestId('schedule-warnings')).getByText('Prihod je predviden po sončnem zahodu.')).toBeTruthy();
  const sources = screen.getByRole('button', {name: 'Viri in omejitve'});
  expect(sources.props.accessibilityState.expanded).toBe(false);
  await fireEvent.press(sources);
  expect(screen.getByText(/Pri strmih ali zahtevnih poteh je lahko dejanski čas daljši/)).toBeTruthy();
  await fireEvent.changeText((await openSchedule()).getByLabelText('Razpoložljivi čas v minutah'), '60');
  await confirmSchedule();
  expect(screen.getByText('Predviden čas z odmori presega razpoložljivi čas.')).toBeTruthy(); // 90 min incl. break > 60
});

test('AC-W3 a changed break outdates the forecast: weather items leave the checklist with a note until the new forecast arrives', async () => {
  const view = await mount(); await setDeparture(); await settle();
  expect(screen.getByTestId('checklist-item-warm-layer')).toBeTruthy();
  const longer = routeSnapshot({stops: [{waypointIndex: 1, label: 'Testna koča', breakMinutes: 40, source: 'openstreetmap', category: 'mountain_hut'}]});
  await view.rerender(<Harness snapshot={longer} />);
  expect(screen.getByRole('button', {name: 'Prejšnja napoved (zastarela)'})).toBeTruthy();
  expect(headline()).toMatch(/^Odhod ob 8\.00, prihod približno ob 9\.50,/);
  expect(within(row(1)).queryByText('8 °C')).toBeNull();                 // old values never sit beside the new times
  expect(screen.queryByTestId('checklist-item-warm-layer')).toBeNull();
  expect(screen.getByTestId('checklist-note-NO_FORECAST')).toBeTruthy();
  await settle();
  expect(forecast).toHaveBeenCalledTimes(2);
  expect(screen.getByTestId('checklist-item-warm-layer')).toBeTruthy();
  expect(screen.queryByTestId('checklist-note-NO_FORECAST')).toBeNull();
});

test('F5R checklist: one list, every item explains itself, ticking counts progress; sources say no AI is used; no route text', async () => {
  await mount(); await setDeparture(); await settle();
  const list = within(screen.getByTestId('preparation-checklist'));
  expect(list.getByRole('checkbox', {name: 'Zemljevid'})).toBeTruthy();
  expect(list.getAllByRole('checkbox')).toHaveLength(8);
  expect(screen.getByTestId('packed-count')).toHaveTextContent('0/8'); // 7 base items + extra warm layer (8 °C)
  await fireEvent.press(list.getByRole('button', {name: 'Zakaj: Topla plast'}));
  expect(list.getByText('Dodatna topla plast (flis ali pulover)')).toBeTruthy();   // the full F5R wording
  expect(list.getByText('Najnižja napoved na poti: 8 °C (začetek, 08:00).')).toBeTruthy();
  await fireEvent.press(list.getByRole('button', {name: 'Zakaj: Nepremočljiva jakna'}));
  expect(list.getByText('Verjetnost padavin do 30 % (začetek, 08:00).')).toBeTruthy();
  await fireEvent.press(list.getByRole('button', {name: 'Zakaj: Voda: okoli 1 L'}));
  expect(list.getByText(/≈ 1 h 10 min hoje × 0,5 L na uro/)).toBeTruthy();
  await fireEvent.press(list.getByRole('checkbox', {name: 'Napolnjen telefon'}));
  expect(list.getByRole('checkbox', {name: 'Napolnjen telefon'})).toBeChecked();
  expect(screen.getByTestId('packed-count')).toHaveTextContent('1/8');
  expect(screen.getByTestId('packed-count').props.accessibilityLabel).toBe('Pripravljeno: 1 od 8');
  await fireEvent.press(screen.getByRole('button', {name: 'Viri in omejitve'}));
  expect(screen.getByText(/Umetna inteligenca se ne uporablja/)).toBeTruthy();
  expect(screen.getByText(/Seznam je sestavljen po stalnih, previdno nastavljenih pravilih/)).toBeTruthy();
  expect(screen.getByText(/To so smernice, ne varnostne zahteve ali zagotovilo/)).toBeTruthy();
  expect(screen.getByTestId('checklist-guidance')).toHaveTextContent('Previdni predlogi, ne zagotovilo varnosti.');
  expect(screen.queryByText(/Mistral|ustvarjen z UI|AI priporočila/)).toBeNull();
  expect(screen.queryByText(/ovinek|druga pot|alternativ/i)).toBeNull();
  expect(screen.queryByRole('radio', {name: 'Začetnik'})).toBeNull(); // experience does not change anything here
});

test('forecast failure keeps the timeline and inputs, shows a safe message and allows an explicit retry', async () => {
  forecast.mockRejectedValueOnce(new PreparationClientError('Napoved trenutno ni na voljo. Časi ostajajo prikazani; poskusi pozneje.'));
  await mount(); await setDeparture(); await settle();
  expect(screen.getByTestId('schedule-timeline')).toBeTruthy();
  expect(screen.getByRole('alert')).toHaveTextContent(/Napoved trenutno ni na voljo/);
  expect(headline()).toMatch(/^Odhod ob 8\.00, prihod približno ob 9\.30,/);
  await fireEvent.press(screen.getByRole('button', {name: 'Poskusi znova'}));
  expect(await screen.findByTestId('forecast-note')).toBeTruthy();
  expect(forecast).toHaveBeenCalledTimes(2);
});

test('older plans without a stored zone resolve it once, online, from the coordinates — never from the device', async () => {
  const nozones = routeSnapshot({waypoints: routeSnapshot().waypoints.map(point => ({...point, timeZone: null}))});
  await mount(nozones);
  await act(async () => { await Promise.resolve(); });
  expect(forecast).toHaveBeenCalledTimes(1);
  expect(forecast.mock.calls[0]![1].schedule).toEqual({departureDateTime: null, pace: null}); // zone resolution only
  expect(sessionRef.state.zones).toEqual([LJ, LJ, LJ]);
  expect(sessionRef.state.forecast).toBeNull();
  await setDeparture();
  expect(headline()).toMatch(/^Odhod ob 8\.00/);
});

test('zone resolution failure: explicit message, no schedule, no guessed zone, and an explicit retry', async () => {
  forecast.mockRejectedValueOnce(new PreparationClientError('Napoved trenutno ni na voljo. Časi ostajajo prikazani; poskusi pozneje.'));
  await mount(routeSnapshot({waypoints: routeSnapshot().waypoints.map(point => ({...point, timeZone: null}))}));
  await act(async () => { await Promise.resolve(); });
  expect(screen.getByText(/Časovni pas poti še ni znan/)).toBeTruthy();
  await setDeparture();
  expect(sessionRef.state.departureDateTime).toBeNull(); expect(screen.queryByTestId('schedule-timeline')).toBeNull();
  await fireEvent.press(within(screen.getByTestId('schedule-sheet')).getByRole('button', {name: 'Zapri'}));
  await fireEvent.press(screen.getByRole('button', {name: 'Poskusi znova'}));
  expect(sessionRef.state.zones).toEqual([LJ, LJ, LJ]); expect(screen.queryByText(/Časovni pas poti še ni znan/)).toBeNull();
});

test('GPX-like route without a timing model: no times or departure, explicit reason, nothing invented', async () => {
  const gpx = routeSnapshot({geometryOrigin: 'verified-gpx', matchStatus: 'verified',
    stats: {distanceMeters: 2400, elevationGainMeters: null, providerDurationSeconds: null, statsSource: 'gpx-geometry'},
    legs: [{distanceMeters: 1300, durationSeconds: null}, {distanceMeters: 1100, durationSeconds: null}]});
  await mount(gpx);
  expect(screen.getByText('Časa za to pot ne poznamo.')).toBeTruthy();
  expect(screen.getByText(/Za to pot ni ocene časa/)).toBeTruthy();
  expect(screen.queryByRole('button', {name: 'Izberi dan in uro'})).toBeNull();
  expect(screen.queryByTestId('schedule-timeline')).toBeNull(); expect(screen.queryByTestId('walking-time')).toBeNull();
  expect(screen.getByTestId('checklist-note-NO_TIMING')).toBeTruthy();
  expect(screen.getByTestId('checklist-note-NO_ELEVATION')).toBeTruthy();
  expect(screen.getByRole('checkbox', {name: 'Voda: okoli 1 L'})).toBeTruthy();
});

// --- UI2 -------------------------------------------------------------------------------------------------------------------
/** The usual answer with other values at one point. */
const withHour = (index: number, over: Partial<ForecastResponse['weather']['points'][number]>) => forecast.mockImplementation(async (_url, input) => {
  const answer = forecastFixture(input);
  return {...answer, weather: {...answer.weather, points: answer.weather.points.map(point => point.pointIndex === index ? {...point, ...over} : point)}} as ForecastResponse;
});
const color = (text: string, index: number) => StyleSheet.flatten(within(row(index)).getByText(text).props.style).color;

test('UI2 AC3: the sheet offers seven days, applies day, time, pace and available time together, and closing it changes nothing', async () => {
  await mount(undefined, {plannedDay: '2027-07-12'});
  let sheet = await openSchedule();
  expect(sheet.getByRole('radio', {name: 'Ponedeljek, 12. 7. 2027'})).toBeSelected();   // the day the plan already has
  for (const text of ['Danes', 'Jutri']) expect(sheet.getByText(text)).toBeTruthy();
  expect(sheet.getAllByRole('radio', {name: /\d{4}$/})).toHaveLength(7);
  expect(sheet.getByLabelText('Ura odhoda').props.value).toBe('8.00');
  const edit = async () => {
    await fireEvent.press(sheet.getByRole('radio', {name: 'Sobota, 10. 7. 2027'}));
    await fireEvent.changeText(sheet.getByLabelText('Ura odhoda'), '7.15');
    await fireEvent.press(sheet.getByRole('radio', {name: /^Počasen/}));
    await fireEvent.changeText(sheet.getByLabelText('Razpoložljivi čas v minutah'), '300');
  };
  const before = sessionRef.state;
  await edit();
  await fireEvent.press(sheet.getByRole('button', {name: 'Zapri'}));
  expect(screen.queryByTestId('schedule-sheet')).toBeNull(); expect(sessionRef.state).toBe(before);
  sheet = await openSchedule(); await edit();
  await fireEvent.changeText(sheet.getByLabelText('Razpoložljivi čas v minutah'), '0');
  await confirmSchedule();                                                  // one invalid field: nothing is applied
  expect(sheet.getByText('Vnesi celo število od 1 do 1.440 ali pusti prazno.')).toBeTruthy(); expect(sessionRef.state).toBe(before);
  await fireEvent.changeText(sheet.getByLabelText('Razpoložljivi čas v minutah'), '300');
  await confirmSchedule();
  expect(sessionRef.state).toMatchObject({departureDateTime: '2027-07-10T07:15:00+02:00', pace: 'relaxed', preferences: {availableMinutes: 300}});
  sheet = await openSchedule();
  await fireEvent.changeText(sheet.getByLabelText('Ura odhoda'), ''); await confirmSchedule();   // an empty time removes the departure
  expect(sessionRef.state.departureDateTime).toBeNull(); expect(screen.queryByTestId('schedule-headline')).toBeNull();
});
test('UI2 §3.3: a departure in the past is accepted with its warning and without weather, as in F5', async () => {
  forecast.mockImplementation(async (_url, input) => ({...forecastFixture(input), weather: {status: 'unavailable', reason: 'outside_horizon', points: [], daily: []}}));
  await mount(); await setDeparture('2027-07-01', '8.00'); await settle();
  expect(headline()).toMatch(/^Odhod ob 8\.00/);
  expect(screen.getByTestId('schedule-warnings')).toBeTruthy();
  expect(screen.getByText('Za pretekli datum ni napovedi.')).toBeTruthy(); expect(screen.queryByTestId('weather-warnings')).toBeNull();
  await setDeparture('2027-08-20', '8.00'); await settle();
  expect(screen.getByText('Napoved bo na voljo približno 6 dni pred pohodom.')).toBeTruthy();
});
test('UI2 §3.3: typed times and the suggested day', () => {
  for (const text of ['8', '8.00', '8:00', '08:00', ' 08.00 ']) expect(normalizeClock(text)).toBe('08:00');
  expect(normalizeClock('17.45')).toBe('17:45'); expect(normalizeClock('ob osmih')).toBe('ob osmih'); expect(normalizeClock('8.5')).toBe('8.5');
  const early = Date.parse('2027-07-09T05:00:00Z'), late = Date.parse('2027-07-09T10:00:00Z');   // 7.00 and 12.00 in Ljubljana
  expect(suggestedDay(null, LJ, early)).toBe('2027-07-09'); expect(suggestedDay(null, LJ, late)).toBe('2027-07-10');
  expect(suggestedDay('2027-07-20', LJ, late)).toBe('2027-07-20'); expect(suggestedDay('2027-07-01', LJ, late)).toBe('2027-07-10');
});

test('UI2 AC6: heavy rain and strong wind are amber with an icon, in the row, in its spoken sentence and on one warning card', async () => {
  withHour(1, {precipitationProbability: 65, windSpeedKmh: 55});
  await mount(); await setDeparture(); await settle();
  const card = within(screen.getByTestId('weather-warnings'));
  expect(card.getByText('Možen dež okoli 8.40 (65 %)')).toBeTruthy();
  expect(card.getByText('Močan veter na točki Testna koča (55 km/h)')).toBeTruthy();
  expect(color('65 %', 1)).toBe(colors.amber); expect(color('55 km/h', 1)).toBe(colors.amber);
  expect(color('30 %', 0)).not.toBe(colors.amber); expect(color('8 °C', 1)).not.toBe(colors.amber);
  expect(row(1).props.accessibilityLabel).toMatch(/Opozorilo: verjeten dež, močan veter$/);
  expect(row(0).props.accessibilityLabel).not.toMatch(/Opozorilo/);
});
test('UI2 AC6: calm weather has no warning card and nothing calls the hike safe', async () => {
  withHour(1, {precipitationProbability: 59, windSpeedKmh: 49});
  await mount(); await setDeparture(); await settle();
  expect(within(row(1)).getByText('59 %')).toBeTruthy(); expect(screen.queryByTestId('weather-warnings')).toBeNull();
  expect(screen.queryByText(/varna pot|je varn|varno za|brez nevarnosti|lepo vreme/i)).toBeNull();
});
test('UI2 AC5/AC6: an outdated forecast gives no warning; a partial one says how many points are known', async () => {
  withHour(1, {precipitationProbability: 65});
  const view = await mount(); await setDeparture(); await settle();
  expect(screen.getByTestId('weather-warnings')).toBeTruthy();
  forecast.mockImplementation(async (_url, input) => { const answer = forecastFixture(input); return {...answer, weather: {...answer.weather, status: 'partial', points: answer.weather.points.slice(0, 1)}} as ForecastResponse; });
  await view.rerender(<Harness snapshot={routeSnapshot({stops: []})} />);
  expect(screen.queryByTestId('weather-warnings')).toBeNull();
  await settle();
  expect(screen.getByText('Napoved je na voljo za 1 od 3 točk.')).toBeTruthy();
  expect(row(2).props.accessibilityLabel).not.toMatch(/°C/);
});

test('UI2 §3.7: "Shrani" is shown only while the plan is unsaved or changed; the sheet saves changes or a copy and reports the result', async () => {
  const onStart = jest.fn(), saved = {...unsaved, version: 'plan-1:1', dirty: false};
  const view = await mount(undefined, {onStart});
  await fireEvent.press(screen.getByRole('button', {name: 'Začni pohod'})); expect(onStart).toHaveBeenCalledTimes(1);   // no save needed first
  await fireEvent.press(screen.getByRole('button', {name: 'Shrani'}));
  let sheet = within(screen.getByTestId('save-sheet'));
  await fireEvent.changeText(sheet.getByLabelText(newRouteStrings.name), 'Nedelja'); expect(saveActions.setName).toHaveBeenCalledWith('Nedelja');
  expect(sheet.queryByRole('button', {name: /kopijo/})).toBeNull();
  await fireEvent.press(sheet.getByRole('button', {name: /^Shrani/})); expect(saveActions.save).toHaveBeenLastCalledWith(false);
  await view.rerender(<Harness snapshot={route} save={{...unsaved, error: 'Ni uspelo.'}} />);
  expect(within(screen.getByTestId('save-sheet')).getByText('Ni uspelo.')).toBeTruthy();   // a failed save keeps the sheet and the name
  await view.rerender(<Harness snapshot={route} save={saved} />);
  expect(screen.queryByTestId('save-sheet')).toBeNull(); expect(screen.getByText('Načrt je shranjen.')).toBeTruthy();
  expect(screen.queryByRole('button', {name: 'Shrani'})).toBeNull();
  await fireEvent.press(screen.getByRole('button', {name: 'Preimenuj ali shrani kopijo'}));
  sheet = within(screen.getByTestId('save-sheet'));
  await fireEvent.press(sheet.getByRole('button', {name: /kopijo/})); expect(saveActions.save).toHaveBeenLastCalledWith(true);
  await view.rerender(<Harness snapshot={route} save={{...saved, version: 'plan-2:1'}} />);
  await view.rerender(<Harness snapshot={route} save={{...saved, version: 'plan-2:1', dirty: true}} />);
  expect(screen.getByRole('button', {name: 'Shrani'})).toBeTruthy(); expect(screen.queryByText('Načrt je shranjen.')).toBeNull();
});

test('UI2 §3.9: header, sheet and list targets are at least 48 pt and the sheet closes without a gesture', async () => {
  const onBack = jest.fn();
  await mount(undefined, {onBack}); await setDeparture();
  for (const name of ['Nazaj', 'Spremeni', 'Zakaj: Zemljevid']) {
    const style = StyleSheet.flatten(typeof screen.getByRole('button', {name}).props.style === 'function' ? {} : screen.getByRole('button', {name}).props.style);
    expect(Math.min(style.minHeight ?? style.height, style.minWidth ?? style.width)).toBeGreaterThanOrEqual(48);
  }
  await fireEvent.press((await openSchedule()).getByRole('button', {name: 'Zapri'})); expect(screen.queryByTestId('schedule-sheet')).toBeNull();
  await fireEvent.press(screen.getByRole('button', {name: 'Nazaj'})); expect(onBack).toHaveBeenCalledTimes(1);
});
