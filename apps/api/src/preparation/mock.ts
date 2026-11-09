import { PreparationContextSchema } from '@walkie/shared';

/** Synthetic Slovenian examples, never a real model response. No I/O or credentials. */
export async function generateMockPreparation(context: unknown): Promise<string> {
  const data = PreparationContextSchema.parse(context);
  const minutes = data.route.durationSeconds / 60;
  return JSON.stringify({
    summary: `Demonstracijski predlog za ${data.hike.date}: načrtovana pot meri ${data.route.distanceMeters} m, predvidena hoja traja ${minutes} min.`,
    equipment: [{item: 'Primerna pohodna obutev', reason: 'Pred odhodom preverite obutev in drugo opremo.'}],
    tips: [
      data.preferences.availableMinutes === null
        ? 'Predvidenemu času hoje dodajte čas za odmore.'
        : `Razpoložljivih ${data.preferences.availableMinutes} min primerjajte s predvideno hojo (${minutes} min) in dodajte odmore.`,
      data.preferences.experience === 'beginner'
        ? 'Kot začetnik se pred odhodom seznanite z načrtom in svojimi omejitvami.'
        : 'Načrt prilagodite svojim izkušnjam in pripravljenosti.',
    ],
    weatherConsiderations: data.weather.status === 'available'
      ? ['Pred izbiro oblačil preglejte priložene dnevne najvišje napovedane vrednosti in uradno napoved.'] : [],
    poiSuggestions: data.pointsOfInterest.items.slice(0, 3).map(poi => ({
      poiId: poi.id, suggestion: 'Razmislite o odmoru tukaj, če dostop in razmere to dopuščajo.',
    })),
    warnings: ['Predvideni čas hoje ne upošteva vaše telesne pripravljenosti.'],
    limitations: ['To je sintetičen demonstracijski odgovor brez uporabe modela UI.', 'Ta odgovor ne ocenjuje trenutnega stanja poti.'],
  });
}
