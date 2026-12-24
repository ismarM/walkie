import { COORDINATE_SCALE, cumulativeMeters, formatSlovenianNumber, projector, type AreaKind, type LineKind, type LngLat, type MapAreaResponse, type MapFrame } from '@walkie/shared';
import { round, svgText, textWidth } from './svg-text';

// Draws one map of the exported plan as SVG, in millimetres (docs/product/UI3_IZVOZ_PDF.md §3.2). Pure: everything drawn comes
// from the plan or from the loaded map data.
export type MapPoint = {number: number; at: LngLat};
export type LegendKey = 'route' | LineKind | AreaKind | 'signpost' | 'parking' | 'drinking' | 'hut' | 'peak';
export type MapDrawing = {svg: string; legend: LegendKey[]};
export type MapInput = {
  frame: MapFrame; width: number; height: number; line: readonly LngLat[]; points: readonly MapPoint[]; area: MapAreaResponse | null;
  /** The small map on page 1: no kilometre marks, fewer names. */
  overview?: boolean;
  /** Outlines of the detailed pages, drawn on the overview when there is more than one. */
  pages?: readonly {frame: MapFrame; label: string}[];
  /** Where the route leaves this page for another one. */
  links?: readonly {at: LngLat; label: string}[];
};
type XY = [number, number];
type Box = [x0: number, y0: number, x1: number, y1: number];
type LineStyle = {casing?: [string, number]; stroke: string; width: number; dash?: string; cap?: 'butt' | 'round'};
export const LINE_STYLES: Record<LineKind, LineStyle> = {
  stream: {stroke: '#4a8cc4', width: 0.2}, river: {stroke: '#4a8cc4', width: 0.6}, cliff: {stroke: '#6e6860', width: 0.35, dash: '0.25 0.45'},
  service: {casing: ['#8a8078', 0.62], stroke: '#ffffff', width: 0.38}, road: {casing: ['#786e64', 0.95], stroke: '#fff3b8', width: 0.68}, major: {casing: ['#786e64', 1.3], stroke: '#ffd98a', width: 1},
  rail: {casing: ['#444444', 0.6], stroke: '#ffffff', width: 0.35, dash: '1.2 1.2'}, lift: {stroke: '#444444', width: 0.25, dash: '1.6 0.5 0.3 0.5'},
  track: {casing: ['#fffaeb', 0.6], stroke: '#78543a', width: 0.32, dash: '1.7 0.5'}, marked: {stroke: '#c41e28', width: 0.34, dash: '1.1 0.9'},
  path: {stroke: '#323232', width: 0.24, dash: '0.8 0.5'}, trail: {stroke: '#c41e28', width: 0.36, dash: '1.1 0.5'}, ferrata: {stroke: '#7a1fa2', width: 0.45, dash: '0.35 0.4'},
};
const LINE_ORDER: LineKind[] = ['cliff', 'service', 'road', 'major', 'rail', 'lift', 'track', 'marked', 'path', 'trail', 'ferrata'];
export const AREA_FILL: Record<AreaKind, string> = {forest: '#d3e5c4', rock: '#e2ded4', water: '#9ecae8', building: '#60585a'};
export const ROUTE_COLOR = '#ec288c', ROUTE_WIDTH = 2;
const GROUND = '#f8f6ee', FOREST_GREEN = '#193d29', KM_COLOR = '#960a50';

