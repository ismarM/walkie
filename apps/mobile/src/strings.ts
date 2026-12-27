import { formatSlovenianNumber } from '@walkie/shared';
// UI copy only; wire keys, ISO dates and source proper names are unchanged.
export const strings = {
  distance: 'Razdalja',
  elevation: 'Vzpon',
  providerDuration: 'Ocena poti (ORS)',
  providerTimeCaveat: 'Čas ORS je ocena usmerjevalnika in je lahko na strmih ali zahtevnih poteh občutno prenizek. Ne potrjuje časa izvedbe pohoda. Preveri objavljen opis poti ter upoštevaj razmere, svojo pripravljenost, odmore in časovno rezervo.',
  providerElevationCaveat: 'Vzpon je višinska ocena ORS za izračunano traso, ne meritev na terenu. Zahtevnost te trase ni preverjena.',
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
    rateLimited: 'Preveč izračunov naenkrat. Poskusi znova čez minuto.',
  },
};
// UI6 "Nova pot" (docs/product/UI6_NOVA_POT.md).
export const newRouteStrings = {
  title: 'Nova pot', back: 'Nazaj', search: 'Dodaj kraj ali tapni zemljevid', map: 'Zemljevid za izbiro točk poti',
  start: 'Izhodišče', end: 'Cilj', via: (n: number) => `Vmesna točka ${n}`, viaPlain: 'Vmesna točka',
  // Panel
  empty: 'Kam želiš? Tapni začetek na zemljevidu ali poišči kraj.', addEnd: 'Dodaj še cilj.',
  unmapped: (name: string) => `${name}: točnega izhodišča ne poznamo. Začetek in cilj izberi na zemljevidu.`,
  linked: 'Izračunana povezava med izhodiščem in ciljem. Lahko se razlikuje od objavljenega opisa.',
  editing: (name: string) => `Urejaš načrt »${name}«.`,
  point: (number: number, name: string) => `${number}. ${name}`, pointHint: 'Odpre možnosti točke.', next: 'Naprej', startOver: 'Začni znova',
  startOverTitle: 'Začnem znova?', startOverBody: 'Točke in izračun bodo odstranjeni. Shranjeni načrti ostanejo.',
  calculating: 'Računam pot …', retry: 'Poskusi znova', estimate: 'Ocena', figures: (values: string) => `${values}. O izračunu`,
  equal: (first: number, second: number) => `Točki ${first} in ${second} sta na istem mestu. Zamenjaj ali odstrani eno od njiju.`,
  noRoute: 'Poti skozi te točke ni bilo mogoče najti. Premakni točko bližje poti.', offline: 'Ni povezave. Točke lahko še vedno spreminjaš.',
  limit: 'Pot ima že 10 točk, kar je največ. Točko lahko zamenjaš ali odstraniš.',
  added: (name: string) => `Dodano: ${name}`, beforeEnd: 'Premakni pred prejšnji cilj',
  // Map
  undo: 'Razveljavi', nearby: 'Ob poti', view3D: 'Ogled v 3D', fit: 'Pokaži celo pot', credit: 'Pot: openrouteservice, © OpenStreetMap',
  replacing: (name: string) => `Tapni novo mesto za: ${name}`, cancel: 'Prekliči', close: 'Zapri',
  // A tap on the line
  lineTitle: 'Nova točka', lineVia: 'Vmesna točka', lineViaAfter: (name: string) => `Vmesna točka, za: ${name}`, lineEnd: 'Nov cilj',
  // One point
  replace: 'Zamenjaj', moveUp: 'Premakni gor', moveDown: 'Premakni dol', again: 'Dodaj kot nov cilj', remove: 'Odstrani',
  // "O izračunu"
  about: 'O izračunu', legs: 'Odseki', leg: (from: string, to: string) => `${from} → ${to}`,
  // Saving and replacing
  saveHeading: 'Shrani v Moje poti', name: 'Ime načrta', saveChanges: 'Shrani spremembe', saveCopy: 'Shrani kot kopijo',
  defaultName: 'Moja pot', saveInvalid: 'Načrta ni mogoče shraniti. Preveri ime in izračun.',
  saveFailed: 'Načrta ni mogoče shraniti. Počakaj, da se sinhronizacija konča, in poskusi znova.',
  changedElsewhere: 'Načrt je bil medtem spremenjen', deletedElsewhere: 'Načrt ne obstaja več',
  elsewhereBody: 'Izvirni načrt ostane, kakršen je. Shranim trenutno pot kot nov načrt?', saveAsNew: 'Shrani kot nov načrt',
  replaceTitle: 'Zamenjam nedokončano pot?', replaceBody: 'V »Nova pot« imaš pot, ki ni shranjena. Če nadaljuješ, bo odstranjena.', replaceConfirm: 'Zamenjaj',
  preview3D: 'Tvoja pot (ORS)',
};

