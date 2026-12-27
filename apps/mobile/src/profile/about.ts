import { MAP_CREDITS, homeRoutes, verifiedTrail } from '@walkie/shared';

/** UI7 §5: only what the code does, each sentence checked against it (docs/testing/UI7_VERIFICATION.md). Change the code and this text together. */
export const PRIVACY: readonly {title: string; lines: readonly string[]}[] = [
  {title: 'V tvojem računu', lines: ['E-poštni naslov, ime, odgovori iz »Kako hodiš?«, načrti in shranjene poti. Pri prijavi z Googlom tudi povezava do tvoje fotografije.',
    'Hrani jih Google Firebase, načrte, poti in odgovore v Frankfurtu. Drugi uporabniki jih ne vidijo.']},
  {title: 'Samo na tem telefonu', lines: ['Opravljeni pohodi, posnete sledi in odkljukana oprema. Ob menjavi telefona se ne prenesejo.']},
  {title: 'Kaj gre na naš strežnik', lines: ['Točke in potek poti, datum pohoda, iskano besedilo s središčem zemljevida in območje zemljevida za PDF. Brez tvojega imena in računa.',
    'Strežnik z njimi vpraša openrouteservice, Open-Meteo, strežnike OpenStreetMap in zbirko javnih višinskih podatkov.', 'Zemljevid v aplikaciji prikazuje Apple ali Google, zato vidi, kateri del zemljevida gledaš.']},
  {title: 'Lokacija', lines: ['Uporabimo jo šele, ko se dotakneš gumba za lokacijo, in med pohodom, ki ga začneš.',
    'V ozadju se pohod snema samo, če to zanj vklopiš, in najdlje do konca pohoda.', 'Sled pohoda ostane na telefonu. Če svojo lokacijo izbereš za točko poti, gre na strežnik kot vsaka druga točka.']},
  {title: 'Izbris', lines: ['V »Profil« izberi »Izbriši račun«. Izbrišejo se račun, vse v njem in pohodi tega računa na tem telefonu.']},
];

type Source = {text: string; links: readonly {label: string; url: string}[]};
const ODBL = {label: 'ODbL 1.0', url: 'https://opendatacommons.org/licenses/odbl/1-0/'}, CC_BY = {label: 'CC BY 4.0', url: 'https://creativecommons.org/licenses/by/4.0/'};
/** Elevation sources of the verified trails, as written in their data. */
const heights = [...new Set(homeRoutes.flatMap(route => { const elevation = verifiedTrail(route.id)?.elevation; return elevation?.status === 'verified' ? [elevation.attribution] : []; }))];
export const SOURCES: readonly {title: string; items: readonly Source[]}[] = [
  {title: 'Zemljevid in poti', items: [
    {text: '© OpenStreetMap contributors', links: [{label: 'Avtorske pravice', url: 'https://www.openstreetmap.org/copyright'}, ODBL]},
    {text: 'Izračun poti in iskanje krajev: © openrouteservice.org by HeiGIT', links: [{label: 'openrouteservice', url: 'https://openrouteservice.org/'}]},
  ]},
  {title: 'Opisi poti', items: homeRoutes.map(route => ({text: `${route.name}: ${route.source.name}`, links: [{label: 'Vir', url: route.source.url}]}))},
  {title: 'Višine', items: [...heights, `Relief v PDF: ${MAP_CREDITS.relief}`].map(text => ({text, links: []}))},
  {title: 'Vreme', items: [{text: 'Open-Meteo.com', links: [{label: 'Open-Meteo', url: 'https://open-meteo.com/'}, CC_BY]}]},
  {title: 'Fotografije', items: homeRoutes.map(({photo}) => ({text: `${photo.title}, ${photo.author}`, links: [{label: 'Izvirnik', url: photo.url}, {label: photo.license, url: photo.licenseUrl}]}))},
];
