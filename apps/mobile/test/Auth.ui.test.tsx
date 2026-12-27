import React from 'react';
import { BackHandler } from 'react-native';
import { jest, test, expect, beforeEach } from '@jest/globals';
import { act, render, screen, fireEvent } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AuthScreen } from '../src/auth/AuthScreens';
import { AuthGate } from '../App';
const mockState = {initializing:true, user:null as null | {uid:string}, busy:false, error:null as string | null, notice:null as string | null, deletion:null as null | {uid:string; state:string; message?:string},
  email:jest.fn(), google:jest.fn(), reset:jest.fn(), clear:jest.fn(), retryDeletion:jest.fn(), leaveDeletion:jest.fn()};
jest.mock('../src/auth/AuthProvider', () => ({useAuth:()=>mockState}));
jest.mock('../src/FavoritesProvider', () => ({FavoritesProvider:()=> <></>}));
jest.mock('react-native-maps', () => ({__esModule:true,default:()=>null,Marker:()=>null,Polyline:()=>null}));
const wrap = (node: React.ReactElement) => <SafeAreaProvider initialMetrics={{frame:{x:0,y:0,width:390,height:844},insets:{top:44,bottom:34,left:0,right:0}}}>{node}</SafeAreaProvider>;
const press = (name: string) => fireEvent.press(screen.getByRole('button', {name}));
const type = (label: string, value: string) => fireEvent.changeText(screen.getByLabelText(label), value);
const value = (label: string) => screen.getByLabelText(label).props.value;
beforeEach(()=> {Object.assign(mockState, {initializing:true, user:null, busy:false, error:null, notice:null, deletion:null}); jest.clearAllMocks();});

