import { Text } from 'react-native';
import { CHECKLIST_DISCLAIMER, PACE_NOTE, SCHEDULE_WARNING_TEXT, type ScheduleWeather, type SelectedRouteSnapshot } from '@walkie/shared';
import { Disclosure } from '../components/ui';
import { typography } from '../theme';

/** "Viri in omejitve": how the times, the forecast and the list were made, and what they do not say. */
export function PreparationDetails({route, weather, timed, lineNote, lineSources}: {route: SelectedRouteSnapshot; weather: ScheduleWeather | null; timed: boolean; lineNote?: string | undefined; /** Replaces the standard list of sources. */ lineSources?: string | undefined}) {
  return <Disclosure title="Viri in omejitve">
    {timed && <Text style={typography.caption}>{SCHEDULE_WARNING_TEXT.ESTIMATE_APPROXIMATE} {PACE_NOTE}</Text>}
    {lineNote && <Text style={typography.caption}>{lineNote}</Text>}
    <Text style={typography.caption}>{CHECKLIST_DISCLAIMER}</Text>
    <Text style={typography.caption}>Priprava uporablja točno izbrano pot (točke, odseke, postanke in odmore), čas odhoda in urne napovedi ob prihodih. Pot se pri tem ne izračuna znova. Umetna inteligenca se ne uporablja.</Text>
    <Text style={typography.caption}>{route.stats.statsSource === 'catalogue-geometry'
      ? route.durationModel ? 'Ocena trajanja: izračun iz dolžine, vzpona in spusta izmerjene poti (12 min/km, 12 min na 100 m vzpona, 5 min na 100 m spusta), prilagojen izbranemu tempu. Približno: pri preverjanju na 91 poteh je bila ocena v 8 od 10 primerov znotraj ±25 % objavljenih slovenskih časov, v povprečju je nekoliko počasnejša (okoli +5 %). Preverjanje temelji večinoma na enem viru objavljenih časov. Ne upošteva razmer, tehničnih odsekov ali tvoje kondicije.'
        : 'Ocena trajanja za to pot ni na voljo, zato je ne prikazujemo.'
      : `Ocena trajanja: ${route.stats.statsSource === 'ors' ? 'ocena poti openrouteservice' : 'izračun iz GPX'}, prilagojena izbranemu tempu (približno, ni preverjena).`}</Text>
    {weather && weather.status !== 'unavailable' && <Text style={typography.caption}>Napoved: Open-Meteo, urne vrednosti ob prihodih na točke; pridobljeno {weather.retrievedAt.slice(0, 16).replace('T', ' ')} UTC.</Text>}
    <Text style={typography.caption}>{lineSources ?? (route.geometryOrigin === 'catalogue-osm' ? 'Viri: pot iz kataloga (OpenStreetMap, višine GURS) · Open-Meteo · © OpenStreetMap contributors. Pot je nepregledana.' : 'Viri: openrouteservice · Open-Meteo · © OpenStreetMap contributors.')}</Text>
    <Text style={typography.caption}>Podatki o točkah ne potrjujejo dostopa, odpiralnega časa, varnosti vode ali razpoložljivosti zavetja.</Text>
  </Disclosure>;
}
