import { useEffect, useRef } from 'react';
import type { RouteDraftSession } from './use-route-draft';

// UI6 §4. The openrouteservice key is shared by everyone who uses the app: 40 routes a minute, 2,000 a day.
/** Time without a change of points before a calculation starts. */
export const SETTLE_MS = 1000;
/** Least time between two automatic starts on one phone. */
export const MIN_INTERVAL_MS = 3000;
/** How long to wait from now, `lastStart` being the previous automatic start (null if there was none). */
export const autoDelay = (now: number, lastStart: number | null) => Math.max(SETTLE_MS, lastStart === null ? 0 : lastStart + MIN_INTERVAL_MS - now);

/** Calculates by itself after the last change, while "Nova pot" is on screen. A failed calculation is never repeated here:
 * its status is `error` until the user changes a point or asks again. Known results are already in the draft, so nothing is asked twice. */
export function useAutoCalculate(session: RouteDraftSession, active: boolean) {
  const lastStart = useRef<number | null>(null);
  const calculate = useRef(session.calculate); calculate.current = session.calculate;
  const {points} = session.draft, waiting = active && session.pending && !session.loading;
  useEffect(() => {
    if (!waiting) return;
    const timer = setTimeout(() => { lastStart.current = Date.now(); void calculate.current(); }, autoDelay(Date.now(), lastStart.current));
    return () => clearTimeout(timer);
  }, [waiting, points]);
}
