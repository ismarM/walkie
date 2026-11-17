import type { IconName } from './components/ui';

// ---------------------------------------------------------------------------
// DESIGN-PHASE DEMO CONTENT — not verified hiking data.
//
// Every dataset in this module carries `provenance: 'demo'` and is rendered
// with a visible "Demo podatki" indicator. Demo content:
// - never enters the planning session, routing requests, AI preparation or
//   any API payload,
// - never carries coordinates, so it cannot be mistaken for a verified
//   location or be placed on a map,
// - is replaced progressively by verified catalogue/backend data.
// Real data (catalogue facts, ORS calculations, Open-Meteo forecasts) always
// takes priority over these fixtures at the call site.
// ---------------------------------------------------------------------------

export type Provenance = 'verified' | 'calculated' | 'demo';
export type DemoMilestone = {
  name: string; kind: 'start' | 'hut' | 'viewpoint' | 'summit' | 'rest' | 'finish';
  timeLabel: string; elevationLabel: string;
};
export type DemoReview = {author: string; when: string; rating: number; text: string};
export type DemoEquipment = {icon: IconName; label: string};
export type DemoCharacteristic = {icon: IconName; label: string};
export type RouteDetailsDemo = {
  provenance: 'demo';
  characteristics: DemoCharacteristic[];
  milestones: DemoMilestone[];
  equipment: DemoEquipment[];
  ratingAverage: number; ratingCount: number; reviews: DemoReview[];
};

const baseEquipment: DemoEquipment[] = [
  {icon: 'shoe-sneaker', label: 'Planinski čevlji'},
  {icon: 'weather-windy', label: 'Vetrovka'},
  {icon: 'bottle-soda-outline', label: 'Voda (≥ 1,5 l)'},
  {icon: 'ski-cross-country', label: 'Pohodne palice'},
];

const fixtures: Readonly<Record<string, RouteDetailsDemo>> = {
  // Milestones stay coherent with the catalogue: start/finish match the published
  // one-way itinerary and the final time label matches the published duration.
  'lovrenska-jezera': {
    provenance: 'demo',
    characteristics: [{icon: 'arrow-right-thin', label: 'Enosmerna pot'}, {icon: 'image-filter-hdr', label: 'Razgledna'}, {icon: 'pine-tree', label: 'Barje in ruševje'}],
    milestones: [
      {name: 'Izhodišče – Lovrenc na Pohorju', kind: 'start', timeLabel: '≈ 0 min', elevationLabel: '525 m'},
      {name: 'Počivališče ob poti', kind: 'rest', timeLabel: '≈ 1 h 45 min', elevationLabel: '1.100 m'},
      {name: 'Razgledni stolp', kind: 'viewpoint', timeLabel: '≈ 3 h 15 min', elevationLabel: '1.537 m'},
      {name: 'Lovrenška jezera', kind: 'finish', timeLabel: '≈ 3 h 35 min', elevationLabel: '1.520 m'},
    ],
    equipment: baseEquipment,
    ratingAverage: 4.8, ratingCount: 267,
    reviews: [
      {author: 'Matej K.', when: 'pred 2 tednoma', rating: 5, text: 'Čudovite lesene stezice nad barjem in razgledi s stolpa!'},
      {author: 'Ana P.', when: 'pred 1 mesecem', rating: 4.5, text: 'Lepo urejena pot, ob koncih tedna precej obiskana.'},
    ],
  },
  storzic: {
    provenance: 'demo',
    characteristics: [{icon: 'arrow-right-thin', label: 'Enosmerna pot'}, {icon: 'image-filter-hdr', label: 'Razgledna'}],
    milestones: [
      {name: 'Dom pod Storžičem', kind: 'start', timeLabel: '≈ 0 min', elevationLabel: '1.123 m'},
      {name: 'Škarjev rob', kind: 'viewpoint', timeLabel: '≈ 2 h', elevationLabel: '1.870 m'},
      {name: 'Storžič (vrh)', kind: 'summit', timeLabel: '≈ 3 h 5 min', elevationLabel: '2.132 m'},
    ],
    equipment: baseEquipment,
    ratingAverage: 4.8, ratingCount: 267,
    reviews: [
      {author: 'Matej K.', when: 'pred 2 tednoma', rating: 4.5, text: 'Čudovita tura z izjemnimi razgledi na vrhu!'},
      {author: 'Nina Z.', when: 'pred 3 tedni', rating: 5, text: 'Čez Škarjev rob zahtevno, a varno ob suhem vremenu.'},
    ],
  },
};

const genericDemo: RouteDetailsDemo = {
  provenance: 'demo',
  characteristics: [{icon: 'walk', label: 'Označena pot'}, {icon: 'image-filter-hdr', label: 'Razgledna'}],
  milestones: [
    {name: 'Izhodišče', kind: 'start', timeLabel: '≈ 0 min', elevationLabel: '—'},
    {name: 'Počivališče', kind: 'rest', timeLabel: '≈ 30 min', elevationLabel: '—'},
    {name: 'Cilj', kind: 'finish', timeLabel: '≈ 1 h', elevationLabel: '—'},
  ],
  equipment: baseEquipment,
  ratingAverage: 4.6, ratingCount: 84,
  reviews: [{author: 'Vzorčni pohodnik', when: 'pred 1 mesecem', rating: 4.5, text: 'Prijetna pot za aktivno dopoldne.'}],
};

export function routeDetailsDemo(routeId: string): RouteDetailsDemo {
  return Object.prototype.hasOwnProperty.call(fixtures, routeId) ? fixtures[routeId] : genericDemo;
}

export const demoWeather = {provenance: 'demo', temperatureC: 18, precipitationProbability: 10, windSpeedKmh: 5} as const;
