import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AppState } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { HikerProfileSchema, answersOf, buildProfile, emptyAnswers, readProfile,
  type HikerAnswers, type HikerProfile, type OnboardingStatus } from '@walkie/shared';
import { fetchProfile, saveProfile } from './cloud';

/**
 * F5P profile state of ONE account (mounted keyed by uid).
 * - loading: first answer not known yet (at most LOADING_LIMIT_MS, then `unknown`).
 * - needs-onboarding: the server definitively has no record and this device has none either.
 * - ready: a record exists (completed or skipped) — onboarding never shows automatically again.
 * - unknown: no record could be read (offline/error). The app opens; onboarding is NOT shown on an error.
 * Saving never blocks: the device copy is written first, the cloud copy is retried until it lands.
 */
export type ProfileStatus = 'loading' | 'needs-onboarding' | 'ready' | 'unknown';
export type EditorRequest = {mode: 'all'} | {mode: 'single'; step: QuestionStep};
export type QuestionStep = 'home' | 'areas' | 'experience' | 'rhythm';
type Cache = {profile: HikerProfile; pending: boolean};

export const LOADING_LIMIT_MS = 4000;
const DEADLINE_MS = 12000;
const cacheKey = (uid: string) => `walkie-f5p:${encodeURIComponent(uid)}:profile`;
async function deadline<T>(operation: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {return await Promise.race([operation, new Promise<never>((_, reject) => {timer = setTimeout(() => reject(new Error('profile/timeout')), DEADLINE_MS);})]);}
  finally {clearTimeout(timer);}
}
function readCache(raw: string | null): Cache | null {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as {profile?: unknown; pending?: unknown};
    const profile = HikerProfileSchema.safeParse(value.profile);
    return profile.success ? {profile: profile.data, pending: value.pending === true} : null;
  } catch {return null;}
}

function useProfileState(uid: string) {
  const [status, setStatus] = useState<ProfileStatus>('loading');
  const [profile, setProfile] = useState<HikerProfile | null>(null);
  const [pending, setPending] = useState(false);
  const [editor, setEditor] = useState<EditorRequest | null>(null);
  const alive = useRef(true);
  const current = useRef<Cache | null>(null);
  const syncing = useRef(false);

  const apply = useCallback(async (next: Cache) => {
    current.current = next;
    try {await AsyncStorage.setItem(cacheKey(uid), JSON.stringify(next));} catch { /* the in-memory copy still applies */ }
    if (!alive.current) return;
    setProfile(next.profile); setPending(next.pending); setStatus('ready');
  }, [uid]);

  /** Push a pending local write, then adopt a newer remote copy. Never throws. */
  const sync = useCallback(async () => {
    if (syncing.current || !alive.current) return;
    syncing.current = true;
    try {
      const local = current.current;
      if (local?.pending) {
        await deadline(saveProfile(uid, local.profile));
        if (current.current === local) await apply({profile: local.profile, pending: false});
      }
      const remote = await deadline(fetchProfile(uid));
      if (!alive.current) return;
      const mine = current.current;
      if (remote.kind === 'found') {
        const theirs = readProfile(remote.data);
        if (theirs && !mine?.pending && (!mine || theirs.updatedAt > mine.profile.updatedAt)) await apply({profile: theirs, pending: false});
        else if (!mine && !theirs) await apply({profile: buildProfile(emptyAnswers(), 'skipped', new Date()), pending: false});
      } else if (!mine) {
        // Definitive "no record": onboarding, but only while the user has not entered the app on an unknown state.
        setStatus(value => value === 'loading' ? 'needs-onboarding' : value);
      }
    } catch {
      if (alive.current) setStatus(value => value === 'loading' ? 'unknown' : value);
    } finally {syncing.current = false;}
  }, [uid, apply]);

  useEffect(() => {
    alive.current = true;
    const limit = setTimeout(() => {if (alive.current) setStatus(value => value === 'loading' ? 'unknown' : value);}, LOADING_LIMIT_MS);
    void (async () => {
      let cached: Cache | null = null;
      try {cached = readCache(await AsyncStorage.getItem(cacheKey(uid)));} catch { /* treated as no cache */ }
      if (!alive.current) return;
      if (cached) {current.current = cached; setProfile(cached.profile); setPending(cached.pending); setStatus('ready');}
      await sync();
    })();
    const subscription = AppState.addEventListener('change', state => {if (state === 'active') void sync();});
    return () => {alive.current = false; clearTimeout(limit); subscription.remove();};
  }, [uid, sync]);

  const save = useCallback(async (answers: HikerAnswers, onboarding: OnboardingStatus) => {
    const next = buildProfile(answers, onboarding, new Date(), current.current?.profile ?? null);
    await apply({profile: next, pending: true});
    void sync();
  }, [apply, sync]);

  return useMemo(() => ({
    status, profile, pending, answers: answersOf(profile), editor,
    /** Finish or skip the questions (first run or re-run). */
    save,
    /** Change answers in Profile; keeps the onboarding status. */
    update: (answers: HikerAnswers) => save(answers, current.current?.profile.onboarding.status ?? 'skipped'),
    /** Clear every answer but keep the record, so onboarding does not re-appear by itself. */
    reset: () => save(emptyAnswers(), current.current?.profile.onboarding.status ?? 'skipped'),
    openEditor: (request: EditorRequest) => setEditor(request),
    closeEditor: () => setEditor(null),
    retry: () => void sync(),
  }), [status, profile, pending, editor, save, sync]);
}

export type HikerProfileContextValue = ReturnType<typeof useProfileState>;
const Context = createContext<HikerProfileContextValue | null>(null);

export function HikerProfileProvider({uid, children}: {uid: string; children: ReactNode}) {
  const value = useProfileState(uid);
  return <Context.Provider value={value}>{children}</Context.Provider>;
}
export function useHikerProfile(): HikerProfileContextValue {
  const value = useContext(Context);
  if (!value) throw new Error('useHikerProfile requires HikerProfileProvider.');
  return value;
}
/** For screens that also render outside the signed-in app (tests, previews): null means "no personalization". */
export const useOptionalHikerProfile = () => useContext(Context);

/** D4: the seed of a NEW plan. Existing saved plans keep their own stored pace. */
export function usePlanSeed(): {pace: HikerProfile['pace']; experience: HikerProfile['experience']} {
  const profile = useContext(Context)?.profile ?? null;
  return useMemo(() => ({pace: profile?.pace ?? null, experience: profile?.experience ?? null}), [profile?.pace, profile?.experience]);
}