const near = (a: Box, b: Box) => a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1];
const box = ([x, y]: XY, rx: number, ry = rx): Box => [x - rx, y - ry, x + rx, y + ry];
/** Position and direction along the drawn line. */
function along(line: readonly XY[], cumulative: readonly number[], meters: number): {at: XY; angle: number} {
  let i = 1;
  while (i < cumulative.length - 1 && cumulative[i]! < meters) i++;
  const [ax, ay] = line[i - 1]!, [bx, by] = line[i]!, length = cumulative[i]! - cumulative[i - 1]!, t = length ? Math.min(1, Math.max(0, (meters - cumulative[i - 1]!) / length)) : 0;
  return {at: [ax + (bx - ax) * t, ay + (by - ay) * t], angle: Math.atan2(by - ay, bx - ax) * 180 / Math.PI};
}
export const signpostIcon = ([x, y]: XY) => `<path d="M${round(x - 1.1)} ${round(y - 0.7)}h1.5l0.8 0.7l-0.8 0.7h-1.5z" fill="#facc28" stroke="#3c3214" stroke-width="0.18"/>`;
export const squareIcon = ([x, y]: XY, letter: string, fill: string) => `<rect x="${round(x - 1.2)}" y="${round(y - 1.2)}" width="2.4" height="2.4" rx="0.5" fill="${fill}" stroke="#fff" stroke-width="0.2"/>`
  + svgText(x, y + 0.65, letter, 1.8, {bold: true, fill: '#fff', anchor: 'middle'});
export const hutIcon = ([x, y]: XY) => `<path d="M${round(x)} ${round(y - 1.4)}l1.4 1.2v1.3h-2.8v-1.3z" fill="#aa3214" stroke="#fff" stroke-width="0.2"/>`;
export const peakIcon = ([x, y]: XY) => `<path d="M${round(x)} ${round(y - 1)}l0.95 1.7h-1.9z" fill="#3c281e" stroke="#fff" stroke-width="0.15"/>`;
export const PARKING = ['P', '#1e5ab4'] as const, WATER = ['V', '#2882c8'] as const;

