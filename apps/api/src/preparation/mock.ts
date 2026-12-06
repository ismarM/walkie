import { PreparationContextSchema, formatHikingDistance, formatHikingDuration } from '@walkie/shared';

/** Synthetic Slovenian examples, never a real model response. No I/O or credentials. */
export async function generateMockPreparation(context: unknown): Promise<string> {
  const data = PreparationContextSchema.parse(context);
  const schedule = data.schedule;
  const time = (iso: string) => iso.slice(11, 16);
  const walking = schedule.status === 'available' ? schedule.totals.adjustedWalkingSeconds : data.route.providerWalkingSeconds;
  return JSON.stringify({
    summary: `Demonstracijski predlog: pot meri ${formatHikingDistance(data.route.distanceMeters)}${walking === null ? '' : `, približen čas hoje je ${formatHikingDuration(walking)}`}${schedule.status === 'available' ? `, prihod okoli ${time(schedule.completion)}` : ''}.`,
    equipment: [{item: 'Primerna pohodna obutev', reason: 'Pred odhodom preverite obutev in drugo opremo.'}, {item: 'Voda in prigrizek', reason: 'Načrtovani odmori trajajo dlje, če ste utrujeni.'}],
    tips: ['Časi so približna ocena; načrt prilagodite svojim izkušnjam in pripravljenosti.',
      data.preferences.experience === 'beginner' ? 'Kot začetnik se pred odhodom seznanite z načrtom in svojimi omejitvami.' : 'Preverite uradno napoved in stanje poti.'],
    weatherConsiderations: data.weather.status === 'unavailable' ? [] : ['Pred izbiro oblačil preglejte priložene urne napovedi za točke na poti in uradno napoved.'],
    stopNotes: data.stops.slice(0, 3).map(stop => ({pointIndex: stop.pointIndex, note: 'Razmislite o odmoru tukaj, če dostop in razmere to dopuščajo.'})),
    warnings: ['Predvideni čas ne upošteva vaše telesne pripravljenosti.'],
    limitations: ['To je sintetičen demonstracijski odgovor brez uporabe modela UI.', 'Ta odgovor ne ocenjuje trenutnega stanja poti.'],
  });
}
