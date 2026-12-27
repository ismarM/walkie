import { clockInZone, formatHikingDistance, formatHikingDuration, formatSlovenianNumber, type FixClass } from '@walkie/shared';

// F7: every user-visible string of the hike experience (Slovenian). A test scans all of it for guarantee words (AC-S1): the UI states
// facts and their uncertainty, never that the user is safe, on the right trail, or what to decide.
export const HIKE_ZONE = 'Europe/Ljubljana';
export const hikeStrings = {
  start: 'Začni pohod', startTitle: 'Začni pohod', cancel: 'Prekliči', close: 'Zapri', back: 'Nazaj',
  beforeTitle: 'Pred odhodom',
  before: [
    'GPS je lahko netočen, posebej v gozdu, soteskah, megli in ob previsih.',
    'Črta na zemljevidu je načrt iz podatkov OpenStreetMap/ORS in se lahko razlikuje od poti na terenu.',
    'Preverite vreme in razmere, vzemite zemljevid in povejte nekomu, kam greste. Walkie ne zagotavlja varnosti na poti.',
    'V sili pokličite 112.',
  ],
  verified: 'Trasa se ujema z objavljenim opisom, vendar se lahko razlikuje od poti na terenu.',
  unreviewed: 'Pot iz kataloga ni pregledana; črta je lahko nepopolna in se razlikuje od poti na terenu.',
  listError: 'Seznama pohodov ni mogoče prebrati.',
  battery: 'Naj bo telefon napolnjen; GPS in zaslon porabljata baterijo.',
  foregroundNote: 'Sledenje deluje, ko je Walkie odprt. Ko se zaslon izklopi ali odprete drugo aplikacijo, se sledenje ustavi; pri vrnitvi v Walkie se vrzel zabeleži.',
  offlineNote: 'Pohod deluje tudi brez povezave. Zemljevid brez povezave ni na voljo; črta poti ostane vidna.',
  accept: 'Razumem, začni', unlockFirst: 'Dovoljenje za lokacijo',
  permission: {
    denied: 'Dostop do lokacije ni dovoljen. Brez njega Walkie ne more slediti pohodu.', blocked: 'Dostop do lokacije je izklopljen v nastavitvah.',
    services_off: 'Lokacijske storitve so izklopljene.', unavailable: 'Lokacije trenutno ni mogoče pridobiti.',
  },
  openSettings: 'Odpri nastavitve', retry: 'Poskusi znova', noLocationView: 'Brez lokacije: prikazana je le pot.',
  plannedTime: (seconds: number) => `načrtovano približno ${formatHikingDuration(seconds)}`,
  planFigures: (meters: number, seconds: number | null) => `${formatHikingDistance(meters)}${seconds !== null ? ` · ${formatHikingDuration(seconds)} (ocena)` : ''}`,
  noTiming: 'Za ta načrt ni časovne ocene, zato ni prikazan predviden prihod.',
  // active
  walked: 'Prehojeno, približno', remaining: 'Preostalo, približno', arrival: 'Prihod', walkingTime: 'Čas hoje',
  approx: (text: string) => `približno ${text}`, ratherOn: (clock: string) => `približno ob ${clock}`,
  drift: (seconds: number) => Math.abs(seconds) < 120 ? 'Približno po načrtu.' : seconds > 0 ? `Približno ${formatHikingDuration(seconds)} za načrtom.` : `Približno ${formatHikingDuration(-seconds)} pred načrtom.`,
  etaBasis: 'Ocena temelji na načrtu, ne na vaši hitrosti.',
  next: (label: string | null, meters: number, clock: string, isEnd: boolean) => `${isEnd ? 'Cilj' : label ? `Naslednji postanek: ${label}` : 'Naslednji postanek'} · ${formatHikingDistance(meters)} · ${`približno ob ${clock}`}`,
  elevation: (current: number | null, ascent: number | null) => `${current !== null ? `Višina po profilu poti: ${formatSlovenianNumber(current)} m` : ''}${current !== null && ascent !== null ? ' · ' : ''}${ascent !== null ? `do cilja še približno +${formatSlovenianNumber(Math.round(ascent))} m` : ''}`,
  noPosition: '—',
  // chips and banners (one banner at a time)
  gps: {
    ok: (cls: FixClass, m: number) => `GPS: ${cls === 'good' ? 'dober' : cls === 'fair' ? 'srednji' : 'slab'} (±${Math.round(m)} m)`,
    searching: 'Iščem GPS …', lost: 'GPS signal je slab ali ni na voljo', paused: 'Sledenje je v pavzi', none: 'Brez lokacije',
  },
  lastKnown: (minutes: number) => minutes < 1 ? 'Zadnja znana lokacija' : `Zadnja znana lokacija pred ${minutes} min`,
  determining: 'Določam položaj na poti …',
  farFromStart: (meters: number) => `Začetek poti je približno ${formatHikingDistance(meters)} stran.`,
  offRoute: (meters: number | null) => `Morda ste zunaj načrtovane poti${meters !== null ? ` (približno ${Math.round(meters / 10) * 10} m)` : ''}.`,
  offRouteHint: 'Zemljevid poti je lahko nepopoln.', showRoute: 'Pokaži pot', acknowledge: 'Razumem',
  recovered: 'Spet blizu poti',
  reduced: 'Natančna lokacija je izklopljena, zato položaj ni uporaben. Vklopite jo v nastavitvah.',
  interrupted: 'Sledenje je prekinjeno, ker dostop do lokacije ni na voljo.',
  backgroundGap: (from: string, to: string) => `Sledenje je bilo prekinjeno od ${from} do ${to}, ker Walkie ni bil odprt.`,
  saveError: 'Pohoda ni mogoče shraniti. Sledenje se nadaljuje v pomnilniku.',
  arrived: 'Prišli ste na konec načrtovane poti.',
  // controls
  pause: 'Pavza', resume: 'Nadaljuj', finish: 'Zaključi pohod', recenter: 'Moj položaj', fitRoute: 'Celotna pot', more: 'Več',
  keepAwake: 'Zaslon ostane prižgan', keepAwakeNote: 'Prižgan zaslon porabi več baterije; brez njega se sledenje ustavi.',
  confirmFinishTitle: 'Zaključim pohod?', confirmFinishFar: 'Še niste na koncu načrtovane poti.', confirmFinishBody: 'Sled in povzetek ostaneta na tem telefonu.',
  // restore
  inProgress: 'Pohod v teku', restoreSince: (minutes: number) => minutes < 2 ? 'Zadnji položaj pred nekaj trenutki.' : `Zadnji položaj pred ${minutes < 120 ? `${minutes} min` : `${Math.round(minutes / 60)} h`}.`,
  restoreStale: 'Zadnji položaj je star več kot 12 ur. Pohod lahko le zaključite.',
  restoreHint: 'Pohod se ne nadaljuje sam; sledenje začne šele, ko pritisnete Nadaljuj.',
  continue: 'Nadaljuj', finishRestored: 'Zaključi', discard: 'Zavrži', discardTitle: 'Zavržem pohod?', discardBody: 'Sled tega pohoda bo izbrisana.',
  unreadable: 'Shranjenega pohoda ni mogoče prebrati. Datoteka je ohranjena ob strani, nov pohod lahko začnete.',
  // summary
  summaryTitle: 'Povzetek pohoda', summaryNote: 'Vrednosti so približne.',
  summaryRoute: 'Pot po načrtu', summaryTrack: 'Zabeležena sled (približno)', summaryElapsed: 'Skupni čas', summaryMoving: 'Čas gibanja', summaryPlanned: 'Načrtovano',
  summaryAscentProfile: 'Vzpon po profilu poti', summaryAscentPlan: 'Načrtovani vzpon', summaryGaps: 'Prekinitve sledenja', summaryOff: 'Opozorila o poti',
  gapLine: (from: string, to: string) => `od ${from} do ${to}`,
  deleteTrack: 'Izbriši sled', deleteTrackTitle: 'Izbrišem sled?', deleteTrackBody: 'Sled in povzetek bosta odstranjena s telefona.',
  // history
  historyEmpty: 'Tu bodo tvoji pohodi.', historyNote: 'Sledi so shranjene samo na tem telefonu.',
  deleteAll: 'Izbriši vse sledi', deleteAllTitle: 'Izbrišem vse sledi?', deleteAllBody: 'Vsi shranjeni pohodi bodo odstranjeni s telefona.', delete: 'Izbriši',
  openHike: 'Odpri pohod',
  cannotStart: 'Tega načrta ni mogoče uporabiti za pohod.',
  noHike: 'Ni aktivnega pohoda.',
  // F7-4: experimental background tracking (development builds only; unverified on a phone)
  background: {
    title: 'Sledenje v ozadju (poskusno)',
    note: 'Razvojna možnost: sledenje lahko teče tudi, ko je zaslon izklopljen ali je odprta druga aplikacija. Delovanje na telefonu še ni preverjeno. iOS med sledenjem prikaže moder indikator, baterija pa se porablja hitreje.',
    limits: 'Če aplikacijo zaprete (povlečete stran), se sledenje po pričakovanju ustavi. Dovoljenje »Vedno« ni potrebno in se ne zahteva.',
    on: 'Sledenje v ozadju je vklopljeno (poskusno).',
    fallback: 'Sledenje v ozadju ni na voljo, zato sledenje deluje le, ko je Walkie odprt.',
    restoreOn: 'Ta pohod je bil začet s sledenjem v ozadju (poskusno).',
  },
} as const;

export const clockOf = (epochMs: number) => clockInZone(epochMs, HIKE_ZONE);
export const dateOf = (epochMs: number) => new Intl.DateTimeFormat('sl-SI', {day: 'numeric', month: 'numeric', year: 'numeric', timeZone: HIKE_ZONE}).format(new Date(epochMs));

/** All strings, flattened, for the guarantee-word scan (AC-S1). */
export function allHikeStrings(): string[] {
  const out: string[] = [];
  const walk = (value: unknown) => {
    if (typeof value === 'string') out.push(value);
    else if (Array.isArray(value)) value.forEach(walk);
    else if (typeof value === 'function') { try { const r = (value as (...a: never[]) => unknown)(...([60, 80, 'x', 1, 'a'] as never[])); if (typeof r === 'string') out.push(r); } catch { /* formatting helper needs real input */ } }
    else if (value && typeof value === 'object') Object.values(value).forEach(walk);
  };
  walk(hikeStrings);
  return out;
}
