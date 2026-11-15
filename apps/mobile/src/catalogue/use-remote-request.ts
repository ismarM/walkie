import { useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { catalogueError } from './remote';
export type RemoteStatus = 'idle' | 'loading' | 'success' | 'cancelled' | 'error';
export function useRemoteRequest<T>(initial: T, active = true) {
  const [value, setValue] = useState(initial);
  const [status, setStatus] = useState<RemoteStatus>('idle');
  const [error, setError] = useState<string | null>(null);
  const current = useRef<{key: string; controller: AbortController} | null>(null);
  const alive = useRef(true);
  const activeRef = useRef(active); activeRef.current = active;
  function cancel() {
    const pending = current.current;
    current.current = null; pending?.controller.abort();
    if (pending && alive.current) setStatus('cancelled');
  }
  function reset() {cancel(); setValue(initial); setStatus('idle'); setError(null);}
  useEffect(() => {if (!active) cancel();}, [active]);
  useEffect(() => {
    alive.current = true;
    const subscription = AppState.addEventListener('change', state => {if (state !== 'active') cancel();});
    return () => {alive.current = false; const pending = current.current; current.current = null;
      pending?.controller.abort(); subscription?.remove();};
  }, []);
  async function run(key: string, job: (signal: AbortSignal, emit: (value: T) => void) => Promise<void>) {
    if (!activeRef.current || current.current?.key === key) return;
    cancel();
    const request = {key, controller: new AbortController()}; current.current = request;
    setValue(initial); setError(null); setStatus('loading');
    const valid = () => alive.current && activeRef.current && current.current === request;
    try {
      await job(request.controller.signal, next => {if (valid()) setValue(next);});
      if (valid()) setStatus('success');
    } catch (failure) {
      if (valid()) {setError(catalogueError(failure)); setStatus('error');}
    } finally {if (current.current === request) current.current = null;}
  }
  return {value, status, error, run, cancel, reset};
}
