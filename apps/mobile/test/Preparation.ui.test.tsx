import React from 'react';
import { afterEach, beforeEach, expect, jest, test } from '@jest/globals';
import { act, fireEvent, render, screen, within } from '@testing-library/react-native';
import { PreparationClientError } from '../src/preparation-api';
import { requestForecast } from '../src/api';
import { PreparationPanel } from '../src/PreparationPanel';
import { usePlanSchedule } from '../src/plan-schedule';
import { forecastFixture, LJ, routeSnapshot } from './preparation-fixtures';
import type { SelectedRouteSnapshot } from '@walkie/shared';

jest.mock('../src/api', () => ({
  requestForecast: jest.fn(),
}));
const forecast = jest.mocked(requestForecast);
const NOW = new Date('2027-07-09T10:20:00.000Z');

let route: SelectedRouteSnapshot;
let sessionRef: ReturnType<typeof usePlanSchedule>;
function Harness({snapshot}: {snapshot: SelectedRouteSnapshot}) {
  const schedule = usePlanSchedule(); sessionRef = schedule;
  const zones = schedule.state.zones;
  // Mirrors the app: a zone resolved by the forecast endpoint is merged into the snapshot.
  const merged = zones ? {...snapshot, waypoints: snapshot.waypoints.map((point, index) => ({...point, timeZone: point.timeZone ?? zones[index] ?? null}))} : snapshot;
  return <PreparationPanel route={merged} schedule={schedule} />;
}
async function mount(snapshot = routeSnapshot()) {
  route = snapshot;
  const view = await render(<Harness snapshot={snapshot} />);
  return view;
}
async function setDeparture(date = '2027-07-10', time = '08:00') {
  await fireEvent.press(screen.getByRole('button', {name: 'Nastavi uro odhoda'}));
  await fireEvent.changeText(screen.getByLabelText('Datum odhoda'), date);
  await fireEvent.changeText(screen.getByLabelText('Ura odhoda'), time);
  await fireEvent.press(screen.getByRole('button', {name: 'Uporabi čas odhoda'}));
}
async function settle() { await act(async () => { jest.advanceTimersByTime(800); }); }

beforeEach(() => {
  jest.useFakeTimers({now: NOW});
  process.env.EXPO_PUBLIC_API_URL = 'https://test.trycloudflare.com';
  forecast.mockImplementation(async (_url, input) => forecastFixture(input));
});
afterEach(() => { jest.useRealTimers(); jest.clearAllMocks(); });

test('AC-UX1 without a departure: one estimated time, one next action, no ETAs, no forecast request, base checklist with a reason why weather is missing', async () => {
  await mount();
  expect(screen.getByText(/≈ 1 h 30 min \(hoja 1 h 10 min \+ odmori 20 min\)/)).toBeTruthy(); // 70 min walking + 20 min break → total
  expect(screen.getByRole('button', {name: 'Nastavi uro odhoda'})).toBeTruthy();
  expect(screen.queryByTestId('schedule-timeline')).toBeNull(); expect(screen.queryByTestId('schedule-headline')).toBeNull();
  expect(screen.queryByRole('button', {name: 'Osveži napoved'})).toBeNull();
  expect(forecast).not.toHaveBeenCalled();
  expect(screen.getByTestId('checklist-note-NO_DEPARTURE')).toHaveTextContent(/Ura odhoda ni določena, zato oblačila po vremenu niso vključena/);
  expect(screen.getByRole('checkbox', {name: 'Vetrovka ali lahka jakna'})).toBeTruthy();
  expect(screen.queryByTestId('checklist-item-warm-layer')).toBeNull();      // no forecast → no weather item, nothing guessed
  expect(screen.queryByText(/\bAI\b|Mistral|ustvarjen z UI/)).toBeNull();
  expect(screen.getByText('Ura odhoda ni določena')).toBeTruthy();
  expect(screen.queryByText(/[0-9a-f]{28}/)).toBeNull(); // fingerprints are never shown
});

