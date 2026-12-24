import { fireEvent, screen } from '@testing-library/react-native';

/** UI1 §3.1: the middle tab opens "Moje poti", so tests reach the Planner the way a user does. The first visit goes through the
 * Details of a route without coordinates ("Uredi pot" opens an empty manual Planner); later visits use "Poti" → "+ Nova pot". */
export async function openPlanner() {
  if (screen.queryByTestId('planner-screen', {includeHiddenElements: true})) {
    await fireEvent.press(screen.getByRole('tab', {name: 'Poti'}));
    await fireEvent.press(screen.getByRole('button', {name: 'Nova pot'}));
    return;
  }
  await fireEvent.press(screen.getByRole('button', {name: 'Podrobnosti: Ojstrica'}));
  await fireEvent.press(screen.getByRole('button', {name: 'Uredi pot'}));
}
