import { z } from 'zod';
import type { ScheduleWeather } from './forecast';
import { formatHikingDuration, formatSlovenianNumber } from './hiking-format';
import type { ScheduleResult } from './schedule';
import type { SelectedRouteSnapshot } from './selected-route';

// F5R: preparation without AI. Clothing and packing suggestions come from the fixed, tested rules below.
// Every item states the rule and the fact that triggered it. No network, no model, no randomness:
// the same route, schedule and forecast always give the same checklist.

/** Hiker preferences used by warnings (time budget), the F5P profile and new-plan seeds. */
export const PreparationPreferencesSchema = z.strictObject({
  experience: z.enum(['beginner', 'regular', 'experienced']).nullable(),
  availableMinutes: z.number().int().min(1).max(1440).nullable(),
});
export type PreparationPreferences = z.infer<typeof PreparationPreferencesSchema>;

/** F5R thresholds (docs/product/F5R_DETERMINISTIC_PREPARATION.md). They are deliberately conservative GUIDANCE for
 * what to consider packing, not safety requirements or guarantees. Changing one is a spec change. */
export const PREPARATION_RULES = {
  coldBelowC: 5,          // < 5 °C: warm layer, hat and gloves
  coolBelowC: 12,         // < 12 °C: extra warm layer
  hotFromC: 25,           // ≥ 25 °C: sun protection, more water
  rainFromPercent: 30,    // ≥ 30 %: waterproof jacket
  heavyRainFromPercent: 60, // ≥ 60 %: rain cover and dry spare clothes
  windFromKmh: 30,        // ≥ 30 km/h: windproof layer
  spareShirtFromAscentM: 600,
  polesFromAscentM: 800,
  mealFromHours: 4,
  powerBankFromHours: 6,
  daylightMarginMinutes: 60, // finishing within 60 min of sunset counts as a darkness risk
  waterLitresPerHour: 0.5,
  hotWaterLitresPerHour: 0.75,
  minWaterLitres: 1,
} as const;

export type ChecklistGroup = 'clothing' | 'gear';
/** Stable rule IDs. Packing progress is stored by these IDs, so renaming one is a data change. */
export const CHECKLIST_ITEM_IDS = ['footwear', 'shell', 'warm-layer', 'hat-gloves', 'sun', 'rain-cover', 'spare-shirt',
  'water', 'food', 'first-aid', 'phone', 'map', 'headlamp', 'poles'] as const;
export const ChecklistItemIdSchema = z.enum(CHECKLIST_ITEM_IDS);
export type ChecklistItemId = z.infer<typeof ChecklistItemIdSchema>;
/** `label` is the short text in the list; `detail` (UI2) is the full wording, shown with the reasons when it says more. */
export type ChecklistItem = {id: ChecklistItemId; group: ChecklistGroup; label: string; detail?: string; reasons: string[]};
export type ChecklistNote = 'NO_DEPARTURE' | 'NO_FORECAST' | 'WEATHER_UNAVAILABLE' | 'WEATHER_PARTIAL' | 'NO_TIMING' | 'NO_ELEVATION';
export type PreparationChecklist = {items: ChecklistItem[]; notes: ChecklistNote[]};

export const CHECKLIST_NOTE_TEXT: Record<ChecklistNote, string> = {
  NO_DEPARTURE: 'Ura odhoda ni določena, zato oblačila po vremenu niso vključena. Nastavi uro odhoda za predloge po napovedi.',
  NO_FORECAST: 'Napoved za to časovnico še ni naložena, zato oblačila po vremenu niso vključena.',
  WEATHER_UNAVAILABLE: 'Napoved ni na voljo, zato oblačila po vremenu niso vključena. To ne pomeni lepega vremena: pred odhodom preveri uradno napoved.',
  WEATHER_PARTIAL: 'Napoved je na voljo le za del točk; upoštevane so samo znane vrednosti. Drugje so razmere lahko drugačne.',
  NO_TIMING: 'Čas hoje za to pot ni znan, zato količina vode in hrane ni ocenjena po trajanju.',
  NO_ELEVATION: 'Podatek o vzponu ni na voljo, zato predlogi glede vzpona niso vključeni.',
};
export const CHECKLIST_DISCLAIMER = 'Seznam je sestavljen po stalnih, previdno nastavljenih pravilih iz poti, časovnice in napovedi (npr. dodatna plast pod 12 °C, nepremočljiva jakna od 30 % verjetnosti padavin, okoli 0,5 L vode na uro hoje). To so smernice, ne varnostne zahteve ali zagotovilo: prilagodi jih sebi, izkušnjam in razmeram ter pred odhodom preveri uradno napoved in stanje poti.';
/** Short line shown on the checklist card itself. */
export const CHECKLIST_GUIDANCE = 'Previdni predlogi, ne zagotovilo varnosti.';

export type ChecklistInput = {
  route: SelectedRouteSnapshot;
  schedule: ScheduleResult;
  /** Forecast for exactly this route and schedule, or null when none is loaded. */
  weather: ScheduleWeather | null;
  /** Walking estimate when there is no schedule (route figures at the chosen pace); ignored when the schedule is available. */
  walkingSeconds: number | null;
};

