import { formatHikingDistance, formatHikingDuration, formatSlovenianNumber, planDay, type PlanFigures, type StoredPlan } from '@walkie/shared';
import { myRoutesStrings as t } from '../strings';

// UI1 display text. Pure, so it is unit-tested without React Native. A missing figure is left out, never estimated.
export type Line = {text: string; spoken: string};

export function figuresLine(figures: PlanFigures): Line {
  const parts = [
    {text: formatHikingDistance(figures.distanceMeters), spoken: `Dolžina: ${formatHikingDistance(figures.distanceMeters)}`},
    ...(figures.ascentMeters === null ? [] : [{text: `↑ ${formatSlovenianNumber(Math.round(figures.ascentMeters))} m`, spoken: `Vzpon: ${formatSlovenianNumber(Math.round(figures.ascentMeters))} m`}]),
    ...(figures.walkingSeconds === null ? [] : [{text: `≈ ${formatHikingDuration(figures.walkingSeconds)}`, spoken: `Čas hoje: približno ${formatHikingDuration(figures.walkingSeconds)}`}]),
  ];
  return {text: parts.map(part => part.text).join(' · '), spoken: parts.map(part => part.spoken).join('. ')};
}

/** "Sobota, 15. 5. 2027 · odhod 8.00". The date and time are the stored local digits. */
export function planDateLabel(stored: StoredPlan): string {
  const day = planDay(stored);
  if (!day) return t.undated;
  const [year, month, date] = day.date.split('-').map(Number) as [number, number, number];
  const weekday = new Intl.DateTimeFormat('sl-SI', {weekday: 'long', timeZone: 'UTC'}).format(new Date(Date.UTC(year, month - 1, date)));
  const label = `${weekday.charAt(0).toLocaleUpperCase('sl-SI')}${weekday.slice(1)}, ${date}. ${month}. ${year}`;
  return day.time === null ? label : `${label} · ${t.departure(`${Number(day.time.slice(0, 2))}.${day.time.slice(3)}`)}`;
}