test('AC-S1/AC-W1/AC-W2 departure → exact local timeline, hourly forecast follows, freshness is shown, one forecast request', async () => {
  await mount();
  await setDeparture();
  const timeline = within(screen.getByTestId('schedule-timeline'));
  expect(screen.getByTestId('schedule-headline')).toHaveTextContent('Odhod 08:00 · prihod ≈ 09:30');
  expect(timeline.getByText('08:40')).toBeTruthy();                       // arrival at the stop (40 min leg)
  expect(timeline.getByText('Odmor 20 min · odhod 09:00')).toBeTruthy();
  expect(timeline.getByText('Testna koča')).toBeTruthy();
  expect(forecast).not.toHaveBeenCalled();                               // debounced, never on typing
  await settle();
  expect(forecast).toHaveBeenCalledTimes(1);
  const sent = forecast.mock.calls[0]![1];
  expect(sent.schedule).toEqual({departureDateTime: '2027-07-10T08:00:00+02:00', pace: null});
  expect(sent.route.fingerprint).toBe(route.fingerprint);
  expect(JSON.stringify(sent)).not.toContain('"coordinates"');
  expect(screen.getAllByText(/8 °C · padavine 30 % · veter 12 km\/h/).length).toBe(3);   // start, stop, finish
  expect(screen.getByTestId('forecast-age')).toHaveTextContent(/^Napoved pred 20 min/);
  expect(screen.getByText(/Sončni vzhod 05:10 · zahod 20:50/)).toBeTruthy();
  // F5R: the checklist follows the loaded forecast at once (8 °C, 30 % at every ETA).
  expect(screen.getByRole('checkbox', {name: 'Dodatna topla plast (flis ali pulover)'})).toBeTruthy();
  expect(screen.getByRole('checkbox', {name: 'Nepremočljiva jakna'})).toBeTruthy();
  expect(screen.queryByTestId('checklist-note-NO_FORECAST')).toBeNull();
});

test('AC-W2 a forecast older than 180 minutes is flagged and can be refreshed explicitly; no silent refresh on open', async () => {
  await mount(); await setDeparture(); await settle();
  expect(screen.queryByText(/Starejša napoved/)).toBeNull();
  await act(async () => { jest.setSystemTime(new Date('2027-07-09T13:05:00.000Z')); jest.advanceTimersByTime(31000); });
  expect(screen.getByText(/Starejša napoved — osvežite jo pred odhodom/)).toBeTruthy();
  expect(forecast).toHaveBeenCalledTimes(1);
  await fireEvent.press(screen.getByRole('button', {name: 'Osveži napoved'}));
  expect(forecast).toHaveBeenCalledTimes(2);
});

test('AC-P1 pace presets update every time instantly (no network for the schedule), each labelled approximate; forecast follows for the new times', async () => {
  await mount(); await setDeparture(); await settle();
  expect(screen.getByRole('radio', {name: 'Počasen — približno +25 % časa'})).toBeTruthy();
  expect(screen.getByRole('radio', {name: 'Običajen — po oceni poti'})).toBeSelected();
  expect(screen.getByText('Približna prilagoditev ocene poti; ne temelji na vaši izmerjeni hitrosti.')).toBeTruthy();
  await fireEvent.press(screen.getByRole('radio', {name: 'Počasen — približno +25 % časa'}));
  expect(screen.getByTestId('schedule-headline')).toHaveTextContent('Odhod 08:00 · prihod ≈ 09:47'); // 70 min × 1.25 = 87.5 min + 20 min break → 09:47:30
  expect(forecast).toHaveBeenCalledTimes(1);
  await settle();
  expect(forecast).toHaveBeenCalledTimes(2);
  expect(forecast.mock.calls[1]![1].schedule.pace).toBe('relaxed');
  await fireEvent.press(screen.getByRole('radio', {name: 'Hiter — približno −15 % časa'}));
  expect(screen.getByTestId('schedule-headline')).toHaveTextContent('Odhod 08:00 · prihod ≈ 09:19');
  await settle();
  expect(sessionRef.state.pace).toBe('brisk');
});

test('AC-T1 cross-timezone routes: every waypoint is shown in its own local time; the instant stays absolute', async () => {
  await mount(routeSnapshot({waypoints: routeSnapshot().waypoints.map((point, index) => ({...point, timeZone: index === 2 ? 'Atlantic/Canary' : LJ}))}));
  await setDeparture('2027-07-10', '08:00'); await settle();
  const rows = within(screen.getByTestId('schedule-timeline'));
  expect(rows.getByText('Cilj (Atlantic/Canary)')).toBeTruthy();
  expect(rows.getByText('08:30')).toBeTruthy();                           // 09:30 CEST == 08:30 WEST
  expect(screen.getByTestId('schedule-headline')).toHaveTextContent('Odhod 08:00 · prihod ≈ 08:30');
  await fireEvent.press(screen.getByRole('button', {name: 'Odhod'}));
  expect(screen.getByText(/Vsi časi so v krajevnem času pohoda \(Europe\/Ljubljana\)/)).toBeTruthy();
});