test('restoration never exposes application screens; unauthenticated users see the welcome screen only', async()=>{
  const view = await render(wrap(<AuthGate />));
  expect(screen.queryByTestId('welcome')).toBeNull();
  expect(screen.getByText('Pripravljamo tvojo pot …')).toBeTruthy();
  mockState.initializing=false; await view.rerender(wrap(<AuthGate />));
  expect(screen.getByTestId('welcome')).toBeTruthy();
  expect(screen.getAllByRole('button').map(item => item.props.accessibilityLabel)).toEqual(['Nadaljuj z Googlom', 'Nadaljuj z e-pošto', 'Zasebnost']);
  expect(screen.queryByTestId('home-screen')).toBeNull();
  expect(screen.queryByText(/gost/i)).toBeNull();
});
test('email, Google and reset controls call the central authentication actions', async()=>{
  await render(wrap(<AuthScreen />));
  await press('Nadaljuj z Googlom');
  expect(mockState.google).toHaveBeenCalledTimes(1);
  await press('Nadaljuj z e-pošto');
  await type('E-pošta','hiker@example.com'); await type('Geslo','password123');
  await press('Prijavi se');
  expect(mockState.email).toHaveBeenLastCalledWith('hiker@example.com','password123',false,'');
  await press('Ustvari račun');
  await type('Ime','Ana'); await type('Geslo','password456');
  await press('Ustvari račun');
  expect(mockState.email).toHaveBeenLastCalledWith('hiker@example.com','password456',true,'Ana');
  await press('Nazaj'); await press('Pozabljeno geslo?'); await press('Pošlji povezavo');
  expect(mockState.reset).toHaveBeenCalledWith('hiker@example.com');
});
test('UI7 AC2: the e-mail address stays between the screens, the password and old messages do not', async()=>{
  await render(wrap(<AuthScreen />));
  await press('Nadaljuj z e-pošto');
  await type('E-pošta','hiker@example.com'); await type('Geslo','password123');
  mockState.clear.mockClear();
  await press('Ustvari račun');
  expect(mockState.clear).toHaveBeenCalledTimes(1);
  expect([value('E-pošta'), value('Geslo')]).toEqual(['hiker@example.com', '']);
  await type('Geslo','password456'); await press('Nazaj');
  expect(screen.getByRole('header', {name: 'Prijava'})).toBeTruthy();
  expect([value('E-pošta'), value('Geslo')]).toEqual(['hiker@example.com', '']);
  await press('Nazaj'); await press('Nadaljuj z e-pošto');
  expect(value('E-pošta')).toBe('hiker@example.com');
});
test('UI7 §3: the eye shows the password; Return goes from the e-mail to the password and then signs in', async()=>{
  await render(wrap(<AuthScreen />));
  await press('Nadaljuj z e-pošto');
  expect(screen.getByLabelText('Geslo').props.secureTextEntry).toBe(true);
  await press('Pokaži geslo'); expect(screen.getByLabelText('Geslo').props.secureTextEntry).toBe(false);
  await press('Skrij geslo'); expect(screen.getByLabelText('Geslo').props.secureTextEntry).toBe(true);
  await type('E-pošta','a@example.com'); await type('Geslo','password123');
  await fireEvent(screen.getByLabelText('E-pošta'), 'submitEditing'); expect(mockState.email).not.toHaveBeenCalled();
  await fireEvent(screen.getByLabelText('Geslo'), 'submitEditing'); expect(mockState.email).toHaveBeenCalledWith('a@example.com','password123',false,'');
});
test('UI7 §7: while an action runs the other buttons wait; its message stands on the same screen', async()=>{
  const view = await render(wrap(<AuthScreen />));
  mockState.busy = true; await view.rerender(wrap(<AuthScreen />));
  for (const name of ['Nadaljuj z Googlom','Nadaljuj z e-pošto']) expect(screen.getByRole('button',{name}).props.accessibilityState).toMatchObject({disabled:true});
  Object.assign(mockState, {busy:false, error:'Povezava ni uspela.'}); await view.rerender(wrap(<AuthScreen />));
  expect(screen.getByRole('alert')).toHaveTextContent('Povezava ni uspela.');
});
test('UI7: Android Back goes one screen back, and does nothing while signing in', async()=>{
  const handlers: (() => boolean | null | undefined)[] = [];
  const spy = jest.spyOn(BackHandler, 'addEventListener').mockImplementation((_event, handler) => {const call = () => handler({} as never); handlers.push(call); return {remove: () => {handlers.splice(handlers.indexOf(call), 1);}};});
  const view = await render(wrap(<AuthScreen />));
  await press('Nadaljuj z e-pošto'); await press('Pozabljeno geslo?');
  await act(async()=>{expect(handlers.at(-1)!()).toBe(true);});
  expect(screen.getByRole('header', {name:'Prijava'})).toBeTruthy();
  mockState.busy = true; await view.rerender(wrap(<AuthScreen />));
  await act(async()=>{expect(handlers.at(-1)!()).toBe(true);});
  expect(screen.getByRole('header', {name:'Prijava'})).toBeTruthy();
  mockState.busy = false; await view.rerender(wrap(<AuthScreen />));
  await act(async()=>{handlers.at(-1)!();});
  expect(screen.getByTestId('welcome')).toBeTruthy();
  expect(handlers).toHaveLength(0); // on the first screen Back leaves the app
  spy.mockRestore();
});
test('UI7 AC11: "Zasebnost" opens before sign-in', async()=>{
  await render(wrap(<AuthScreen />));
  await press('Zasebnost');
  expect(screen.getByTestId('privacy-sheet')).toBeTruthy();
  expect(screen.getByText(/Frankfurtu/)).toBeTruthy();
  await press('Zapri');
  expect(screen.queryByTestId('privacy-sheet')).toBeNull();
});
test('sign-out removes authenticated subtree and returns to the welcome screen', async()=>{
  mockState.initializing=false; mockState.user={uid:'one'};
  const view=await render(wrap(<AuthGate />));
  expect(screen.queryByTestId('welcome')).toBeNull();
  mockState.user=null; await view.rerender(wrap(<AuthGate />));
  expect(screen.getByTestId('welcome')).toBeTruthy();
});
test('UI7 AC10: while an account is deleted the whole app is closed; a failure offers to continue or to go back', async()=>{
  Object.assign(mockState, {initializing:false, user:{uid:'one'}, deletion:{uid:'one', state:'running'}});
  const view = await render(wrap(<AuthGate />));
  expect(screen.getByText('Brišem račun …')).toBeTruthy();
  expect(screen.queryAllByRole('button')).toHaveLength(0);
  mockState.deletion = {uid:'one', state:'failed', message:'Povezava ni uspela.'}; await view.rerender(wrap(<AuthGate />));
  expect(screen.getByText(/Račun še obstaja/)).toBeTruthy();
  await press('Poskusi znova'); expect(mockState.retryDeletion).toHaveBeenCalledTimes(1);
  await press('Nazaj v aplikacijo'); expect(mockState.leaveDeletion).toHaveBeenCalledTimes(1);
});
