import { formatHikingDistance, formatHikingDuration, formatSlovenianNumber, planDay, type StoredPlan } from '@walkie/shared';
import { clockLabel, longDateLabel } from '../plan-schedule';
import { myRoutesStrings as t } from '../strings';

// UI1 display text. Pure, so it is unit-tested without React Native. A missing figure is left out, never estimated.
export type Line = {text: string; spoken: string};

export type RouteFigures = {distanceMeters: number | null; ascentMeters: number | null; walkingSeconds: number | null; /** A published time can be a range. */ walkingUpperSeconds?: number | null};

export const walkingLabel = (seconds: number, upperSeconds?: number | null) =>
  upperSeconds ? `${formatSlovenianNumber(seconds / 60)}–${formatSlovenianNumber(upperSeconds / 60)} min` : formatHikingDuration(seconds);
export function figuresLine(figures: RouteFigures): Line {
  const parts: Line[] = [];
  if (figures.distanceMeters !== null) { const value = formatHikingDistance(figures.distanceMeters); parts.push({text: value, spoken: `Dolžina: ${value}`}); }
  if (figures.ascentMeters !== null) { const value = `${formatSlovenianNumber(Math.round(figures.ascentMeters))} m`; parts.push({text: `↑ ${value}`, spoken: `Vzpon: ${value}`}); }
  if (figures.walkingSeconds !== null) { const value = walkingLabel(figures.walkingSeconds, figures.walkingUpperSeconds); parts.push({text: `≈ ${value}`, spoken: `Čas hoje: približno ${value}`}); }
  return {text: parts.map(part => part.text).join(' · '), spoken: parts.map(part => part.spoken).join('. ')};
}

/** "Sobota, 15. 5. 2027 · odhod 8.00". The date and time are the stored local digits. */
export function planDateLabel(stored: StoredPlan): string {
  const day = planDay(stored);
  if (!day) return t.undated;
  const label = longDateLabel(day.date);
  return day.time === null ? label : `${label} · ${t.departure(clockLabel(`${day.date}T${day.time}`))}`;
}
