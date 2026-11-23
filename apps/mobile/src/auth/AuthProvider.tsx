import { createContext, useContext, useEffect, useRef, useState, type PropsWithChildren } from 'react';
import { onAuthStateChanged, createUserWithEmailAndPassword, signInWithEmailAndPassword, sendPasswordResetEmail, updateProfile, signOut, GoogleAuthProvider, signInWithCredential, type User } from 'firebase/auth';
import { firebaseAuth } from './firebase';
import { authError, validEmail, validName } from './errors';
import { resetRoutePreviews } from '../use-route-preview';
function useAuthState() {
  const [user, setUser] = useState<User | null>(null);
  const [initializing, setInitializing] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const lock = useRef(false);
  const [, refresh] = useState(0);
  useEffect(() => {
    try { return onAuthStateChanged(firebaseAuth(), next => {resetRoutePreviews(); setUser(next); setInitializing(false);}, e => {setError(authError(e)); setUser(null); setInitializing(false);}); }
    catch (e) {setError(authError(e)); setInitializing(false);}
  }, []);
  async function run(action: () => Promise<void>) {
    if (lock.current) return;
    lock.current = true; setBusy(true); setError(null); setNotice(null);
    try {await action();} catch (e) {setError(authError(e));}
    finally {lock.current = false; setBusy(false);}
  }
  return {user, initializing, busy, error, notice,
    email: (email: string, password: string, register: boolean, name: string) => run(async () => {
      if (!validEmail(email.trim())) throw {code:'auth/invalid-email'};
      if (register && (password.length < 8 || !validName(name))) {setError('Vnesi ime (do 80 znakov) in geslo z vsaj 8 znaki.'); return;}
      const auth = firebaseAuth();
      if (register) {
        const result = await createUserWithEmailAndPassword(auth, email.trim(), password);
        try {await updateProfile(result.user, {displayName:name.trim()}); refresh(v => v + 1);}
        catch {setError('Račun je ustvarjen. Ime lahko znova shraniš v profilu.');}
      } else await signInWithEmailAndPassword(auth, email.trim(), password);
    }),
    reset: (email: string) => run(async () => {
      if (!validEmail(email.trim())) throw {code:'auth/invalid-email'};
      await sendPasswordResetEmail(firebaseAuth(), email.trim());
      setNotice('Če račun obstaja, boš prejel povezavo za ponastavitev gesla.');
    }),
    google: () => run(async () => {
      const webClientId = process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID;
      const iosClientId = process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID;
      if (!webClientId || !iosClientId) throw new Error('auth/configuration');
      const {GoogleSignin, isSuccessResponse, isErrorWithCode, statusCodes} = await import('@react-native-google-signin/google-signin');
      GoogleSignin.configure({webClientId, iosClientId});
      try {
        await GoogleSignin.hasPlayServices();
        const result = await GoogleSignin.signIn();
        if (!isSuccessResponse(result)) return;
        if (!result.data.idToken) throw new Error('Missing Google token');
        await signInWithCredential(firebaseAuth(), GoogleAuthProvider.credential(result.data.idToken));
      } catch (e) {if (isErrorWithCode(e) && e.code === statusCodes.SIGN_IN_CANCELLED) return; throw e;}
    }),
    saveName: (name: string) => run(async () => {
      if (!validName(name)) {setError('Ime naj vsebuje od 1 do 80 znakov.'); return;}
      if (!firebaseAuth().currentUser) return;
      await updateProfile(firebaseAuth().currentUser!, {displayName:name.trim()}); refresh(v => v + 1); setNotice('Ime je shranjeno.');
    }),
    logout: () => run(async () => {
      await signOut(firebaseAuth());
      // Firebase is authoritative. Native account-picker cleanup cannot block logout.
      try {const {GoogleSignin} = await import('@react-native-google-signin/google-signin'); await GoogleSignin.signOut();} catch {}
    }),
  };
}
const Context = createContext<ReturnType<typeof useAuthState> | null>(null);
export function AuthProvider({children}: PropsWithChildren) {const auth = useAuthState(); return <Context.Provider value={auth}>{children}</Context.Provider>;}
export function useAuth() {const auth = useContext(Context); if (!auth) throw new Error('AuthProvider required'); return auth;}
