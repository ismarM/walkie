import { act, fireEvent, screen, within } from '@testing-library/react-native';
import { afterEach, beforeEach, jest } from '@jest/globals';

type Point = {latitude: number; longitude: number};
/** The real screen "Nova pot" (UI6). */
export const newRoute = () => within(screen.getByTestId('new-route-screen'));
export const panel = () => within(screen.getByTestId('new-route-panel'));

/** "Nova pot" calculates one second after the last change; suites that use it run on fake timers. */
export function useFakeClock() {
  beforeEach(() => { jest.useFakeTimers({doNotFake: ['nextTick', 'setImmediate', 'queueMicrotask', 'performance']}); });
  afterEach(() => { jest.useRealTimers(); });
}
export const wait = (milliseconds: number) => act(async () => { await jest.advanceTimersByTimeAsync(milliseconds); });
/** Longer than the wait after a change and than the least time between two calculations. */
export const settle = () => wait(4000);

/** UI1 §3.1, UI6 §2: "Poti" → "+ Nova pot". Details and "Nova pot" have no tab bar, so a user goes back first. */
export async function openNewRoute() {
  await leaveDetails(); await leaveNewRoute();
  await fireEvent.press(screen.getByRole('tab', {name: 'Poti'}));
  await fireEvent.press(screen.getByRole('button', {name: 'Nova pot'}));
}
export async function leaveNewRoute() {
  if (screen.queryByTestId('new-route-screen')) await fireEvent.press(newRoute().getByRole('button', {name: 'Nazaj'}));
}
export async function leaveDetails() {
  const details = screen.queryByTestId('route-details-screen');
  if (details) await fireEvent.press(within(details).getByRole('button', {name: 'Nazaj na prejšnji zaslon'}));
}
/** Home, from any screen. */
export async function openHome() {
  await leaveDetails(); await leaveNewRoute();
  const back = screen.queryByRole('tab', {name: 'Domov'});
  if (back) await fireEvent.press(back);
}
/** UI4 §2: the gRPC screen "Poti s spleta" opens from the bottom of "Profil". */
export async function openRemoteCatalogue() {
  await openHome();
  await fireEvent.press(screen.getByRole('tab', {name: 'Profil'}));
  await fireEvent.press(screen.getByRole('button', {name: 'Poti s spleta'}));
}

export const map = () => newRoute().getByTestId('native-map');
export const tapMap = (coordinate: Point) => fireEvent(map(), 'press', {nativeEvent: {coordinate}});
/** Moves the map as a finger would. Points a kilometre apart can only be tapped separately when the map is near enough. */
export const showRegion = (region: Point & {latitudeDelta: number; longitudeDelta: number}) => fireEvent(map(), 'regionChangeComplete', region);
export const markers = () => newRoute().queryAllByTestId('marker').map(marker => marker.props.coordinate as Point);
/** The list of points as it is read out. */
export const pointNames = () => newRoute().queryAllByTestId('route-point').map(row => row.props.accessibilityLabel as string);
export const figures = () => newRoute().getByTestId('route-figures').props.accessibilityLabel as string;
export async function openPoint(number: number) {
  await fireEvent.press(newRoute().getAllByTestId('route-point')[number - 1]!);
  return within(screen.getByTestId('point-sheet'));
}
export async function openSearch() {
  await fireEvent.press(newRoute().getByRole('search'));
  return within(screen.getByTestId('place-search'));
}
/** Presses a button of the last native question. */
export async function answer(alert: {mock: {calls: unknown[][]}}, text: string) {
  const buttons = alert.mock.calls.at(-1)![2] as {text: string; onPress?: () => void}[];
  await act(async () => { buttons.find(button => button.text === text)!.onPress?.(); });
}