const clock = (iso: string) => iso.slice(11, 16);
const WATER_MORE = 'Ob vročini, večjem naporu ali brez možnosti dolivanja vzemi več.';
const deg = (value: number) => `${formatSlovenianNumber(Math.round(value))} °C`;
const roundUpHalf = (litres: number) => Math.ceil(litres * 2) / 2;
const decimal = (value: number) => formatSlovenianNumber(value, Number.isInteger(value) ? 0 : Number.isInteger(value * 10) ? 1 : 2);
const litresText = (litres: number) => `${decimal(litres)} L`;

function pointName(route: SelectedRouteSnapshot, schedule: ScheduleResult, index: number): string {
  const point = schedule.status === 'available' ? schedule.points.find(entry => entry.index === index) : undefined;
  if (!point) return `točka ${index + 1}`;
  return point.role === 'start' ? 'začetek' : point.role === 'end' ? 'cilj'
    : point.label ?? route.stops.find(stop => stop.waypointIndex === index)?.label ?? `vmesna točka ${index}`;
}

/** Pure F5R rule engine. Items are returned in a fixed display order. */
export function buildPreparationChecklist(input: ChecklistInput): PreparationChecklist {
  const {route, schedule} = input;
  const R = PREPARATION_RULES;
  const notes: ChecklistNote[] = [];
  const available = schedule.status === 'available' ? schedule : null;
  const walkingSeconds = available ? available.totals.adjustedWalkingSeconds : input.walkingSeconds;
  const breakSeconds = route.stops.reduce((sum, stop) => sum + stop.breakMinutes * 60, 0);
  const elapsedSeconds = available ? available.totals.elapsedSeconds : walkingSeconds === null ? null : walkingSeconds + breakSeconds;
  const elapsedHours = elapsedSeconds === null ? null : elapsedSeconds / 3600;
  const gain = route.stats.elevationGainMeters;

  // Weather is only used when it is a real forecast for this schedule. It is never guessed from the season.
  const weather = available && input.weather && input.weather.status !== 'unavailable' ? input.weather : null;
  if (!available) notes.push(schedule.status === 'unavailable' && schedule.reason === 'no_timing_model' ? 'NO_TIMING' : 'NO_DEPARTURE');
  else if (!input.weather) notes.push('NO_FORECAST');
  else if (input.weather.status === 'unavailable') notes.push('WEATHER_UNAVAILABLE');
  else if (input.weather.status === 'partial') notes.push('WEATHER_PARTIAL');
  if (walkingSeconds === null && !notes.includes('NO_TIMING')) notes.push('NO_TIMING');
  if (gain === null) notes.push('NO_ELEVATION');

  const at = (point: {pointIndex: number; at: string}) => `${pointName(route, schedule, point.pointIndex)}, ${clock(point.at)}`;
  const points = weather?.points ?? [];
  const coldest = points.length ? points.reduce((a, b) => b.temperatureC < a.temperatureC ? b : a) : null;
  const warmest = points.length ? points.reduce((a, b) => b.temperatureC > a.temperatureC ? b : a) : null;
  const wettest = points.length ? points.reduce((a, b) => b.precipitationProbability > a.precipitationProbability ? b : a) : null;
  const windiest = points.length ? points.reduce((a, b) => b.windSpeedKmh > a.windSpeedKmh ? b : a) : null;
  const hot = warmest !== null && warmest.temperatureC >= R.hotFromC;
  const rain = wettest !== null && wettest.precipitationProbability >= R.rainFromPercent;
  const wind = windiest !== null && windiest.windSpeedKmh >= R.windFromKmh;

  const items: ChecklistItem[] = [];
  const add = (id: ChecklistItemId, group: ChecklistGroup, label: string, reasons: string[], detail?: string) => items.push({id, group, label, ...(detail ? {detail} : {}), reasons});

  // Clothing
  add('footwear', 'clothing', 'Pohodni čevlji', ['Osnovna oprema za vsak pohod.'], 'Pohodni čevlji z oprijemljivim podplatom');
  const shellReasons = ['V gorah se vreme hitro spremeni.'];
  if (rain) shellReasons.push(`Verjetnost padavin do ${formatSlovenianNumber(Math.round(wettest!.precipitationProbability))} % (${at(wettest!)}).`);
  if (wind) shellReasons.push(`Veter do ${formatSlovenianNumber(Math.round(windiest!.windSpeedKmh))} km/h (${at(windiest!)}).`);
  if (rain) add('shell', 'clothing', 'Nepremočljiva jakna', shellReasons);
  else add('shell', 'clothing', 'Vetrovka', shellReasons, 'Vetrovka ali lahka jakna');
  if (coldest && coldest.temperatureC < R.coolBelowC) {
    const reason = `Najnižja napoved na poti: ${deg(coldest.temperatureC)} (${at(coldest)}).`;
    const cold = coldest.temperatureC < R.coldBelowC;
    add('warm-layer', 'clothing', 'Topla plast', [reason], cold ? 'Topla plast (flis ali puhovka)' : 'Dodatna topla plast (flis ali pulover)');
    if (cold) add('hat-gloves', 'clothing', 'Kapa in rokavice', [reason]);
  }
  if (hot) add('sun', 'clothing', 'Zaščita pred soncem', [`Najvišja napoved na poti: ${deg(warmest!.temperatureC)} (${at(warmest!)}).`],
    'Zaščita pred soncem: pokrivalo, sončna očala in krema');
  if (wettest && wettest.precipitationProbability >= R.heavyRainFromPercent) {
    add('rain-cover', 'clothing', 'Prevleka in suha oblačila',
      [`Verjetnost padavin do ${formatSlovenianNumber(Math.round(wettest.precipitationProbability))} % (${at(wettest)}).`],
      'Prevleka za nahrbtnik in suha rezervna oblačila');
  }
  if (gain !== null && gain >= R.spareShirtFromAscentM) {
    add('spare-shirt', 'clothing', 'Rezervna majica', [`Vzpon ${formatSlovenianNumber(Math.round(gain))} m: po vzponu se preobleci v suho.`]);
  }

  // Gear
  if (walkingSeconds !== null) {
    const rate = hot ? R.hotWaterLitresPerHour : R.waterLitresPerHour;
    const litres = Math.max(R.minWaterLitres, roundUpHalf(walkingSeconds / 3600 * rate));
    const reasons = [`Groba ocena: ≈ ${formatHikingDuration(walkingSeconds)} hoje × ${decimal(rate)} L na uro, najmanj ${litresText(R.minWaterLitres)}.`];
    if (hot) reasons.push(`Toplo do ${deg(warmest!.temperatureC)}: več vode na uro.`);
    reasons.push(WATER_MORE);
    add('water', 'gear', `Voda: okoli ${litresText(litres)}`, reasons);
  } else {
    add('water', 'gear', `Voda: okoli ${litresText(R.minWaterLitres)}`, ['Čas hoje ni znan, zato je to le osnovna količina.', WATER_MORE]);
  }
  const long = elapsedHours !== null && elapsedHours >= R.mealFromHours;
  add('food', 'gear', long ? 'Obrok in prigrizki' : 'Prigrizek', [long
    ? `Pohod z odmori traja ≈ ${formatHikingDuration(elapsedSeconds!)}.`
    : 'Za energijo med hojo.']);
  add('first-aid', 'gear', 'Prva pomoč', ['Osnovna oprema za vsak pohod.'], 'Osnovna prva pomoč (obliži, povoj, osebna zdravila)');
  const veryLong = elapsedHours !== null && elapsedHours >= R.powerBankFromHours;
  if (veryLong) add('phone', 'gear', 'Telefon in prenosna baterija', ['Klic v sili: 112.', `Pohod z odmori traja ≈ ${formatHikingDuration(elapsedSeconds!)}.`], 'Napolnjen telefon in prenosna baterija');
  else add('phone', 'gear', 'Napolnjen telefon', ['Klic v sili: 112.']);
  // UI2: on every list (user decision, 2026-12-24).
  add('map', 'gear', 'Zemljevid', ['Osnovna oprema za vsak pohod. Zemljevid v aplikaciji brez povezave morda ne bo na voljo.'], 'Zemljevid območja, ki deluje brez povezave (papirni ali v telefonu)');
  const dark = darknessReasons(available, input.weather);
  if (dark.length) add('headlamp', 'gear', 'Čelna svetilka', dark);
  if (gain !== null && gain >= R.polesFromAscentM) {
    add('poles', 'gear', 'Pohodne palice', [`Vzpon ${formatSlovenianNumber(Math.round(gain))} m: palice razbremenijo kolena pri sestopu.`], 'Pohodne palice (priporočeno)');
  }
  return {items, notes};
}