// F4 huts, water and stops: "Ob poti" on "Nova pot".
export const stopStrings = {
  heading: 'Točke ob poti', intro: 'Koče, zavetja, razgledišča in voda v pasu 300 m ob izračunani trasi.',
  find: 'Poišči točke ob poti', refresh: 'Poišči znova', searching: 'Iščem točke ob poti …', cancel: 'Prekliči iskanje',
  includeOptional: 'Vključi tudi klopi in prostore za piknik',
  routeChanged: 'Trasa se je spremenila — prejšnji seznam točk je odstranjen. Poišči znova.',
  previouslyFound: (n: number) => `Prej najdene točke: ${n}`,
  retainedCandidates: 'Prej najdene točke so ohranjene. Razdalje veljajo za trenutno traso; pokritost iskanja velja za prejšnjo traso. Za nove točke uporabi »Poišči znova«.',
  found: (n: number) => n === 1 ? 'Najdena 1 točka ob poti' : n === 2 ? 'Najdeni 2 točki ob poti' : n < 5 ? `Najdene ${n} točke ob poti` : `Najdenih ${n} točk ob poti`,
  retrieved: (time: string) => `© OpenStreetMap contributors · pridobljeno ob ${time}`,
  empty: 'Iskanje je uspelo: ob tej trasi v OpenStreetMap ni najdenih točk. To ne pomeni, da jih na terenu ni.',
  partial: (covered: string, total: string) => `Pregledanih ${covered} od ${total} trase. Seznam je nepopoln.`,
  tooLong: 'Trasa je predolga za iskanje točk (največ 100 km). Načrt poti ostaja nespremenjen.',
  // Failures: never "no results". Načrt poti always stays unchanged.
  overloaded: 'Iskanje ni uspelo: storitev OpenStreetMap (Overpass) je preobremenjena in ni odgovorila pravočasno. To ni prazen rezultat — poskusi znova čez nekaj minut.',
  unavailable: 'Iskanje ni uspelo: storitev OpenStreetMap (Overpass) trenutno ni dosegljiva. To ni prazen rezultat — poskusi znova pozneje.',
  invalidProvider: 'Iskanje ni uspelo: storitev OpenStreetMap (Overpass) je vrnila neveljaven odgovor. To ni prazen rezultat — poskusi znova.',
  partialReason: {timeout: 'Del trase ni bil pregledan, ker storitev Overpass ni odgovorila pravočasno.', provider_error: 'Del trase ni bil pregledan, ker storitev Overpass ni bila dosegljiva.', invalid_response: 'Del trase ni bil pregledan zaradi neveljavnega odgovora storitve Overpass.'} as Record<string, string>,
  tooMany: 'Ob trasi je preveč točk za prikaz. Prikazane so najbližje; seznam je nepopoln.',
  errors: {
    network: 'Brez povezave. Točk ob poti ni mogoče poiskati; načrt poti ostaja nespremenjen.',
    timeout: 'Iskanje točk je trajalo predolgo. Poskusi znova.',
    invalidResponse: 'Odgovora o točkah ob poti ni mogoče prikazati. Poskusi znova.',
    invalidInput: 'Za to traso točk ni mogoče poiskati (podprta je samo Slovenija z obmejnim pasom).',
    unavailable: 'Iskanje točk trenutno ni na voljo. Poskusi znova pozneje.',
  },
  disclaimer: 'Bližina trase ne pomeni preverjenega dostopa. Oznake OSM ne potrjujejo odprtosti koče, oskrbe ali pitnosti vode.',
  hutNote: 'Odprtost in oskrba nista preverjeni.', waterNote: 'Pitnost in pretok nista preverjena.',
  unnamed: 'Brez imena v OSM',
  fromRoute: (m: string) => `~${m} od trase`,
  node: 'točka OSM', areaCentre: 'približno središče območja',
  add: 'Dodaj kot postanek', addLabel: (name: string) => `Dodaj kot postanek: ${name}`,
  inPlan: 'V načrtu', full: 'Načrt ima že največ 10 točk. Odstrani točko, da dodaš postanek.',
  chooseTitle: 'Kje naj bo postanek?', chooseBody: 'Trasa gre mimo te točke večkrat. Izberi, po kateri točki poti naj bo postanek.',
  after: (label: string) => `Po: ${label}`,
  areaTitle: 'Približna lokacija', areaBody: 'Lokacija je približno središče objekta iz OpenStreetMap, ne preverjen vhod. Pot bo izračunana do te točke.',
  continue: 'Nadaljuj', cancelShort: 'Prekliči',
  proposalHeading: 'Predlog: pot skozi postanek', proposing: 'Računam pot skozi postanek …',
  proposalNote: 'Trenutni načrt ostaja nespremenjen, dokler ne potrdiš spremembe.',
  delta: 'Sprememba', newTotals: 'Nova pot',
  snap: (m: string) => `Trasa se točki približa na ~${m}.`,
  snapFar: (m: string) => `Pozor: izračunana trasa se točki približa šele na ~${m}. Pot morda ne vodi do objekta.`,
  snapUnknown: 'Odmika trase od točke ni mogoče določiti.',
  accept: 'Sprejmi', discard: 'Zavrzi', cancelProposal: 'Prekliči izračun',
  proposalFailed: 'Poti skozi to točko ni bilo mogoče izračunati. Prejšnji načrt ostaja nespremenjen.',
  undo: 'Razveljavi dodajanje', accepted: (name: string) => `Postanek »${name}« je dodan v načrt.`,
  stop: 'Postanek', breakLabel: 'Odmor', minutes: (n: number) => `${n} min`,
  breakLess: (label: string) => `Krajši odmor: ${label}`, breakMore: (label: string) => `Daljši odmor: ${label}`,
  totalBreaks: (n: number) => `Skupaj načrtovanih odmorov: ${n} min`,
  stopFar: 'trasa se ne približa točki',
};
export const poiCategoryLabels = {
  mountain_hut: 'Planinska koča', wilderness_hut: 'Bivak / zasilno zavetišče', shelter: 'Zavetje', viewpoint: 'Razgledišče',
  drinking_water: 'Vodni vir (oznaka OSM)', spring: 'Izvir', bench: 'Klop', picnic_site: 'Prostor za piknik',
} as const;

