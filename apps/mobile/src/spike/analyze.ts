import type { SpikeEvent } from './log';

// F7-0 spike only. Turns the raw log into a short report WITHOUT coordinates, so the tester can share the summary freely.
const quantile = (sorted: number[], q: number) => sorted.length === 0 ? null : sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))]!;
export const parseLog = (text: string): SpikeEvent[] => text.split('\n').flatMap(line => {
  if (!line.trim()) return [];
  try { const value = JSON.parse(line) as SpikeEvent; return typeof value.t === 'number' && typeof value.launch === 'string' ? [value] : []; } catch { return []; }
});

export type GapReport = {fromTs: number; toTs: number; seconds: number; appStateAtStart: string; appStateAtEnd: string; launchChanged: boolean};
export type SourceReport = {
  src: 'watch' | 'task'; fixes: number; byAppState: Record<string, number>; firstTs: number | null; lastTs: number | null;
  intervalSeconds: {median: number | null; p95: number | null; max: number | null};
  accuracyMeters: {median: number | null; p90: number | null; max: number | null};
  gaps: GapReport[];
};
export const GAP_SECONDS = 30;

export function analyze(events: readonly SpikeEvent[]) {
  const sources = (['watch', 'task'] as const).map((src): SourceReport => {
    const fixes = events.filter(e => e.kind === 'fix' && e.src === src && typeof e.ts === 'number').sort((a, b) => a.ts! - b.ts!);
    const byAppState: Record<string, number> = {};
    for (const fix of fixes) byAppState[fix.appState] = (byAppState[fix.appState] ?? 0) + 1;
    const intervals: number[] = []; const gaps: GapReport[] = [];
    for (let i = 1; i < fixes.length; i++) {
      const seconds = (fixes[i]!.ts! - fixes[i - 1]!.ts!) / 1000;
      intervals.push(seconds);
      if (seconds > GAP_SECONDS) gaps.push({fromTs: fixes[i - 1]!.ts!, toTs: fixes[i]!.ts!, seconds: Math.round(seconds), appStateAtStart: fixes[i - 1]!.appState,
        appStateAtEnd: fixes[i]!.appState, launchChanged: fixes[i - 1]!.launch !== fixes[i]!.launch});
    }
    const sortedIntervals = [...intervals].sort((a, b) => a - b);
    const accuracies = fixes.flatMap(f => typeof f.acc === 'number' && f.acc >= 0 ? [f.acc] : []).sort((a, b) => a - b);
    return {src, fixes: fixes.length, byAppState, firstTs: fixes[0]?.ts ?? null, lastTs: fixes.at(-1)?.ts ?? null,
      intervalSeconds: {median: quantile(sortedIntervals, 0.5), p95: quantile(sortedIntervals, 0.95), max: sortedIntervals.at(-1) ?? null},
      accuracyMeters: {median: quantile(accuracies, 0.5), p90: quantile(accuracies, 0.9), max: accuracies.at(-1) ?? null}, gaps};
  });
  const launches = [...new Set(events.map(e => e.launch))];
  return {sources, launches: launches.length, marks: events.filter(e => e.kind === 'mark').map(e => ({t: e.t, launch: e.launch, appState: e.appState, note: e.note ?? ''}))};
}

const clock = (ms: number) => new Date(ms).toISOString().slice(11, 19);
const num = (value: number | null, digits = 1) => value === null ? '-' : value.toFixed(digits);
/** A plain-text report: counts, timings, gaps and marks only. No coordinates. */
export function report(events: readonly SpikeEvent[]): string {
  const result = analyze(events);
  const lines = [`Process launches (distinct launch ids): ${result.launches}`];
  for (const s of result.sources) {
    lines.push('', `${s.src === 'watch' ? 'watchPositionAsync (JS)' : 'startLocationUpdatesAsync (task)'}: ${s.fixes} fixes`);
    if (!s.fixes) continue;
    lines.push(`  by app state: ${Object.entries(s.byAppState).map(([k, v]) => `${k}=${v}`).join(', ')}`,
      `  period: ${clock(s.firstTs!)}–${clock(s.lastTs!)} UTC`,
      `  interval s: median ${num(s.intervalSeconds.median)}, p95 ${num(s.intervalSeconds.p95)}, max ${num(s.intervalSeconds.max, 0)}`,
      `  accuracy m: median ${num(s.accuracyMeters.median)}, p90 ${num(s.accuracyMeters.p90)}, max ${num(s.accuracyMeters.max, 0)}`,
      `  gaps > ${GAP_SECONDS} s: ${s.gaps.length}`);
    for (const g of s.gaps.slice(0, 12)) lines.push(`    ${clock(g.fromTs)}→${clock(g.toTs)} (${g.seconds} s) ${g.appStateAtStart}→${g.appStateAtEnd}${g.launchChanged ? ' NEW PROCESS' : ''}`);
  }
  lines.push('', 'Marks:');
  for (const m of result.marks) lines.push(`  ${clock(m.t)} [${m.launch.slice(-4)} ${m.appState}] ${m.note}`);
  return lines.join('\n');
}
