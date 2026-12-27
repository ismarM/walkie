import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SelectedRouteSnapshotSchema, emptyFeatures, packLine, preparePlan, type LineKind, type LngLat, type MapAreaResponse, type MapFeatures } from '@walkie/shared';
import { buildExportPlan, exportFileName, overviewOf, overviewSize, type ExportPlan, type ExportSections, type ExportSource } from '../src/export/export-plan';
import { drawMap } from '../src/export/map-drawing';
import { PAGE, exportHtml, exportPages, type ExportMaps } from '../src/export/pages';
import { escapeXml, fitText, textWidth, wrapText } from '../src/export/svg-text';
import { exportStrings } from '../src/strings';
import { LJ, routeSnapshot, weatherFor } from './preparation-fixtures';

// UI3 (docs/product/UI3_IZVOZ_PDF.md) AC2–AC6, AC8, AC9 and AC11: what stands on the exported pages.
const ALL: ExportSections = {profile: true, timeline: true, gear: true}, TODAY = new Date(2027, 6, 9), DEPARTURE = '2027-07-10T08:00:00+02:00';
const base: ExportSource = {line: [[14.3906, 46.3586], [14.3977, 46.3544], [14.4047, 46.3503]]};
const catalogue: ExportSource = {...base, profile: [[0, 500], [1300, 620], [2400, 640]], highestMeters: 655, area: 'Julijske Alpe', unreviewed: true, holds: ['Vsebuje zelo zahteven odsek (T5 ali T6).'], start: 'Bled', end: 'Straža'};
function planOf({source = base, route = routeSnapshot(), departure = DEPARTURE as string | null, weather = false, name = 'Testni pohod', names = [] as (string | null)[]} = {}): ExportPlan {
  const schedule = {departureDateTime: departure, pace: null}, first = preparePlan(route, {...schedule, forecast: null});
  const forecast = weather ? {routeFingerprint: route.fingerprint, scheduleFingerprint: first.scheduleFingerprint, weather: weatherFor({route, schedule})} : null;
  return buildExportPlan({name, route, prepared: preparePlan(route, {...schedule, forecast}), source, names, today: TODAY})!;
}
const features = (over: Partial<MapFeatures> = {}): MapFeatures => ({...emptyFeatures(), ...over});
const area = (over: Partial<MapAreaResponse> = {}): MapAreaResponse => ({relief: {png: 'iVBORw0KGgo=', contourMeters: 20, labels: [[14.4, 46.356, 600, 20]]}, features: features({lines: {track: [packLine(base.line)]}}), names: [], ...over});
const mapsOf = (plan: ExportPlan, sheet: MapAreaResponse | null = area(), overview: MapAreaResponse | null = area({features: null})): ExportMaps => ({overview, sheets: plan.sheets.map(() => sheet)});
const texts = (svg: string) => [...svg.matchAll(/<text[^>]*>([^<]*)<\/text>/g)].map(match => match[1]!);
const pageTexts = (plan: ExportPlan, sections = ALL, maps = mapsOf(plan)) => exportPages(plan, sections, maps).map(page => texts(page.svg).join('\n'));