// UI1 "Moje poti" (docs/product/UI1_MOJE_POTI.md).
const plural = (n: number, forms: [string, string, string, string]) => n % 100 === 1 ? forms[0] : n % 100 === 2 ? forms[1] : n % 100 === 3 || n % 100 === 4 ? forms[2] : forms[3];
export const myRoutesStrings = {
  navigation: 'Poti', title: 'Moje poti', newRoute: 'Nova pot',
  tabs: {plans: 'Načrti', completed: 'Opravljeni', saved: 'Shranjene'},
  retry: 'Poskusi znova', find: 'Najdi pot', cancel: 'Prekliči', delete: 'Izbriši',
  // Načrti
  loadingPlans: 'Nalagam načrte …', emptyPlans: 'Kam greš naslednjič?', nextHike: 'Naslednji pohod',
  open: 'Odpri', edit: 'Uredi pot', prepare: (done: number, total: number) => `Priprava ${done}/${total}`, prepareOnly: 'Priprava',
  packed: (done: number, total: number) => `Pripravljeno: ${done} od ${total}`, start: 'Začni pohod', openPlan: (name: string) => `Priprava: ${name}`, startPlan: (name: string) => `Začni pohod: ${name}`, options: (name: string) => `Možnosti: ${name}`,
  departure: (clock: string) => `odhod ${clock}`, undated: 'Brez datuma',
  unreadable: 'Načrta ni mogoče prebrati.', unsupported: 'Nepodprta različica načrta.',
  deleteTitle: 'Izbrišem načrt?', deleteFailed: 'Brisanje ni uspelo. Počakaj trenutek in poskusi znova.',
  // Opravljeni
  loadingHikes: 'Nalagam pohode …', year: (year: number) => `Leto ${year}`, chooseYear: (year: number) => `Leto ${year}. Izberi drugo leto`,
  hikes: (n: number) => plural(n, ['pohod', 'pohoda', 'pohodi', 'pohodov']), distance: 'razdalja', ascent: 'vzpon',
  partialAscent: (n: number, all: number) => `vzpon (${n} od ${all} ${all % 100 === 1 ? 'pohoda' : 'pohodov'})`,
  openHike: (name: string) => `Povzetek pohoda: ${name}`, deleteHike: (name: string) => `Izbriši sled: ${name}`,
  // Shranjene
  loadingSaved: 'Nalagam shranjene poti …', emptySaved: 'Shrani pot s srcem.', details: (name: string) => `Podrobnosti: ${name}`,
  removeSaved: (name: string) => `Odstrani iz priljubljenih: ${name}`,
  withdrawn: 'Ta pot ni več v katalogu', withdrawnNote: 'Priljubljena je ostala shranjena.', notLoaded: 'Shranjena pot iz kataloga', notLoadedNote: 'Prikaže se, ko se katalog naloži.',
};

export const homeStrings = {
  home: 'Domov', search: 'Išči poti', featured: 'Izpostavljena pot', suggestions: 'Predlogi zate',
  photoUnavailable: 'Fotografija ni na voljo', preset: 'Predlog izhodišča in cilja',
};

