import React from 'react';
import {jest,test,expect} from '@jest/globals';
import {renderHook,act,waitFor} from '@testing-library/react-native';
import {AuthProvider,useAuth} from '../src/auth/AuthProvider';
let mockListener: (user: any)=>void;
const mockLogin = jest.fn<(...args: any[])=>Promise<void>>().mockResolvedValue(undefined);
const mockLogout = jest.fn<()=>Promise<void>>().mockImplementation(async()=>mockListener(null));
jest.mock('../src/auth/firebase',()=>({firebaseAuth:()=>({})}));
jest.mock('firebase/auth',()=>({
 onAuthStateChanged: (_: unknown, next: typeof mockListener)=>{mockListener=next;return ()=>{};},
 signInWithEmailAndPassword:(...args:any[])=>mockLogin(...args),
 signOut:()=>mockLogout(),
}));
jest.mock('../src/use-route-preview',()=>({resetRoutePreviews:jest.fn()}));
test('SDK restoration owns identity; email sign-in does not fabricate a session; mockLogout clears identity',async()=>{
 const hook=await renderHook(()=>useAuth(),{wrapper:AuthProvider});
 expect(hook.result.current.initializing).toBe(true);
 await act(async()=>mockListener(null));
 expect(hook.result.current.user).toBeNull();
 await act(async()=>hook.result.current.email('a@example.com','password',false,''));
 expect(mockLogin).toHaveBeenCalledWith({},'a@example.com','password');
 expect(hook.result.current.user).toBeNull();
 await act(async()=>mockListener({uid:'account-a'}));
 expect(hook.result.current.user?.uid).toBe('account-a');
 await act(async()=>hook.result.current.logout());
 await waitFor(()=>expect(hook.result.current.user).toBeNull());
 expect(mockLogout).toHaveBeenCalledTimes(1);
});