test('AC3: times, distances and gear are those of "Priprava"', () => {
  const route = routeSnapshot(), plan = planOf({weather: true}), prepared = preparePlan(route, {departureDateTime: DEPARTURE, pace: null, forecast: null});
  assert.equal(prepared.schedule.status, 'available');
  assert.deepEqual(plan.points.map(point => [point.number, point.clock, point.name, point.breakMinutes]), [[1, '8.00', 'Začetek', 0], [2, '8.40', 'Testna koča', 20], [3, '9.30', 'Cilj', 0]]);
  assert.deepEqual(plan.stats, [{label: 'Razdalja', value: '2,4 km'}, {label: 'Vzpon', value: '140 m'}, {label: 'Čas z odmori', value: '≈ 1 h 30 min'}]);
  const withForecast = preparePlan(route, {departureDateTime: DEPARTURE, pace: null, forecast: {routeFingerprint: route.fingerprint, scheduleFingerprint: prepared.scheduleFingerprint, weather: weatherFor({route, schedule: {departureDateTime: DEPARTURE, pace: null}})}});
  assert.deepEqual(plan.gear, withForecast.checklist.items.map(item => item.label)); assert.ok(plan.gear.includes('Topla plast'));
  assert.equal(plan.gearNote, 'Upošteva napoved Open-Meteo, 9. 7. 2027 ob 10.00 UTC');
  const [page] = pageTexts(plan);
  for (const text of ['Testni pohod', 'Sobota, 10. 7. 2027 · odhod 8.00', '8.40', 'Testna koča', '≈ 1 h 30 min', ...plan.gear]) assert.ok(page!.includes(text), text);
  assert.ok(!/°C|km\/h/.test(page!)); // no forecast values on paper
});
test('AC3: what is not known is left out, never estimated', () => {
  const own = planOf({departure: null});
  assert.ok(own.points.every(point => point.clock === null && point.elevation === null)); assert.equal(own.subtitle, ''); assert.equal(own.profile, null); assert.equal(own.gearNote, null);
  assert.ok(!own.stats.some(stat => stat.label === 'Najvišja točka'));
  const untimed = planOf({departure: null, route: SelectedRouteSnapshotSchema.parse({...routeSnapshot(), legs: routeSnapshot().legs.map(leg => ({...leg, durationSeconds: null})),
    stats: {...routeSnapshot().stats, providerDurationSeconds: null, elevationGainMeters: null}})});
  assert.deepEqual(untimed.stats.map(stat => stat.label), ['Razdalja']);
  assert.ok(!pageTexts(untimed)[0]!.includes('≈'));
  assert.equal(buildExportPlan({name: 'x', route: routeSnapshot(), prepared: preparePlan(routeSnapshot(), {departureDateTime: null, pace: null, forecast: null}), source: {line: []}, names: [], today: TODAY}), null);
});
test('names: searched places first, then stops, then the places a catalogue route knows; a return ends where it began', () => {
  assert.deepEqual(planOf({names: ['Dom', null, null]}).points.map(point => point.name), ['Dom', 'Testna koča', 'Cilj']);
  assert.deepEqual(planOf({source: catalogue}).points.map(point => point.name), ['Začetek, Bled', 'Testna koča', 'Cilj, Straža']);
  const back = planOf({source: {...catalogue, returns: true}});
  assert.equal(back.points.at(-1)!.name, 'Cilj, Bled'); assert.ok(back.subtitle.endsWith('tja in nazaj po isti poti'));
  const [first, sheet] = pageTexts(back); assert.ok(first!.includes('Višinski profil (v eno smer)')); assert.ok(sheet!.includes('Nazaj po isti poti.'));
});