// UI4 "Vse poti" (docs/product/UI4_VSE_POTI.md).
const routeWord = (n: number) => n % 100 === 1 ? 'pot' : 'poti';
export const allRoutesStrings = {
  title: 'Vse poti', back: 'Nazaj na prejšnji zaslon', search: 'Išči pot, vrh ali kraj', placeholder: 'Pot, vrh ali kraj', clearSearch: 'Počisti iskanje',
  filters: 'Filtri', filtersChosen: (n: number) => `Filtri, izbrani: ${n}`, near: 'Blizu mene', nearOn: 'Blizu mene, vklopljeno', removeFilter: (label: string) => `Odstrani filter: ${label}`,
  count: (n: number) => `${n} ${routeWord(n)}`,
  estimates: 'Razdalje in časi so ocene v eno smer, pri krožnih poteh za cel krog.',
  credit: 'Poti iz kataloga: © OpenStreetMap contributors',
  hiddenUnknown: (n: number, what: string) => `Skrite poti brez podatka o ${what}: ${n}`, unknownLength: 'dolžini', unknownAscent: 'vzponu',
  held: (n: number) => `${n} poti ne predlagamo`, heldNote: 'Pri vsaki piše, zakaj.', heldShown: 'Prikazane so tudi poti, ki jih ne predlagamo.', show: 'Pokaži', hide: 'Skrij', heldRow: 'Ne predlagamo.',
  loading: 'Nalagam ostale poti …', offline: 'Ni povezave', offlineNote: 'Ostale poti se naložijo, ko bo povezava na voljo.', retry: 'Poskusi znova', notConfigured: 'Ostale poti v tej različici niso na voljo.',
  empty: 'Ni najdenih poti.', clearAll: 'Počisti vse',
  map: 'Zemljevid', list: 'Seznam', mapLabel: 'Zemljevid poti', cluster: (n: number) => `${n} ${routeWord(n)}, približaj`,
  notOnMap: (names: string) => `Ni na zemljevidu, ker začetek ni znan: ${names}`, mapOffline: 'Brez povezave podlaga zemljevida morda ni na voljo.',
  away: (km: number) => km < 1 ? 'manj kot 1 km od tebe' : `${formatSlovenianNumber(km)} km od tebe`,
  save: (name: string) => `Dodaj med priljubljene: ${name}`, unsave: (name: string) => `Odstrani iz priljubljenih: ${name}`,
  // Filter sheet
  close: 'Zapri', clear: 'Počisti', area: 'Območje', length: 'Dolžina', level: 'Zahtevnost', ascent: 'Vzpon', apply: (n: number) => n === 0 ? 'Ni poti' : `Pokaži ${n} ${routeWord(n)}`,
  ascentChip: (label: string) => `vzpon ${label}`,
  openSettings: 'Odpri nastavitve',
  location: {
    denied: 'Brez dovoljenja za lokacijo ne moremo razvrstiti poti po bližini.',
    blocked: 'Dostop do lokacije je izključen. Vklopi ga v nastavitvah.',
    services_off: 'Lokacijske storitve so izklopljene. Vklopi jih v nastavitvah telefona.',
    timeout: 'Položaja nismo dobili pravočasno. Poskusi znova na prostem.',
    outside: 'Zdi se, da si zunaj Slovenije, zato poti ne razvrstimo po bližini.',
    unavailable: 'Položaja trenutno ni mogoče dobiti.',
  },
};

