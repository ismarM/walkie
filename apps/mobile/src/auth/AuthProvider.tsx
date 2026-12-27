import { createContext, useContext, useEffect, useRef, useState, type PropsWithChildren } from 'react';
import { onAuthStateChanged, createUserWithEmailAndPassword, signInWithEmailAndPassword, sendPasswordResetEmail, updateProfile, signOut, deleteUser, reauthenticateWithCredential,
  EmailAuthProvider, GoogleAuthProvider, signInWithCredential, type AuthCredential, type User } from 'firebase/auth';
import { deleteCloudData } from '../account/cloud-data';
import { finishLocalDeletion, forgetLocalDeletion, planLocalDeletion, settleLocalDeletion } from '../account/local-data';
import { authStrings as t, deletionStrings } from '../strings';
import { firebaseAuth } from './firebase';
import { authError, errorCode, validEmail, validName } from './errors';
import { resetRoutePreviews } from '../use-route-preview';

/** UI7 §6. While it is set the app is closed, so that no screen or sync can write data of this account again. */
export type Deletion = {uid: string; state: 'running'} | {uid: string; state: 'failed'; message: string};

/** Loaded only when it is needed: a build without the native part must still open. */
const googlePackage = () => require('@react-native-google-signin/google-signin') as typeof import('@react-native-google-signin/google-signin');
/** The account chosen in Google's own window, or null when the user closed it. */
async function googleCredential(): Promise<AuthCredential | null> {
  const webClientId = process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID;
  const iosClientId = process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID;
  if (!webClientId || !iosClientId) throw new Error('auth/configuration');
  const {GoogleSignin, isSuccessResponse, isErrorWithCode, statusCodes} = googlePackage();
  GoogleSignin.configure({webClientId, iosClientId});
  try {
    await GoogleSignin.hasPlayServices();
    const result = await GoogleSignin.signIn();
    if (!isSuccessResponse(result)) return null;
    if (!result.data.idToken) throw new Error('Missing Google token');
    return GoogleAuthProvider.credential(result.data.idToken);
  } catch (e) {if (isErrorWithCode(e) && e.code === statusCodes.SIGN_IN_CANCELLED) return null; throw e;}
}
// Firebase is authoritative. Native account-picker cleanup cannot block signing out.
async function leaveGoogle(revoke = false) {
  try {
    const {GoogleSignin} = googlePackage();
    if (revoke) await GoogleSignin.revokeAccess().catch(() => undefined);
    await GoogleSignin.signOut();
  } catch {}
}