test('AC4: each switch changes only its own part', () => {
  const plan = planOf({source: catalogue}), html = (sections: ExportSections) => exportHtml(plan, sections, mapsOf(plan));
  const parts: [keyof ExportSections, string][] = [['profile', 'data-part="profile"'], ['timeline', '>Časovnica in postanki<'], ['gear', '>Oprema<']];
  for (const [key, mark] of parts) {
    assert.ok(html(ALL).includes(mark), key);
    const off = html({...ALL, [key]: false}); assert.ok(!off.includes(mark), key);
    for (const [other, otherMark] of parts) if (other !== key) assert.ok(off.includes(otherMark), `${key} also removed ${other}`);
  }
  assert.ok(!exportHtml(planOf(), ALL, mapsOf(planOf())).includes('data-part="profile"')); // no measured heights, no profile
});
test('AC5: missing roads or relief are stated on the page', () => {
  const plan = planOf(), warning = `${exportStrings.noRoads} ${exportStrings.notEnough}`;
  assert.ok(!pageTexts(plan)[1]!.includes(warning));
  for (const sheet of [null, area({features: null})]) assert.ok(pageTexts(plan, ALL, mapsOf(plan, sheet))[1]!.includes(warning));
  const flat = pageTexts(plan, ALL, mapsOf(plan, area({relief: null}), null));
  assert.ok(flat[0]!.includes('Zemljevid brez reliefa.')); assert.ok(flat[1]!.includes('Zemljevid brez reliefa.')); assert.ok(!flat[1]!.includes('plastnice'));
  assert.ok(!flat[1]!.includes(warning)); assert.ok(!flat.join().includes('Terrain Tiles')); // no credit for data that is not there
});
test('AC6: names cannot add anything to the document', () => {
  const evil = '</text><script>alert(1)</script><img src=x onerror="a()">\'&\u0007', escaped = escapeXml(evil);
  assert.ok(!/[<>"'\u0007]/.test(escaped));
  const plan = planOf({name: evil, names: [evil, evil, evil], source: {...catalogue, area: evil, start: evil, end: evil, holds: [evil]}});
  const near = {latitude: 46.3544, longitude: 14.3977, elevationMeters: 100};
  const html = exportHtml(plan, ALL, mapsOf(plan, area({names: [{...near, name: evil, kind: 'peak'}], features: features({points: [['village', 1439800, 4635600, evil], ['hamlet', 1439500, 4635400, evil]]})}), area({features: null, names: [{...near, name: evil, kind: 'hut'}]})));
  assert.ok(!/<script|<img|onerror="/.test(html)); assert.ok(html.includes('&lt;/text'));
  assert.match(html, /default-src 'none'/); assert.ok(!/(?:src|href)="(?!data:image\/png;base64,)/.test(html)); // nothing is loaded from elsewhere
});
test('AC8: credits, "Nepregledano", the warning and the safety line stay when everything is switched off', () => {
  const plan = planOf({source: catalogue}), [first, sheet] = pageTexts(plan, {profile: false, timeline: false, gear: false});
  for (const text of ['Nepregledano', 'Opozorilo: Vsebuje zelo zahteven odsek (T5 ali T6).', 'V sili pokliči 112.', '© OpenStreetMap contributors (ODbL)', 'Terrain Tiles (Mapzen)', 'Copernicus']) assert.ok(first!.replace(/\n/g, ' ').includes(text), text);
  for (const text of ['V sili pokliči 112.', '© OpenStreetMap contributors (ODbL)', 'Terrain Tiles (Mapzen)', 'merilo 1 : 10.000', 'sever je zgoraj', 'Zemljevid je lahko nepopoln ali zastarel.']) assert.ok(sheet!.includes(text), text);
  assert.ok(!pageTexts(planOf())[0]!.includes('Nepregledano'));
});

test('UI5 AC5: a verified trail says "Preverjena trasa" and credits the makers of its own heights', () => {
  const {unreviewed: _, holds: __, ...line} = catalogue;
  const [first] = pageTexts(planOf({source: {...line, verified: true, heightsCredit: 'Produced using Copernicus data.'}}), {...ALL, timeline: false, gear: false}), text = first!.replace(/\n/g, ' ');
  assert.ok(text.includes('Preverjena trasa: črta se ujema z objavljenim opisom. To ni terenski ogled.'));
  assert.ok(text.includes('Višinski profil: Produced using Copernicus data.')); assert.ok(!text.includes('Nepregledano'));
});

test('AC9: ten points, the longest gear list and long names stay on the paper', () => {
  const long = 'Pot od Koče pri Triglavskih jezerih čez Prehodavce in Dolič do Triglavskega doma na Kredarici', count = 10;
  const line: LngLat[] = Array.from({length: count}, (_, i) => [14 + i * 0.012, 46.3 + (i % 3) * 0.01]);
  const waypoints = line.map(([longitude, latitude]) => ({longitude, latitude, timeZone: LJ, elevationMeters: 2500}));
  const route = SelectedRouteSnapshotSchema.parse({...routeSnapshot(), waypoints, legs: waypoints.slice(1).map(() => ({distanceMeters: 2000, durationSeconds: 3600})),
    stats: {distanceMeters: 18000, elevationGainMeters: 2400, providerDurationSeconds: 32400, statsSource: 'ors'},
    stops: waypoints.slice(1, -1).map((_, i) => ({waypointIndex: i + 1, label: long.slice(0, 95), breakMinutes: 30, source: 'user'}))});
  const plan = {...planOf({name: long, names: line.map(() => long), route, source: {...catalogue, line, profile: [[0, 500], [18000, 2500]], holds: [long, long, long]}}), gear: Array.from({length: 18}, (_, i) => `${i} ${long}`)};
  assert.equal(plan.points.length, 10); assert.ok(overviewSize(plan).height >= 60);
  const maps = mapsOf(plan, area({features: features({lines: Object.fromEntries((['major', 'road', 'service', 'track', 'trail', 'path', 'ferrata', 'marked', 'river', 'stream', 'cliff', 'lift', 'rail'] as LineKind[]).map(kind => [kind, [packLine(line)]]))})}));
  for (const [i, page] of exportPages(plan, ALL, maps).entries()) {
    const limit = i && plan.sheets[i - 1]!.orientation === 'landscape' ? PAGE.width : PAGE.height;
    assert.ok(page.bottom <= limit - 8, `page ${i + 1} ends at ${page.bottom} mm`);
  }
  // Every line of page 1 ends inside the right margin.
  for (const match of exportPages(plan, ALL, maps)[0]!.svg.split('data-part="overview"')[0]!.matchAll(/<text x="([\d.]+)"[^>]*font-size="([\d.]+)"( font-weight="700")?[^>]*>([^<]*)</g))
    assert.ok(Number(match[1]) + textWidth(match[4]!, Number(match[2]), !!match[3]) <= PAGE.width - 13, match[4]);
});
test('text is measured before it is placed', () => {
  assert.equal(textWidth('č', 10), textWidth('c', 10)); assert.ok(textWidth('漢', 10) >= 6);
  assert.ok(textWidth(fitText('Zelo dolgo ime koče', 20, 4), 4) <= 20); assert.equal(fitText('Krn', 20, 4), 'Krn');
  assert.deepEqual(wrapText('ena dve tri', 11, 4, 3), ['ena', 'dve tri'].flatMap(row => textWidth(row, 4) <= 11 ? [row] : row.split(' ')));
  assert.ok(wrapText('ena dve tri štiri pet', 12, 4, 2)[1]!.endsWith('…'));
});

const draw = (over: Partial<Parameters<typeof drawMap>[0]> = {}) => drawMap({frame: {west: 14.385, south: 46.345, east: 14.41, north: 46.364}, width: 190, height: 210, line: base.line, points: [{number: 1, at: base.line[0]!}, {number: 2, at: base.line[2]!}], area: area(), ...over});
test('AC2: route and points lie inside the maps; points at one place share a mark', () => {
  const plan = planOf(), {width, height} = overviewSize(plan), overview = overviewOf(plan);
  assert.ok(width > 0 && height > 0 && plan.line.every(([lon, lat]) => lon > overview.west && lon < overview.east && lat > overview.south && lat < overview.north));
  for (const sheet of plan.sheets) assert.ok(plan.points.every(({at: [lon, lat]}) => lon > sheet.frame.west && lon < sheet.frame.east && lat > sheet.frame.south && lat < sheet.frame.north));
  assert.equal([...draw().svg.matchAll(/data-part="pin"/g)].length, 2);
  const shared = draw({points: [{number: 1, at: base.line[0]!}, {number: 2, at: base.line[2]!}, {number: 3, at: base.line[0]!}]});
  assert.ok(texts(shared.svg).includes('1/3')); assert.equal([...shared.svg.matchAll(/data-part="pin"/g)].length, 2);
});
test('AC11: every kind has its own style and legend entry; the path under the route stays visible', () => {
  const kinds: LineKind[] = ['major', 'road', 'service', 'track', 'trail', 'path', 'ferrata', 'marked', 'stream'], line = [packLine(base.line)];
  const single = kinds.map(kind => draw({area: area({features: features({lines: {[kind]: line}})})}));
  single.forEach((drawing, i) => { assert.ok(drawing.legend.includes(kinds[i]!)); assert.ok(exportStrings.legend[kinds[i]!]); });
  const styles = single.map(drawing => drawing.svg.split('data-part="route"')[0]!.split('<path').slice(1).map(path => path.replace(/ d="[^"]*"/, '')).join());
  assert.equal(new Set(styles).size, kinds.length);
  assert.match(single[4]!.svg, /data-part="route"[^>]*stroke-opacity="0\.5"/); assert.ok(single[4]!.svg.indexOf('#c41e28') < single[4]!.svg.indexOf('data-part="route"'));
  const icons = draw({area: area({features: features({points: [['signpost', 1439000, 4635600, null], ['parking', 1439300, 4635750, null], ['drinking', 1439900, 4635300, null]]})})});
  for (const key of ['signpost', 'parking', 'drinking'] as const) assert.ok(icons.legend.includes(key), key);
  assert.ok(!draw().legend.includes('ferrata')); // only what is on the page
  const plan = planOf(), sheet = pageTexts(plan)[1]!; assert.ok(sheet.includes('tvoja pot') && sheet.includes('kolovoz') && !sheet.includes('železnica'));
});
test('direction arrows, kilometres and page links help to follow the route', () => {
  const drawing = draw({links: [{at: base.line[1]!, label: 'Naprej: zemljevid 2'}]});
  assert.ok([...drawing.svg.matchAll(/data-part="arrow"/g)].length >= 3); assert.equal([...drawing.svg.matchAll(/data-part="km"/g)].length, 1); assert.ok(texts(drawing.svg).includes('1 km'));
  assert.ok(texts(drawing.svg).includes('Naprej: zemljevid 2')); assert.ok(texts(drawing.svg).some(text => /^\d+ m$/.test(text)));
  const far = planOf({source: {line: Array.from({length: 300}, (_, i): LngLat => [14 + i * 0.0006, 46.3])}, route: routeSnapshot({waypoints: [{latitude: 46.3, longitude: 14, timeZone: LJ}, {latitude: 46.3, longitude: 14.09, timeZone: LJ}, {latitude: 46.3, longitude: 14.1794, timeZone: LJ}]})});
  assert.ok(far.sheets.length > 1); const pages = pageTexts(far);
  assert.equal(pages.length, far.sheets.length + 1); assert.ok(pages[1]!.includes(`Zemljevid 1/${far.sheets.length}`) && pages[1]!.includes('Naprej: zemljevid 2')); assert.ok(pages[2]!.includes('Z zemljevida 1'));
  assert.ok(pages[0]!.includes('Zemljevid 2'));
});
test('the file name keeps the plan name and is safe for every file system', () => {
  assert.equal(exportFileName('Drežnica – Krn'), 'Walkie – Drežnica – Krn.pdf'); assert.equal(exportFileName('../a/b:c?'), 'Walkie – a b c.pdf'); assert.equal(exportFileName(' // '), 'Walkie – Načrt pohoda.pdf');
});
