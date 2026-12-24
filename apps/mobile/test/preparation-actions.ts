import { fireEvent, screen, within } from '@testing-library/react-native';

type Scope = Pick<typeof screen, 'getByRole' | 'queryByRole'>;
/** "Izberi dan in uro" or "Spremeni": opens the sheet of the preparation screen in `scope`. */
export async function openSchedule(scope: Scope = screen) {
  await fireEvent.press(scope.queryByRole('button', {name: 'Spremeni'}) ?? scope.getByRole('button', {name: 'Izberi dan in uro'}));
  return within(screen.getByTestId('schedule-sheet'));
}
export async function typeDeparture(date: string, time: string) {
  const sheet = within(screen.getByTestId('schedule-sheet'));
  await fireEvent.press(sheet.getByRole('radio', {name: 'Drug datum'}));
  await fireEvent.changeText(sheet.getByLabelText('Datum odhoda'), date);
  await fireEvent.changeText(sheet.getByLabelText('Ura odhoda'), time);
}
export const confirmSchedule = () => fireEvent.press(within(screen.getByTestId('schedule-sheet')).getByRole('button', {name: 'Potrdi'}));
/** The whole path: open, type and confirm a departure. */
export async function setDeparture(date = '2027-07-10', time = '8.00', scope: Scope = screen) {
  await openSchedule(scope); await typeDeparture(date, time); await confirmSchedule();
}
export async function choosePace(name: RegExp, scope: Scope = screen) {
  await fireEvent.press((await openSchedule(scope)).getByRole('radio', {name})); await confirmSchedule();
}
