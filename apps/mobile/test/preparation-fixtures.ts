import { PreparationDto, type PreparationRequest, type PreparationResponse } from '@walkie/shared';
import type { PreparationResult } from '../src/preparation-api';

// Synthetic fixtures only, including the Mistral-source variant; never live evidence.
export const preparationInput: PreparationRequest = {
  schemaVersion: 1, requestId: 'preparation_1',
  hike: {start: {latitude: 46, longitude: 14}, end: {latitude: 47, longitude: 15}, date: '2026-11-12'},
  preferences: {experience: null, availableMinutes: null},
};
export function preparationFixture(input = preparationInput, source: PreparationResponse['source'] = 'mock'): PreparationResponse {
  return {
    schemaVersion: 1, requestId: input.requestId, source,
    context: {
      hike: input.hike, preferences: input.preferences,
      route: {distanceMeters: 5200, durationSeconds: 7200, elevationGainMeters: 140},
      weather: {status: 'available', samples: [{...input.hike.start, date: input.hike.date, temperatureC: 8, precipitationProbability: 30, windSpeedKmh: 12}]},
      pointsOfInterest: {status: 'available', items: [{id: 'osm-node-123', name: 'Testna koča', type: 'mountain_hut'}], omittedCount: 0},
    },
    suggestions: {
      summary: 'Pripravite se na pohod in odmore.',
      equipment: [{item: 'Pohodni čevlji', reason: 'Izberite obutev za načrtovano hojo.'}],
      tips: ['Pred odhodom preverite načrt.'],
      weatherConsiderations: ['Preverite uradno vremensko napoved.'],
      poiSuggestions: [{poiId: 'osm-node-123', suggestion: 'Pred obiskom preverite dostop.'}],
      warnings: ['Predlogi ne potrjujejo varnosti poti.'],
      limitations: ['Trenutno stanje poti ni preverjeno.'],
    }, noticeCodes: [],
  };
}
export function preparationResult(input = preparationInput, source: PreparationResponse['source'] = 'mock'): PreparationResult {
  const response = preparationFixture(input, source);
  return {...response, dto: PreparationDto.fromUnknown(response.suggestions)};
}

// Rich layout fixture only. Never served by the API or labelled as real Mistral.
export function representativePreparationResult(input = preparationInput): PreparationResult {
  const response = preparationResult(input, 'mock');
  const equipment = [
    {item:'Pohodni čevlji',reason:'Preverite obutev pred vzorčnim pohodom.'},
    {item:'Voda',reason:'Količino prilagodite dejanskim potrebam.'},
    {item:'Vetroodporna jakna',reason:'Preverite oblačila za izbrane razmere.'},
    {item:'Komplet prve pomoči',reason:'Preverite vsebino kompleta.'},
    {item:'Prigrizek',reason:'Izberite hrano glede na svoje potrebe.'},
    {item:'Dodatna suha oblačila v zaščitni vreči',reason:'Suha oblačila naj ostanejo zaščitena.'},
  ];
  response.suggestions = {...response.suggestions,equipment};
  response.dto = PreparationDto.fromUnknown(response.suggestions);
  return response;
}