test('AC-T3 DST: a nonexistent local time is rejected, an ambiguous one resolves to the earlier occurrence and says so', async () => {
  await mount();
  await setDeparture('2027-03-28', '02:30');
  expect(screen.getByText('Te ure zaradi preklopa ure ta dan ni. Izberite drugo uro.')).toBeTruthy();
  expect(screen.queryByTestId('schedule-timeline')).toBeNull();
  await fireEvent.changeText(screen.getByLabelText('Datum odhoda'), '2027-10-31');
  await fireEvent.press(screen.getByRole('button', {name: 'Uporabi čas odhoda'}));
  expect(screen.getByText(/Ta ura se zaradi preklopa ure ponovi/)).toBeTruthy();
  expect(sessionRef.state.departureDateTime).toBe('2027-10-31T02:30:00+02:00');
  await fireEvent.changeText(screen.getByLabelText('Ura odhoda'), '25:99');
  await fireEvent.press(screen.getByRole('button', {name: 'Uporabi čas odhoda'}));
  expect(screen.getByText('Vnesite veljaven datum (LLLL-MM-DD) in uro (UU:MM).')).toBeTruthy();
});

test('AC-W5 deterministic warnings: after sunset first, at most three visible, estimate explained in one tap', async () => {
  await mount(); await setDeparture('2027-07-10', '20:00'); await settle();     // finish 21:30, sunset 20:50
  const warnings = within(screen.getByTestId('schedule-warnings'));
  expect(warnings.getByText('• Prihod je predviden po sončnem zahodu.')).toBeTruthy();
  expect(screen.getByRole('button', {name: 'Približna ocena'}).props.accessibilityState.expanded).toBe(false);
  await fireEvent.press(screen.getByRole('button', {name: 'Približna ocena'}));
  expect(screen.getByText(/Pri strmih ali zahtevnih poteh je lahko dejanski čas daljši/)).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', {name: 'Razpoložljivi čas'}));
  await fireEvent.changeText(screen.getByLabelText('Razpoložljivi čas v minutah'), '60');
  expect(screen.getByText('• Predviden čas z odmori presega razpoložljivi čas.')).toBeTruthy(); // 90 min incl. break > 60
});

test('AC-W3 a changed break outdates the forecast: weather items leave the checklist with a note until the new forecast arrives', async () => {
  const view = await mount(); await setDeparture(); await settle();
  expect(screen.getByTestId('checklist-item-warm-layer')).toBeTruthy();
  const longer = routeSnapshot({stops: [{waypointIndex: 1, label: 'Testna koča', breakMinutes: 40, source: 'openstreetmap', category: 'mountain_hut'}]});
  await view.rerender(<Harness snapshot={longer} />);
  expect(screen.getByRole('button', {name: 'Prejšnja napoved (zastarela)'})).toBeTruthy();
  expect(screen.getByTestId('schedule-headline')).toHaveTextContent('Odhod 08:00 · prihod ≈ 09:50');
  expect(screen.queryByTestId('checklist-item-warm-layer')).toBeNull();
  expect(screen.getByTestId('checklist-note-NO_FORECAST')).toBeTruthy();
  await settle();
  expect(forecast).toHaveBeenCalledTimes(2);
  expect(screen.getByTestId('checklist-item-warm-layer')).toBeTruthy();
  expect(screen.queryByTestId('checklist-note-NO_FORECAST')).toBeNull();
});