export function drawMap(input: MapInput): MapDrawing {
  const {frame, width, height, line, points, area, overview = false} = input, project = projector(frame, width, height);
  const parts: string[] = [], legend = new Set<LegendKey>(['route']), taken: Box[] = [], page: Box = [0, 0, width, height];
  const inside = ([x, y]: XY, margin = 0) => x >= margin && y >= margin && x <= width - margin && y <= height - margin;
  const {features} = area ?? {features: null};

  /** Path data of packed lines, without the pieces that lie outside this page. */
  const pathOf = (packed: readonly number[], closed: boolean): string | null => {
    let lon = 0, lat = 0, data = '', x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (let i = 0; i + 1 < packed.length; i += 2) {
      lon += packed[i]!; lat += packed[i + 1]!;
      const [x, y] = project([lon / COORDINATE_SCALE, lat / COORDINATE_SCALE]);
      x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y);
      data += `${i ? 'L' : 'M'}${round(x)} ${round(y)}`;
    }
    return near([x0, y0, x1 + 0.001, y1 + 0.001], page) ? data + (closed ? 'z' : '') : null;
  };
  const areas = (kind: AreaKind) => {
    const data = (features?.areas[kind] ?? []).flatMap(rings => { const paths = rings.flatMap(ring => pathOf(ring, true) ?? []); return paths.length ? [paths.join('')] : []; });
    if (!data.length) return;
    legend.add(kind);
    // One path per area: overlapping areas of the same kind must not cancel each other with the even-odd rule.
    parts.push(`<g fill="${AREA_FILL[kind]}" fill-rule="evenodd">${data.map(d => `<path d="${d}"/>`).join('')}</g>`);
  };
  parts.push(`<rect width="${width}" height="${height}" fill="${GROUND}"/>`);
  const stroke = (data: string, color: string, size: number, dash?: string) => `<path d="${data}" fill="none" stroke="${color}" stroke-width="${size}" stroke-linejoin="round"${dash ? ` stroke-dasharray="${dash}"` : ' stroke-linecap="round"'}/>`;
  const lines = (kinds: readonly LineKind[]) => {
    const drawn = kinds.map(kind => ({style: LINE_STYLES[kind], kind, data: (features?.lines[kind] ?? []).flatMap(packed => pathOf(packed, false) ?? []).join('')})).filter(item => item.data);
    // All edges first, then the lines, so crossings look joined.
    for (const {kind, style, data} of drawn) { legend.add(kind); if (style.casing) parts.push(stroke(data, style.casing[0], style.casing[1])); }
    for (const {style, data} of drawn) parts.push(stroke(data, style.stroke, style.width, style.dash));
  };
  areas('forest'); areas('rock');
  lines(['stream', 'river']); // under the lakes: OpenStreetMap leads rivers through them
  areas('water');
  if (area?.relief) parts.push(`<image x="0" y="0" width="${width}" height="${height}" preserveAspectRatio="none" href="data:image/png;base64,${area.relief.png}"/>`);
  areas('building');
  lines(LINE_ORDER);

  const route = line.map(project), cumulative = cumulativeMeters(line), total = cumulative.at(-1) ?? 0;
  const mmPerMeter = width / ((frame.east - frame.west) * 111320 * Math.cos((frame.north + frame.south) / 2 * Math.PI / 180));
  const routeData = route.map(([x, y], i) => `${i ? 'L' : 'M'}${round(x)} ${round(y)}`).join('');
  // See-through, so the path under the route and its junctions stay visible.
  parts.push(`<path data-part="route" d="${routeData}" fill="none" stroke="${ROUTE_COLOR}" stroke-opacity="${overview ? 0.85 : 0.5}" stroke-width="${overview ? 1.1 : ROUTE_WIDTH}" stroke-linejoin="round" stroke-linecap="round"/>`);
  const arrowEvery = 16 / mmPerMeter;
  if (!overview) for (let m = arrowEvery / 2; m < total; m += arrowEvery) {
    const before = along(route, cumulative, Math.max(0, m - 0.8 / mmPerMeter)).at, after = along(route, cumulative, Math.min(total, m + 0.8 / mmPerMeter)).at, {at} = along(route, cumulative, m);
    if (inside(at)) parts.push(`<path data-part="arrow" d="M1 0L-0.8 0.75L-0.35 0L-0.8 -0.75z" fill="#fff" stroke="${KM_COLOR}" stroke-width="0.15" transform="translate(${round(at[0])} ${round(at[1])}) rotate(${round(Math.atan2(after[1] - before[1], after[0] - before[0]) * 180 / Math.PI)})"/>`);
  }
  for (const {frame: other, label} of input.pages ?? []) {
    const [x0, y0] = project([other.west, other.north]), [x1, y1] = project([other.east, other.south]);
    parts.push(`<rect data-part="page" x="${round(x0)}" y="${round(y0)}" width="${round(x1 - x0)}" height="${round(y1 - y0)}" fill="none" stroke="${FOREST_GREEN}" stroke-width="0.35" stroke-dasharray="1.6 0.9"/>`);
    const at: XY = [Math.max(1, x0) + 1, Math.max(1, y0) + 3.2];
    if (inside(at)) { parts.push(svgText(at[0], at[1], label, 2.7, {bold: true, fill: FOREST_GREEN, halo: 0.7})); taken.push([at[0], at[1] - 3, at[0] + textWidth(label, 2.7, true), at[1] + 1]); }
  }

  // --- marks: pins first, then kilometres, then what helps to find the place -----------------------------------------
  const top: string[] = [];
  const groups: {at: XY; numbers: number[]}[] = [];
  for (const {number, at} of points) {
    const spot = project(at), same = groups.find(group => Math.hypot(group.at[0] - spot[0], group.at[1] - spot[1]) < 3.5);
    if (same) same.numbers.push(number); else groups.push({at: spot, numbers: [number]});
  }
  const pins = groups.filter(group => inside(group.at));
  for (const {at, numbers} of pins) {
    const text = numbers.join('/'), half = Math.max(2.1, textWidth(text, 2.8, true) / 2 + 1);
    top.push(`<rect data-part="pin" x="${round(at[0] - half)}" y="${round(at[1] - 2.1)}" width="${round(half * 2)}" height="4.2" rx="2.1" fill="${FOREST_GREEN}" stroke="#fff" stroke-width="0.4"/>${svgText(at[0], at[1] + 1, text, 2.8, {bold: true, fill: '#fff', anchor: 'middle'})}`);
    taken.push(box(at, half + 0.3, 2.4));
  }
  const pinBoxes = [...taken];
  const scaleSteps = [100, 200, 250, 500, 1000, 2000, 5000, 10000, 20000], bar = scaleSteps.reverse().find(step => step * mmPerMeter <= width * 0.22) ?? 100, barLength = bar * mmPerMeter;
  taken.push([width - barLength - 5.5, height - 9, width, height]);
  // Huts and signposts by the route keep their place; page links and kilometre labels go around them.
  const landmarks: Box[] = overview ? [] : [...(area?.names ?? []).filter(item => item.kind === 'hut').map(item => project([item.longitude, item.latitude])),
    ...(features?.points ?? []).filter(([kind]) => kind === 'signpost').map(([, lon, lat]) => project([lon / COORDINATE_SCALE, lat / COORDINATE_SCALE]))].filter(at => inside(at)).map(at => box(at, 1.4));
  const routeBoxes: Box[] = [];
  for (let m = 0; m <= total; m += 1.5 / mmPerMeter) { const {at} = along(route, cumulative, m); if (inside(at, -2)) routeBoxes.push(box(at, 1.2)); }
  const free = (candidate: Box, avoidRoute = true) => candidate[0] >= 0.8 && candidate[1] >= 0.8 && candidate[2] <= width - 0.8 && candidate[3] <= height - 0.8
    && !taken.some(other => near(candidate, other)) && !(avoidRoute && routeBoxes.some(other => near(candidate, other)));
  /** Puts a label at the first free place around a point; without one it is left out. */
  const place = (at: XY, text: string, size: number, gap: number, draw: (x: number, y: number, w: number) => string, padding = 0.4, bold = true, avoid: readonly Box[] = []): boolean => {
    const w = textWidth(text, size, bold) + padding * 2, h = size + padding * 2;
    for (const reach of [gap, gap * 2, gap * 3.2]) for (const [dx, dy] of [[1, 0], [-1, 0], [0, -1], [0, 1], [0.75, -0.75], [-0.75, 0.75], [0.75, 0.75], [-0.75, -0.75]] as const) {
      const cx = at[0] + dx * (reach + w / 2), cy = at[1] + dy * (reach + h / 2), candidate: Box = [cx - w / 2, cy - h / 2, cx + w / 2, cy + h / 2];
      if (free(candidate) && !avoid.some(other => near(candidate, other))) { taken.push(candidate); top.push(draw(cx, cy, w)); return true; }
    }
    return false;
  };
  if (!overview) {
    for (const {at, label} of input.links ?? []) {
      const spot = project(at);
      if (inside(spot)) place(spot, label, 2.8, 3, (x, y, w) => `<g data-part="link"><rect x="${round(x - w / 2)}" y="${round(y - 2.1)}" width="${round(w)}" height="4.2" rx="0.8" fill="#fff" stroke="${FOREST_GREEN}" stroke-width="0.35"/>${svgText(x, y + 1, label, 2.8, {bold: true, fill: FOREST_GREEN, anchor: 'middle'})}</g>`, 0.8, true, landmarks);
    }
    for (let km = 1; km * 1000 < total; km++) {
      const {at} = along(route, cumulative, km * 1000), text = `${km} km`;
      if (!inside(at) || pinBoxes.some(other => near(box(at, 0.6), other))) continue;
      top.push(`<circle data-part="km" cx="${round(at[0])}" cy="${round(at[1])}" r="0.75" fill="${KM_COLOR}" stroke="#fff" stroke-width="0.25"/>`);
      place(at, text, 2.5, 1.6, (x, y, w) => `<rect x="${round(x - w / 2)}" y="${round(y - 1.6)}" width="${round(w)}" height="3.2" rx="0.7" fill="${KM_COLOR}" stroke="#fff" stroke-width="0.25"/>${svgText(x, y + 0.9, text, 2.5, {bold: true, fill: '#fff', anchor: 'middle'})}`, 0.7, true, landmarks);
    }
  }
  const distance = (at: XY) => route.reduce((best, [x, y]) => Math.min(best, Math.hypot(x - at[0], y - at[1])), Infinity) / mmPerMeter;
  const onPin = (at: XY) => pinBoxes.some(other => near(box(at, 0.3), other));
  const icon = (key: LegendKey, at: XY, svg: string, size: number, force = false) => {
    if (!inside(at, 1) || onPin(at) || (!force && taken.some(other => near(box(at, size), other)))) return;
    legend.add(key); top.push(svg); taken.push(box(at, size));
  };
  if (!overview) for (const [kind, lon, lat] of features?.points ?? []) {
    const at = project([lon / COORDINATE_SCALE, lat / COORDINATE_SCALE]);
    if (!inside(at)) continue;
    if (kind === 'signpost') icon('signpost', at, signpostIcon(at), 1);
    else if (kind === 'parking' && distance(at) < 500) icon('parking', at, squareIcon(at, ...PARKING), 1.3);
    else if (kind === 'drinking' && distance(at) < 500) icon('drinking', at, squareIcon(at, ...WATER), 1.3);
  }

  // --- names ---------------------------------------------------------------------------------------------------------
  const label = (at: XY, text: string, size: number, gap: number, fill: string, bold = true) => inside(at) && place(at, text, size, gap, (x, y) => svgText(x, y + size * 0.36, text, size, {bold, fill, anchor: 'middle', halo: 0.6}), 0.3, bold);
  const settlements = (kind: 'town' | 'village' | 'hamlet', size: number, bold: boolean) => {
    for (const [type, lon, lat, name] of features?.points ?? []) if (type === kind && name) label(project([lon / COORDINATE_SCALE, lat / COORDINATE_SCALE]), name, size, kind === 'hamlet' ? 0.6 : 1.8, '#1e1e1e', bold);
  };
  settlements('town', 4.4, true); settlements('village', 3.6, true);
  // Names near the route matter most; on the small map only the best known few fit anyway.
  const names = (area?.names ?? []).map(item => ({...item, at: project([item.longitude, item.latitude])})).filter(item => inside(item.at, 1.5));
  const rank = (item: (typeof names)[number]) => (item.kind === 'hut' ? 0 : item.kind === 'peak' ? 1 : 2) * 10000 - (item.elevationMeters ?? 0) + distance(item.at) * 2;
  for (const item of names.map(value => ({value, order: rank(value)})).sort((a, b) => a.order - b.order).slice(0, overview ? 14 : 70).map(entry => entry.value)) {
    const text = item.elevationMeters === null || item.kind === 'lake' ? item.name : `${item.name} ${formatSlovenianNumber(item.elevationMeters)}`, size = overview ? 2.5 : 2.8;
    if (item.kind === 'hut') icon('hut', item.at, hutIcon(item.at), 1.5, true);
    else if (item.kind === 'peak') icon('peak', item.at, peakIcon(item.at), 1);
    label(item.at, text, size, onPin(item.at) ? 2.6 : 1.6, item.kind === 'hut' ? '#82230a' : item.kind === 'lake' ? '#1c5f96' : '#2d231e', item.kind === 'hut' || item.kind === 'peak');
  }
  settlements('hamlet', 2.6, false);
  if (!overview) for (const [lon, lat, meters, angle] of area?.relief?.labels ?? []) {
    const at = project([lon, lat]), text = String(meters);
    if (!free(box(at, 2.6, 2.2))) continue;
    taken.push(box(at, 2.6, 2.2)); top.push(svgText(at[0], at[1], text, 2, {fill: '#785028', anchor: 'middle', halo: 0.5, rotate: angle}));
  }

  // --- scale bar -----------------------------------------------------------------------------------------------------
  const length = barLength, right = width - 3, bottom = height - 3;
  top.push(`<g data-part="scale"><rect x="${round(right - length - 2)}" y="${round(bottom - 5.6)}" width="${round(length + 4)}" height="7" fill="#fff" fill-opacity="0.9"/><path d="M${round(right - length)} ${round(bottom - 1)}v0.9H${round(right)}v-0.9" fill="none" stroke="${FOREST_GREEN}" stroke-width="0.5"/>`
    + `${svgText(right - length / 2, bottom - 1.6, bar >= 1000 ? `${bar / 1000} km` : `${bar} m`, 2.6, {bold: true, fill: FOREST_GREEN, anchor: 'middle'})}</g>`);
  return {svg: `<svg x="0" y="0" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" overflow="hidden">${parts.join('')}${top.join('')}</svg>`, legend: [...legend]};
}