// F5 schedule, forecast and preparation, as one screen (UI2). All times are approximate and in the hike's local time.
const rainAt = (clock: string, percent: number) => `Možen dež okoli ${clock} (${percent} %)`;
export const prepStrings = {
  title: 'Priprava na pohod', open: 'Priprava', back: 'Nazaj', close: 'Zapri', noRoute: 'Najprej načrtuj pot.', start: 'Začni pohod',
  // Schedule card
  choose: 'Izberi dan in uro', change: 'Spremeni', departure: 'Odhod', arrival: 'Prihod', walk: 'Čas hoje',
  split: (walking: string, breaks: string) => `hoja ${walking} + odmori ${breaks}`,
  spoken: (departure: string, arrival: string, duration: string) => `Odhod ob ${departure}, prihod približno ob ${arrival}, trajanje približno ${duration}`,
  nextDay: (date: string) => `Prihod: ${date}`, sunset: (clock: string) => `Sončni zahod na cilju ob ${clock}`,
  noTime: 'Časa za to pot ne poznamo.', addBreak: 'Dodaj odmor', editBreaks: (total: string) => `Odmori: ${total}`,
  // Schedule sheet
  sheet: 'Dan, ura in tempo', day: 'Dan odhoda', today: 'Danes', tomorrow: 'Jutri', otherDay: 'Drug datum',
  dateLabel: 'Datum odhoda (LLLL-MM-DD)', dateHint: 'Datum v kraju začetka pohoda.', timeLabel: 'Ura odhoda', timeHint: 'Prazno polje pomeni brez ure odhoda, prihoda in vremena.',
  apply: 'Potrdi', pace: 'Tempo hoje', fromProfile: 'Tvoj običajni tempo iz profila.',
  budget: 'Razpoložljivi čas (minute, izbirno)', budgetHint: 'Za celoten pohod z odmori. Če ga pohod preseže, dobiš opozorilo.', budgetPlaceholder: 'Brez omejitve',
  budgetInvalid: 'Vnesi celo število od 1 do 1.440 ali pusti prazno.',
  zoneNote: (zone: string) => `Vsi časi so v krajevnem času pohoda (${zone}).`,
  // Breaks sheet
  breaks: 'Odmori na poti', save: 'Shrani', noPoints: 'Pot nima vmesnih točk, kjer bi lahko dodal odmor. Vmesno točko dodaš v urejanju poti.',
  // Weather
  weather: 'Vreme ob poti', load: 'Naloži napoved', refresh: 'Osveži', retry: 'Poskusi znova', source: (time: string) => `Open-Meteo ob ${time}`, sourceDay: (date: string, time: string) => `Open-Meteo, ${date} ob ${time}`,
  breakUntil: (minutes: number, clock: string) => `Odmor ${minutes} min, odhod ob ${clock}`,
  rain: rainAt, wind: (place: string, kmh: number) => `Močan veter ${place} (${kmh} km/h)`,
  atStart: 'na začetku', atEnd: 'na cilju', atPoint: (label: string) => `na točki ${label}`, startPoint: 'Začetek', endPoint: 'Cilj', via: (n: number) => `Vmesna točka ${n}`,
  spokenWeather: (celsius: string, percent: string, kmh: string) => `${celsius} °C, verjetnost dežja ${percent} %, veter ${kmh} km/h`, spokenWarning: 'Opozorilo',
  heavyRain: 'verjeten dež', strongWind: 'močan veter',
  // Checklist
  gear: 'Oprema', packed: (done: number, total: number) => `Pripravljeno: ${done} od ${total}`, why: (label: string) => `Zakaj: ${label}`,
  // Saving
  saveSheet: 'Shrani načrt', saved: 'Načrt je shranjen.', rename: 'Preimenuj ali shrani kopijo',
  // Messages
  noConnection: 'Povezava za pripravo ni nastavljena. Znova zaženi aplikacijo ali se obrni na skrbnika.',
  forecastFailed: 'Napoved ni uspela. Časi ostajajo prikazani; poskusi znova.',
  zoneUnknown: 'Časovni pas poti še ni znan. Za določitev je potrebna povezava; poskusi znova, ko si na spletu.',
  invalidTime: 'Vnesi veljaven datum (LLLL-MM-DD) in uro, na primer 8.00.',
  dstGap: 'Te ure zaradi preklopa ure ta dan ni. Izberi drugo uro.',
  dstFold: 'Ta ura se zaradi preklopa ure ponovi. Uporabljen je prvi pojav (poletni čas).',
  timelineUpdated: 'Časi so posodobljeni.',
  unavailable: {
    no_departure: 'Ura odhoda ni določena.',
    time_zone_unknown: 'Časovni pas poti ni znan, zato časov ni mogoče izračunati.',
    invalid_departure: 'Ura odhoda ne ustreza časovnemu pasu poti. Nastavi jo znova.',
    no_timing_model: 'Za to pot ni ocene časa. Postanki in odmori ostanejo na seznamu.',
    invalid_legs: 'Podatki o odsekih poti niso veljavni, zato časov ni mogoče izračunati.',
    zero_duration: 'Ocena časa poti je nič, zato časov ni mogoče izračunati.',
    exceeds_one_day: 'Večdnevni pohodi niso podprti: skupni čas presega 24 ur.',
  },
  loadingForecast: 'Nalagam napoved …',
  forecastAge: (age: string) => `Napoved ${age}`,
  forecastStale: 'Napoved je starejša. Osveži jo pred odhodom.',
  forecastOutdated: 'Prejšnja napoved (zastarela)',
  weatherPartial: (have: number, all: number) => `Napoved je na voljo za ${have} od ${all} točk.`,
  weatherPast: 'Za pretekli datum ni napovedi.',
  weatherUnavailable: {
    no_schedule: 'Napoved bo na voljo, ko nastaviš uro odhoda.',
    outside_horizon: 'Napoved bo na voljo približno 6 dni pred pohodom.',
    provider_error: 'Napoved trenutno ni na voljo. To ni napoved lepega vremena; poskusi znova.',
  },
};