test('F5R checklist: grouped, every item explains itself, ticking counts progress; sources say no AI is used; no route text', async () => {
  await mount(); await setDeparture(); await settle();
  const list = within(screen.getByTestId('preparation-checklist'));
  expect(list.getByText('Oblačila')).toBeTruthy(); expect(list.getByText('Oprema in hrana')).toBeTruthy();
  expect(list.getByText('0/7 pripravljeno')).toBeTruthy(); // 6 base items + extra warm layer (8 °C)
  await fireEvent.press(list.getByRole('button', {name: 'Zakaj: Dodatna topla plast (flis ali pulover)'}));
  expect(list.getByText('Najnižja napoved na poti: 8 °C (začetek, 08:00).')).toBeTruthy();
  await fireEvent.press(list.getByRole('button', {name: 'Zakaj: Nepremočljiva jakna'}));
  expect(list.getByText('Verjetnost padavin do 30 % (začetek, 08:00).')).toBeTruthy();
  await fireEvent.press(list.getByRole('button', {name: 'Zakaj: Voda: okoli 1 L'}));
  expect(list.getByText(/≈ 1 h 10 min hoje × 0,5 L na uro/)).toBeTruthy();
  await fireEvent.press(list.getByRole('checkbox', {name: 'Napolnjen telefon'}));
  expect(list.getByRole('checkbox', {name: 'Napolnjen telefon'})).toBeChecked();
  expect(list.getByText('1/7 pripravljeno')).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', {name: 'Viri in omejitve'}));
  expect(screen.getByText(/Umetna inteligenca se ne uporablja/)).toBeTruthy();
  expect(screen.getByText(/Seznam je sestavljen po stalnih, previdno nastavljenih pravilih/)).toBeTruthy();
  expect(screen.getByText(/To so smernice, ne varnostne zahteve ali zagotovilo/)).toBeTruthy();
  expect(screen.getByTestId('checklist-guidance')).toHaveTextContent(/smernice, ne zagotovilo varnosti/);
  expect(screen.queryByText(/Mistral|ustvarjen z UI|AI priporočila/)).toBeNull();
  expect(screen.queryByText(/ovinek|druga pot|alternativ/i)).toBeNull();
  expect(screen.queryByRole('radio', {name: 'Začetnik'})).toBeNull(); // experience no longer changes anything here
});

test('forecast failure keeps the timeline and inputs, shows a safe message and allows an explicit retry', async () => {
  forecast.mockRejectedValueOnce(new PreparationClientError('Napoved trenutno ni na voljo. Časovnica ostaja prikazana; poskusite pozneje.'));
  await mount(); await setDeparture(); await settle();
  expect(screen.getByTestId('schedule-timeline')).toBeTruthy();
  expect(screen.getByRole('alert')).toHaveTextContent(/Napoved trenutno ni na voljo/);
  expect(screen.getByTestId('schedule-headline')).toHaveTextContent('Odhod 08:00 · prihod ≈ 09:30');
  await fireEvent.press(screen.getByRole('button', {name: 'Osveži napoved'}));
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
  expect(screen.getByTestId('schedule-headline')).toHaveTextContent(/^Odhod 08:00/);
});

test('zone resolution failure: explicit message, no schedule, no guessed zone', async () => {
  forecast.mockRejectedValue(new PreparationClientError('Napoved trenutno ni na voljo. Časovnica ostaja prikazana; poskusite pozneje.'));
  await mount(routeSnapshot({waypoints: routeSnapshot().waypoints.map(point => ({...point, timeZone: null}))}));
  await act(async () => { await Promise.resolve(); });
  expect(screen.getAllByText(/Časovni pas poti še ni znan/).length).toBeGreaterThan(0);
  expect(screen.queryByTestId('schedule-timeline')).toBeNull();
});

test('GPX-like route without a timing model: stops listed, no times, explicit reason, nothing invented', async () => {
  const gpx = routeSnapshot({geometryOrigin: 'verified-gpx', matchStatus: 'verified',
    stats: {distanceMeters: 2400, elevationGainMeters: null, providerDurationSeconds: null, statsSource: 'gpx-geometry'},
    legs: [{distanceMeters: 1300, durationSeconds: null}, {distanceMeters: 1100, durationSeconds: null}]});
  await mount(gpx);
  expect(screen.getByText('Čas poti za to pot ni na voljo.')).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', {name: 'Nastavi uro odhoda'}));
  await fireEvent.changeText(screen.getByLabelText('Datum odhoda'), '2027-07-10');
  await fireEvent.changeText(screen.getByLabelText('Ura odhoda'), '08:00');
  await fireEvent.press(screen.getByRole('button', {name: 'Uporabi čas odhoda'}));
  expect(screen.getByText(/Za to pot ni ocene časa; časovnica ni na voljo/)).toBeTruthy();
  expect(screen.queryByTestId('schedule-timeline')).toBeNull();
  expect(screen.getByTestId('checklist-note-NO_TIMING')).toBeTruthy();
  expect(screen.getByTestId('checklist-note-NO_ELEVATION')).toBeTruthy();
  expect(screen.getByRole('checkbox', {name: 'Voda: okoli 1 L'})).toBeTruthy();
});