/** Start before sunrise, or finish after (or within the margin before) sunset, at the point's own date and zone. */
function darknessReasons(schedule: Extract<ScheduleResult, {status: 'available'}> | null, weather: ScheduleWeather | null): string[] {
  if (!schedule || !weather || weather.status === 'unavailable') return [];
  const reasons: string[] = [];
  const sunFor = (index: number, iso: string) => weather.daily.find(day => day.pointIndex === index && day.date === iso.slice(0, 10))
    ?? weather.daily.find(day => day.pointIndex === 0 && day.date === iso.slice(0, 10));
  const start = schedule.points[0];
  const startSun = start ? sunFor(start.index, start.departure) : undefined;
  if (start && startSun && Date.parse(start.departure) < Date.parse(startSun.sunrise)) {
    reasons.push(`Odhod ${clock(start.departure)}, sončni vzhod ${clock(startSun.sunrise)}.`);
  }
  const end = schedule.points[schedule.points.length - 1];
  const endSun = end ? sunFor(end.index, schedule.completion) : undefined;
  if (endSun && Date.parse(schedule.completion) > Date.parse(endSun.sunset) - PREPARATION_RULES.daylightMarginMinutes * 60000) {
    reasons.push(`Prihod ≈ ${clock(schedule.completion)}, sončni zahod ${clock(endSun.sunset)}.`);
  }
  return reasons;
}
