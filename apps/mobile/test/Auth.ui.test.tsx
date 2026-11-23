import React from 'react';
import { jest, test, expect, beforeEach } from '@jest/globals';
import { render, screen, fireEvent } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AuthScreen } from '../src/auth/AuthScreens';
import { AuthGate } from '../App';
const mockState = {initializing:true, user:null as null | {uid:string}, busy:false, error:null, notice:null,
  email:jest.fn(), google:jest.fn(), reset:jest.fn()};
jest.mock('../src/auth/AuthProvider', () => ({useAuth:()=>mockState}));
jest.mock('../src/FavoritesProvider', () => ({FavoritesProvider:()=> <></>}));
jest.mock('react-native-maps', () => ({__esModule:true,default:()=>null,Marker:()=>null,Polyline:()=>null}));
const wrap = (node: React.ReactElement) => <SafeAreaProvider initialMetrics={{frame:{x:0,y:0,width:390,height:844},insets:{top:44,bottom:34,left:0,right:0}}}>{node}</SafeAreaProvider>;
beforeEach(()=> {mockState.initializing=true; mockState.user=null; jest.clearAllMocks();});
test('restoration never exposes application screens; unauthenticated users see mandatory login', async()=>{
  const view = await render(wrap(<AuthGate />));
  expect(screen.queryByLabelText('E-pošta')).toBeNull();
  expect(screen.getByText('Pripravljamo tvojo pot …')).toBeTruthy();
  mockState.initializing=false; await view.rerender(wrap(<AuthGate />));
  expect(screen.getByLabelText('E-pošta')).toBeTruthy();
  expect(screen.queryByTestId('home-screen')).toBeNull();
  expect(screen.queryByText(/gost/i)).toBeNull();
});
test('email, Google and reset controls call the central authentication actions', async()=>{
  mockState.initializing=false;
  await render(wrap(<AuthScreen />));
  await fireEvent.changeText(screen.getByLabelText('E-pošta'),'hiker@example.com');
  await fireEvent.changeText(screen.getByLabelText('Geslo'),'password123');
  await fireEvent.press(screen.getByText('Prijavi se'));
  expect(mockState.email).toHaveBeenCalledWith('hiker@example.com','password123',false,'');
  await fireEvent.press(screen.getByText('Nadaljuj z Googlom'));
  expect(mockState.google).toHaveBeenCalledTimes(1);
  await fireEvent.press(screen.getByText('Pozabljeno geslo?'));
  await fireEvent.press(screen.getByText('Pošlji povezavo'));
  expect(mockState.reset).toHaveBeenCalledWith('hiker@example.com');
});
test('sign-out removes authenticated subtree and returns to login', async()=>{
  mockState.initializing=false; mockState.user={uid:'one'};
  const view=await render(wrap(<AuthGate />));
  expect(screen.queryByLabelText('E-pošta')).toBeNull();
  mockState.user=null; await view.rerender(wrap(<AuthGate />));
  expect(screen.getByLabelText('E-pošta')).toBeTruthy();
});
