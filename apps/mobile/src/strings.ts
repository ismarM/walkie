// UI copy only; wire keys, ISO dates and source proper names are unchanged.
export const strings = {
  title: 'Načrtuj svoj naslednji pohod', intro: 'Izberi izhodišče, cilj in datum. Za ostalo poskrbi Walkie.',
  mapHeading: 'Kam gremo?', selectStart: 'Izberi izhodišče', selectingStart: 'Izbiranje izhodišča',
  selectEnd: 'Izberi cilj', selectingEnd: 'Izbiranje cilja',
  startHint: 'Dotakni se zemljevida in izberi izhodišče.', endHint: 'Dotakni se zemljevida in izberi cilj.',
  start: 'Izhodišče', end: 'Cilj', notSelected: 'Ni izbrano', map: 'Zemljevid za izbiro izhodišča in cilja',
  date: 'Datum pohoda', dateLabel: 'Datum pohoda (LLLL-MM-DD)', dateHint: 'Oblika: LLLL-MM-DD, na primer 2026-11-10.',
  validation: 'Izberi različni izhodišče in cilj ter vnesi veljaven datum v obliki LLLL-MM-DD.',
  plan: 'Načrtuj pot', planning: 'Načrtujem pot…', loading: 'Načrtovanje poti poteka',
  empty: 'Tvoja pot se začne tukaj. Izberi točki na zemljevidu in načrtuj pohod.',
  fit: 'Prikaži celotno pot', overview: 'Tvoj načrt poti', distance: 'Razdalja', duration: 'Predvidena hoja',
  elevation: 'Vzpon', unavailable: 'Ni na voljo', weather: 'Napoved na poti — dnevne najvišje vrednosti',
  weatherUnavailable: 'Vremenska napoved ni na voljo. Podprti so datumi od danes do šest dni vnaprej; možna je tudi nedosegljivost storitve.',
  pois: 'Točke ob poti', poisUnavailable: 'Podatki o točkah ob poti niso na voljo. Načrt poti ostaja prikazan.',
  poisEmpty: 'V bližini poti ni bilo najdenih točk.',
  sources: 'Napoved: Open-Meteo. Točke ob poti: © OpenStreetMap contributors. Oznake vode ne potrjujejo njene varnosti za pitje.',
  routing: 'Izračun poti: © openrouteservice.org by HeiGIT | Podatki zemljevida © OpenStreetMap contributors',
  safety: 'Načrt je informativen. Pred odhodom preveri stanje poti in lokalne razmere.',
  errors: {
    configuration: 'Povezava ni nastavljena pravilno. Znova zaženi aplikacijo ali se obrni na skrbnika.',
    invalidInput: 'Preveri izhodišče, cilj in datum pohoda.',
    noRoute: 'Poti med izbranima točkama ni bilo mogoče najti. Poskusi z drugima točkama.',
    unavailable: 'Načrtovanje trenutno ni na voljo. Poskusi znova pozneje.',
    invalidResponse: 'Načrta poti ni mogoče prikazati. Poskusi znova.',
    network: 'Povezave ni mogoče vzpostaviti. Preveri internetno povezavo in poskusi znova.',
    timeout: 'Načrtovanje je trajalo predolgo. Poskusi znova.',
  },
};
export const poiLabels = {
  mountain_hut: 'Planinska koča', drinking_water: 'Pitna voda', shelter: 'Zavetje', viewpoint: 'Razgledna točka',
};