function useAuthState() {
  const [user, setUser] = useState<User | null>(null);
  const [initializing, setInitializing] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [deletion, setDeletion] = useState<Deletion | null>(null);
  const lock = useRef(false), deleting = useRef(false);
  const [, refresh] = useState(0);
  useEffect(() => {
    try {
      return onAuthStateChanged(firebaseAuth(), next => {
        resetRoutePreviews(); setUser(next); setInitializing(false);
        // A deletion that was cut off (the app was closed): the rest of its data on this phone goes now.
        if (!deleting.current) void settleLocalDeletion(next?.uid ?? null);
      }, e => {setError(authError(e)); setUser(null); setInitializing(false);});
    } catch (e) {setError(authError(e)); setInitializing(false);}
  }, []);
  async function run(action: () => Promise<void>) {
    if (lock.current) return;
    lock.current = true; setBusy(true); setError(null); setNotice(null);
    try {await action();} catch (e) {setError(authError(e));}
    finally {lock.current = false; setBusy(false);}
  }
  /** Cloud, then account, then phone. Every step can be repeated, so "Poskusi znova" simply runs it again. */
  async function erase() {
    const account = firebaseAuth().currentUser;
    if (!account) {setDeletion(null); setError(authError({code: 'auth/user-token-expired'})); return;}
    const {uid} = account, google = account.providerData.some(p => p.providerId === 'google.com');
    deleting.current = true;
    setDeletion({uid, state: 'running'});
    try {
      await deleteCloudData(uid);
      await planLocalDeletion(uid);
      try {await deleteUser(account);}
      catch (e) {
        // The answer to an earlier attempt was lost on the way: the account is already gone.
        if (errorCode(e) !== 'auth/user-not-found') throw e;
        await signOut(firebaseAuth());
      }
    } catch (e) {
      // Without an answer it is not known whether the account still exists; the next sign-in state decides (settleLocalDeletion).
      if (errorCode(e) !== 'auth/network-request-failed') await forgetLocalDeletion();
      deleting.current = false;
      setDeletion({uid, state: 'failed', message: authError(e)});
      return;
    }
    await finishLocalDeletion(uid);
    if (google) await leaveGoogle(true);
    deleting.current = false;
    setDeletion(null); setNotice(t.deleted);
  }
  return {user, initializing, busy, error, notice, deletion,
    /** Messages belong to one screen; the next one starts without them. */
    clear: () => {setError(null); setNotice(null);},
    email: (email: string, password: string, register: boolean, name: string) => run(async () => {
      if (!validEmail(email.trim())) throw {code:'auth/invalid-email'};
      if (register && (password.length < 8 || !validName(name))) {setError(t.registerInvalid); return;}
      const auth = firebaseAuth();
      if (register) {
        const result = await createUserWithEmailAndPassword(auth, email.trim(), password);
        try {await updateProfile(result.user, {displayName:name.trim()}); refresh(v => v + 1);}
        catch {setError(t.nameLater);}
      } else await signInWithEmailAndPassword(auth, email.trim(), password);
    }),
    reset: (email: string) => run(async () => {
      if (!validEmail(email.trim())) throw {code:'auth/invalid-email'};
      await sendPasswordResetEmail(firebaseAuth(), email.trim());
      setNotice(t.resetSent);
    }),
    google: () => run(async () => {
      const credential = await googleCredential();
      if (credential) await signInWithCredential(firebaseAuth(), credential);
    }),
    saveName: (name: string) => run(async () => {
      if (!validName(name)) {setError(t.nameInvalid); return;}
      if (!firebaseAuth().currentUser) return;
      await updateProfile(firebaseAuth().currentUser!, {displayName:name.trim()}); refresh(v => v + 1); setNotice(t.nameSaved);
    }),
    logout: () => run(async () => {await signOut(firebaseAuth()); await leaveGoogle();}),
    /** Asks who the user is (Firebase wants a recent sign-in), then deletes everything. A closed Google window changes nothing. */
    deleteAccount: (proof: {password: string} | 'google') => run(async () => {
      const account = firebaseAuth().currentUser;
      if (!account) return;
      if (proof === 'google') {
        const credential = await googleCredential();
        if (!credential) return;
        await reauthenticateWithCredential(account, credential);
      } else {
        if (!proof.password) {setError(deletionStrings.passwordMissing); return;}
        try {await reauthenticateWithCredential(account, EmailAuthProvider.credential(account.email ?? '', proof.password));}
        catch (e) {if (['auth/invalid-credential', 'auth/wrong-password'].includes(errorCode(e))) {setError(deletionStrings.wrongPassword); return;} throw e;}
      }
      await erase();
    }),
    retryDeletion: () => run(erase),
    /** Back into the app after a failure: the account still exists, so nothing on this phone may be deleted later. */
    leaveDeletion: () => run(async () => {await forgetLocalDeletion(); setDeletion(null);}),
  };
}
const Context = createContext<ReturnType<typeof useAuthState> | null>(null);
export function AuthProvider({children}: PropsWithChildren) {const auth = useAuthState(); return <Context.Provider value={auth}>{children}</Context.Provider>;}
export function useAuth() {const auth = useContext(Context); if (!auth) throw new Error('AuthProvider required'); return auth;}
