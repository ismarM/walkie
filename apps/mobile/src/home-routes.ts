import { HikePlanRequestSchema, formatHikingDistance, formatHikingDuration, formatSlovenianNumber, type GeoPoint } from '@walkie/shared';

// Editorial content only. No network, React or API response fixtures in this module.
// Published itinerary estimates must never be substituted for a calculated plan.
export type RouteDifficulty = {level: 'easy' | 'demanding' | 'very-demanding'; sourceUrl: string; classification: string}
  | {level: 'unknown'};

export interface HomeRoute {
  id: string;
  name: string;
  region: string;
  description: string;
  itinerary: string;
  durationSeconds: number;
  durationUpperSeconds?: number;
  distanceMeters?: number;
  ascentMeters?: number;
  summitMeters?: number;
  tag: string;
  difficulty: RouteDifficulty;
  regional: boolean;
  source: { name: string; url: string; checked: string };
  photo: { author: string; title: string; url: string; license: string; licenseUrl: string };
  preset: { start: GeoPoint; end: GeoPoint; sources: readonly string[] } | null;
}

export const homeRoutes: readonly HomeRoute[] = [
  {
    id: 'lovrenska-jezera', name: 'Lovrenška jezera', region: 'Pohorje',
    description: 'Po poteh Pohorja do jezerc med ruševjem in lesenih stezic nad barjem.',
    itinerary: 'Lovrenc na Pohorju → Lovrenška jezera · enosmerno',
    durationSeconds: 12900, distanceMeters: 10420, ascentMeters: 1050,
    tag: 'Lahka označena pot', regional: false,
    difficulty: {level: 'easy', classification: 'lahka označena pot', sourceUrl: 'https://www.hribi.net/izlet/lovrenc_na_pohorju_lovrenska_jezera/4/514/4912'},
    source: { name: 'Hribi.net · pohodnik38', url: 'https://www.hribi.net/izlet/lovrenc_na_pohorju_lovrenska_jezera/4/514/4912', checked: '2026-11-13' },
    photo: { author: 'Mojpe', title: 'Lovrenška jezera 2', url: 'https://commons.wikimedia.org/wiki/File:Lovren%C5%A1ka_jezera_2.jpg', license: 'CC0 1.0', licenseUrl: 'https://creativecommons.org/publicdomain/zero/1.0/' },
    preset: { start: { latitude: 46.53480, longitude: 15.37920 }, end: { latitude: 46.48336, longitude: 15.31557 },
      sources: ['https://www.hribi.net/izlet/lovrenc_na_pohorju_lovrenska_jezera/4/514/4912', 'https://www.hribi.net/gora/lovrenska_jezera/4/514'] },
  },
  {
    id: 'storzic', name: 'Storžič', region: 'Kamniško-Savinjske Alpe',
    description: 'Vzpon od Doma pod Storžičem čez Škarjev rob.',
    itinerary: 'Dom pod Storžičem → Storžič, čez Škarjev rob · enosmerno',
    durationSeconds: 11100, distanceMeters: 3590, ascentMeters: 1015, summitMeters: 2132, tag: 'Čez Škarjev rob', regional: false,
    difficulty: {level: 'demanding', classification: 'zahtevna pot', sourceUrl: 'https://www.planinsko-drustvo-trzic.si/odseki-planinskih-poti/'},
    source: { name: 'Hribi.net · čez Škarjev rob', url: 'https://www.hribi.net/izlet/dom_pod_storzicem_storzic_cez_skarjev_rob/3/85/229', checked: '2026-11-13' },
    photo: { author: 'JakobZ', title: 'Storzhich Kalshki greben', url: 'https://commons.wikimedia.org/wiki/File:Storzhich_Kalshki_greben.jpg', license: 'CC BY-SA 3.0', licenseUrl: 'https://creativecommons.org/licenses/by-sa/3.0/' },
    preset: { start: { latitude: 46.3586, longitude: 14.3906 }, end: { latitude: 46.35028, longitude: 14.40472 },
      sources: ['https://www.hribi.net/izhodisce/dom_pod_storzicem/46.3586/14.3906', 'https://www.hribi.net/gora/storzic/3/85'] },
  },
  {
    id: 'ojstrica', name: 'Ojstrica', region: 'Blejski kot',
    description: 'Kratek, strm vzpon iz Velike Zake do razgleda na Blejsko jezero.',
    itinerary: 'Velika Zaka → Ojstrica · vzpon, brez povratka',
    durationSeconds: 1200, summitMeters: 611, tag: 'Strm vzpon', regional: false,
    difficulty: {level: 'unknown'},
    source: { name: 'Turizem Bled', url: 'https://www.bled.si/sl/kaj-videti-poceti/znamenitosti/4/ojstrica/', checked: '2026-11-13' },
    photo: { author: 'Luka Peternel', title: 'Lake-Bled-from-Ojstrica-2021-Luka-Peternel', url: 'https://commons.wikimedia.org/wiki/File:Lake-Bled-from-Ojstrica-2021-Luka-Peternel.jpg', license: 'CC BY-SA 4.0', licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0/' },
    // The tourism source describes the start but does not supply an exact coordinate pair.
    preset: null,
  },
  {
    id: 'piramida', name: 'Piramida (Maribor)', region: 'Maribor',
    description: 'Sprehod nad mestom do razgleda s Piramide.',
    itinerary: 'Maribor → Piramida · vzpon, brez povratka',
    durationSeconds: 900, durationUpperSeconds: 1800, summitMeters: 386, tag: 'Mestni pohod', regional: true,
    difficulty: {level: 'easy', classification: 'lahka označena pot', sourceUrl: 'https://www.marprom.si/vozni-redi/mestni-vlakec/'},
    source: { name: 'Marprom', url: 'https://www.marprom.si/vozni-redi/mestni-vlakec/', checked: '2026-11-13' },
    photo: { author: 'Jernej Furman', title: 'Vineyard at Piramida Hill in Maribor Slovenia', url: 'https://commons.wikimedia.org/wiki/File:Vineyard_at_Piramida_Hill_in_Maribor_Slovenia.jpg', license: 'CC BY 2.0', licenseUrl: 'https://creativecommons.org/licenses/by/2.0/' },
    preset: { start: { latitude: 46.564, longitude: 15.6481 }, end: { latitude: 46.5680831, longitude: 15.6523331 },
      sources: ['https://www.hribi.net/izhodisce/maribor/46.564/15.6481', 'https://www.hribi.net/tocka/razgledna_tocka/piramida/1311'] },
  },
];

const normalize = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('sl-SI').trim();

export function filterHomeRoutes(routes: readonly HomeRoute[], query: string): readonly HomeRoute[] {
  const terms = normalize(query).split(/\s+/).filter(Boolean);
  return routes.filter(route => terms.every(term => normalize(`${route.name} ${route.region} ${route.itinerary}`).includes(term)));
}

export function homeRoutePreset(route: HomeRoute, date: string) {
  if (!route.preset) return null;
  const result = HikePlanRequestSchema.safeParse({ start: route.preset.start, end: route.preset.end, date });
  return result.success ? result.data : null;
}

export function publishedRouteSummary(route: HomeRoute): string {
  const duration = route.durationUpperSeconds === undefined ? formatHikingDuration(route.durationSeconds)
    : `${formatSlovenianNumber(route.durationSeconds / 60)}–${formatSlovenianNumber(route.durationUpperSeconds / 60)} min`;
  return [route.distanceMeters === undefined ? null : formatHikingDistance(route.distanceMeters),
    `≈ ${duration}`, route.ascentMeters === undefined ? null : `↑ ${formatSlovenianNumber(route.ascentMeters)} m`]
    .filter(value => value !== null).join(' · ');
}

export function missingRouteFacts(route: HomeRoute): string | null {
  if (route.distanceMeters === undefined && route.ascentMeters === undefined) return 'Razdalja in vzpon nista navedena.';
  if (route.distanceMeters === undefined) return 'Razdalja ni navedena.';
  if (route.ascentMeters === undefined) return 'Vzpon ni naveden.';
  return null;
}