// UI3 "Izvozi načrt" and the exported pages.
export const exportStrings = {
  open: 'Izvozi', openLabel: 'Izvozi načrt v PDF', title: 'Izvozi načrt', close: 'Zapri', share: 'Shrani ali deli PDF', preview: 'Predogled strani',
  switches: {profile: 'Višinski profil', timeline: 'Časovnica in postanki', gear: 'Seznam opreme'},
  loading: 'Pripravljam zemljevid …', retry: 'Poskusi znova', roadsFailed: 'Poti in cest ni bilo mogoče naložiti. Brez njih zemljevid ni dovolj za orientacijo.',
  reliefFailed: 'Reliefa ni bilo mogoče naložiti. Poti in ceste so na zemljevidu.', nothingLoaded: 'Zemljevida ni bilo mogoče naložiti. Preveri povezavo. Brez poti in cest list ni dovolj za orientacijo.',
  failed: 'PDF-ja ni bilo mogoče pripraviti. Poskusi znova.', noSharing: 'Deljenje datotek na tej napravi ni na voljo.', fallbackName: 'Načrt pohoda',
  // Pages
  planPage: 'Načrt pohoda', departure: (clock: string) => `odhod ${clock}`, returns: 'tja in nazaj po isti poti', distance: 'Razdalja', ascent: 'Vzpon', walkingTime: 'Čas hoje', timeWithBreaks: 'Čas z odmori', highest: 'Najvišja točka',
  verified: 'Preverjena trasa: črta se ujema z objavljenim opisom. To ni terenski ogled.',
  unreviewed: 'Nepregledano: poti še nihče ni pregledal na terenu.', warning: 'Opozorilo', timeline: 'Časovnica in postanki', break: (minutes: number) => `odmor ${minutes} min`,
  profile: 'Višinski profil', profileOneWay: 'Višinski profil (v eno smer)', meters: (low: number, high: number) => `${formatSlovenianNumber(low)} – ${formatSlovenianNumber(high)} m`, gear: 'Oprema',
  gearForecast: (iso: string) => `Upošteva napoved Open-Meteo, ${Number(iso.slice(8, 10))}. ${Number(iso.slice(5, 7))}. ${iso.slice(0, 4)} ob ${Number(iso.slice(11, 13))}.${iso.slice(14, 16)} UTC`,
  safety: 'Časi so ocene. Pot se lahko razlikuje od poti na terenu. V sili pokliči 112.', exported: (date: string) => `Izvoženo ${date}.`,
  map: 'Zemljevid', relief: 'Višine', heightsCredit: (credit: string) => `Višinski profil: ${credit.replace(/\.$/, '')}.`,
  detailNext: (pages: number) => pages === 1 ? 'Pregledni zemljevid. Podroben zemljevid s potmi in cestami je na naslednji strani.' : `Pregledni zemljevid. Podrobni zemljevidi s potmi in cestami so na naslednjih ${pages} straneh.`,
  sheet: (n: number, all: number) => all === 1 ? 'Zemljevid' : `Zemljevid ${n}/${all}`, sheetShort: (n: number) => `Zemljevid ${n}`, toSheet: (n: number) => `Naprej: zemljevid ${n}`, fromSheet: (n: number) => `Z zemljevida ${n}`,
  scale: (value: string) => `merilo 1 : ${value}`, contours: (meters: number) => `plastnice na ${meters} m`, north: 'sever je zgoraj',
  noRoads: 'Na zemljevidu ni drugih poti in cest.', notEnough: 'Ni dovolj za orientacijo.', noRelief: 'Zemljevid brez reliefa.', reducedScale: 'Pot je dolga, zato je merilo manjše kot 1 : 25.000.',
  returnNote: 'Nazaj po isti poti.', incomplete: 'Zemljevid je lahko nepopoln ali zastarel.',
  legend: {route: 'tvoja pot', trail: 'markirana pot', path: 'druga pot', ferrata: 'zavarovana plezalna pot', track: 'kolovoz', marked: 'markirana pot po cesti ali kolovozu', road: 'cesta', major: 'glavna cesta', service: 'dovozna pot',
    rail: 'železnica', lift: 'žičnica', stream: 'potok', river: 'reka', cliff: 'skalna stena', forest: 'gozd', rock: 'skale, melišče', water: 'jezero', building: 'stavba',
    signpost: 'kažipot', hut: 'koča, zavetišče', peak: 'vrh', parking: 'parkirišče', drinking: 'voda (ni preverjena)'},
};

// F5S place search on "Nova pot".
export const placeStrings = {
  heading: 'Poišči lokacijo', label: 'Išči vrhove, koče, izhodišča, kraje in naslove',
  placeholder: 'Npr. Triglav, Aljažev dom, Bled', hint: 'Vpiši vsaj 3 znake. Točka se doda šele, ko izbereš zadetek.',
  clear: 'Počisti iskanje', loading: 'Iščem …',
  replacing: (label: string) => `Zamenjava lokacije: ${label}`, back: 'Nazaj na zemljevid',
  kinds: {peak: 'Vrh', hut: 'Koča', trailhead: 'Izhodišče', pass: 'Sedlo', lake: 'Jezero', place: 'Kraj', address: 'Naslov'},
  result: (name: string, kind: string, context: string | null, elevation: number | null) =>
    [name, kind, context, elevation === null ? null : `${elevation} m`].filter(Boolean).join(', '),
  elevation: (meters: number) => `${meters} m`,
  empty: 'Ni zadetkov. Preveri črkovanje ali izberi lokacijo na zemljevidu.',
  emptyPartial: 'Iskanje ni bilo popolno, zato nismo našli zadetkov. To ne pomeni, da kraj ne obstaja. Poskusi znova ali izberi na zemljevidu.',
  partial: 'Prikazani so samo zadetki iz lokalnega seznama; iskanje naslovov in krajev trenutno ni na voljo.',
  moreRemote: 'Išči tudi naslove in kraje', retry: 'Poskusi znova', pickOnMap: 'Izberi na zemljevidu',
  scope: 'Iskanje zajema Slovenijo.',
  errors: {
    offline: 'Brez povezave. Iskanje ni mogoče; na zemljevidu lahko še vedno izbiraš točke.',
    timeout: 'Iskanje je trajalo predolgo. Poskusi znova.',
    unavailable: 'Iskanje trenutno ni na voljo. Pot je nespremenjena; kraj lahko izbereš na zemljevidu.',
    rateLimited: 'Preveč iskanj v kratkem času. Počakaj trenutek in poskusi znova.',
    invalid: 'Iskanega niza ni mogoče uporabiti. Spremeni besedilo.',
  },
  attribution: {osm: '© OpenStreetMap contributors', ors: 'Geokodiranje: openrouteservice (HeiGIT)'},
  myLocation: 'Uporabi mojo lokacijo', locating: 'Iščem lokacijo …', myLocationLabel: 'Moja lokacija',
  location: {
    denied: 'Dovoljenje za lokacijo ni bilo odobreno. Lokacijo lahko poiščeš z iskanjem ali na zemljevidu.',
    blocked: 'Dostop do lokacije je izklopljen za Walkie. Vklopi ga v nastavitvah ali uporabi iskanje.',
    services_off: 'Lokacijske storitve na napravi so izklopljene. Vklopi jih ali uporabi iskanje.',
    timeout: 'Lokacije ni bilo mogoče določiti pravočasno. Poskusi znova na odprtem ali uporabi iskanje.',
    outside: 'Tvoja lokacija je zunaj območja, ki ga podpira iskanje (Slovenija). Točka ni dodana.',
    unavailable: 'Lokacije trenutno ni mogoče pridobiti. Uporabi iskanje ali zemljevid.',
  },
  openSettings: 'Odpri nastavitve',
};

/** UI5: the one route details screen. */
export const detailsStrings = {
  back: 'Nazaj na prejšnji zaslon', distance: 'Razdalja', ascent: 'Vzpon', walkingTime: 'Čas hoje', oneWay: 'V eno smer', loop: 'Krožna pot',
  publishedBy: (source: string) => `Podatki po objavljenem opisu · ${source}`,
  save: (name: string) => `Dodaj med priljubljene: ${name}`, unsave: (name: string) => `Odstrani iz priljubljenih: ${name}`, retrySaved: 'Poskusi znova s priljubljenimi',
  photoUnavailable: 'Fotografija ni na voljo.', map: 'Zemljevid poti', view3D: 'Odpri pot v 3D pogledu', profile: 'Višinski profil',
  calculated: 'Izračunana povezava', calculatedNote: 'Samodejni izračun med izhodiščem in ciljem. Potek, čas in vzpon se lahko razlikujejo od objavljenega opisa.',
  calculating: 'Računam predogled poti …', noStart: 'Za to pot nimamo točnega izhodišča, zato je ne narišemo. Po dotiku »Načrtuj pohod« točki izbereš na zemljevidu.',
  loading: 'Nalagam pot …', needsConnection: 'Pot v napravi še ni shranjena. Poveži se in poskusi znova; potem bo delovala tudi brez povezave.', retry: 'Poskusi znova',
  offline: 'Pot je shranjena v napravi in deluje tudi brez povezave.', outdated: 'Prikazan je starejši shranjen zapis te poti; novejšega ni mogoče naložiti.',
  sheet: 'Opis, viri in licence', closeSheet: 'Zapri opis, vire in licence', plan: 'Načrtuj pohod', share: 'Deli pot', linkFailed: 'Vira ni mogoče odpreti. Poskusi znova.', shareFailed: 'Poti ni mogoče deliti. Poskusi znova.',
  description: 'Opis', points: 'Na poti', published: 'Po objavljenem opisu', difficulty: 'Zahtevnost', checks: 'Kaj je preverjeno', sources: 'Viri in licence',
  checkSpoken: (label: string, passed: boolean) => `${label}: ${passed ? 'izpolnjeno' : 'ni izpolnjeno'}`,
  timeNote: (loop: boolean) => `Čas je ocena ${loop ? 'za cel krog' : 'v eno smer'} brez odmorov.`,
  difficultyUnknown: 'Vir ne navaja zanesljive ocene.', difficultyScope: 'Velja za opisani pristop, ne za trenutno stanje poti.',
  exactLine: 'Načrt uporabi natančno to črto. Poti ne računamo znova.', noTrail: 'Preverjene trase za to pot še nimamo. Potek je opisan v izvirnem viru; vmesnih točk in časov ne ocenjujemo.',
  planPoints: '»Načrtuj pohod« prenese izbrani točki na zemljevid; izračun se lahko razlikuje od objavljenega opisa.',
  planManual: '»Načrtuj pohod« odpre prazen zemljevid za izbiro točk.', checkBefore: 'Pred odhodom preveri trenutno stanje poti.',
  gone: {title: 'Ta pot ni več v katalogu', text: 'Če je med shranjenimi, ostane tam, dokler je ne odstraniš.'},
  invalid: {title: 'Poti ni mogoče odpreti', text: 'Zapis poti ni prestal preverjanja. Poskusi znova.'},
  offlineTitle: 'Pot potrebuje povezavo', unknown: {title: 'Pot ni na voljo', text: 'Te poti ni v trenutnem katalogu. Vrni se in izberi drugo pot.'},
};

// UI7 (docs/product/UI7_VSTOP_IN_PROFIL.md). No text here may address only men or only women.
export const authStrings = {
  tagline: 'Pohodi po Sloveniji', google: 'Nadaljuj z Googlom', email: 'Nadaljuj z e-pošto', back: 'Nazaj', loading: 'Pripravljamo tvojo pot …',
  titles: {login: 'Prijava', register: 'Ustvari račun', reset: 'Pozabljeno geslo'}, submit: {login: 'Prijavi se', register: 'Ustvari račun', reset: 'Pošlji povezavo'},
  name: 'Ime', address: 'E-pošta', password: 'Geslo', newPassword: 'Geslo, vsaj 8 znakov', showPassword: 'Pokaži geslo', hidePassword: 'Skrij geslo', forgot: 'Pozabljeno geslo?',
  resetLead: 'Na tvoj naslov pošljemo povezavo, s katero nastaviš novo geslo.',
  resetSent: 'Če račun s tem naslovom obstaja, je povezava za novo geslo na poti. Preveri tudi neželeno pošto.',
  nameInvalid: 'Ime naj vsebuje od 1 do 80 znakov.', registerInvalid: 'Vnesi ime (do 80 znakov) in geslo z vsaj 8 znaki.',
  nameLater: 'Račun je ustvarjen, ime pa ni shranjeno. Dodaš ga lahko v profilu.', nameSaved: 'Ime je shranjeno.', deleted: 'Račun je izbrisan.',
};
export const profileStrings = {
  // "Kako hodiš?"
  walking: 'Kako hodiš?', why: 'Po tem razvrstimo predloge in nastavimo tempo novih načrtov.', pace: 'Tempo', length: 'Dolžina pohoda', experience: 'Izkušnje', where: 'Kje najraje?',
  skip: 'Preskoči', finish: 'Končaj', save: 'Shrani', close: 'Zapri', areaLimit: (max: number) => `Izbereš lahko do ${max} območja.`,
  // "Profil"
  title: 'Profil', noName: 'Tvoj račun', avatar: 'Profilna fotografija', lengthShort: 'Dolžina', areas: 'Območja', unset: 'Ni izbrano',
  pending: 'Odgovori so shranjeni na telefonu. V račun se prenesejo, ko bo povezava.',
  privacy: 'Zasebnost', sources: 'Viri in licence', remote: 'Poti s spleta', logout: 'Odjava', remove: 'Izbriši račun', linkFailed: 'Povezave ni mogoče odpreti.',
  // "Račun"
  account: 'Račun', saveName: 'Shrani ime', signedInWith: (ways: string) => `Prijava: ${ways}`, ways: {google: 'Google', password: 'e-pošta in geslo'},
  newPassword: 'Pošlji povezavo za novo geslo',
};
export const deletionStrings = {
  title: 'Izbriši račun', what: 'Izbrisali bomo:', items: ['račun in odgovore iz »Kako hodiš?«', 'načrte in shranjene poti', 'opravljene pohode in posnete sledi na tem telefonu'],
  final: 'Tega ni mogoče razveljaviti. Datoteke PDF, ki jih imaš shranjene drugje, ostanejo.', hike: 'Pohod še ni zaključen. Najprej ga zaključi ali zavrzi, nato lahko izbrišeš račun.',
  confirmPassword: 'Za potrditev vnesi geslo.', confirmGoogle: 'Za potrditev se še enkrat prijavi z Googlom.', byPassword: 'Izbriši račun', byGoogle: 'Potrdi z Googlom in izbriši',
  wrongPassword: 'Geslo ni pravilno.', passwordMissing: 'Vnesi geslo.',
  running: 'Brišem račun …', stay: 'Ne zapiraj aplikacije.', failedTitle: 'Račun še ni izbrisan', failed: 'Račun še obstaja, del podatkov v oblaku pa je morda že izbrisan.', retry: 'Poskusi znova', leave: 'Nazaj v aplikacijo',
};
