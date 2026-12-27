import { MAP_CREDITS, formatSlovenianNumber, formatHikingDistance, type LngLat, type MapAreaResponse } from '@walkie/shared';
import { exportStrings as t } from '../strings';
import { overviewOf, overviewSize, type ExportPlan, type ExportSections } from './export-plan';
import { AREA_FILL, LINE_STYLES, PARKING, ROUTE_COLOR, ROUTE_WIDTH, WATER, drawMap, hutIcon, peakIcon, signpostIcon, squareIcon, type LegendKey, type MapPoint } from './map-drawing';
import { FONT_FAMILY, escapeXml, fitText, round, svgText, textWidth, wrapText } from './svg-text';

// The pages of the exported plan. Each page is one SVG in millimetres that fills the paper width, so the preview, iOS and Android
// show the same layout whatever number of pixels they give a page.
export const PAGE = {width: 210, height: 297} as const;
const M = 14, INNER = PAGE.width - 2 * M, GREEN = '#193d29', TEXT = '#24392d', MUTED = '#566a5b', LINE = '#d5dfd0', RED = '#982121', AMBER = '#8a5a00';
export type ExportMaps = {overview: MapAreaResponse | null; sheets: readonly (MapAreaResponse | null)[]};
export type Page = {svg: string; /** Lowest used position in millimetres (tests check that nothing leaves the paper). */ bottom: number};

const logo = (x: number, y: number) => `<path d="M${x} ${y}l3.2-5.2l1.7 2.6l1-1.5l2.6 4.1z" fill="${GREEN}"/>${svgText(x + 10, y, 'Walkie', 4.8, {bold: true, fill: GREEN})}`;
const rule = (y: number) => `<path d="M${M} ${round(y)}h${INNER}" stroke="${LINE}" stroke-width="0.25"/>`;
const mapPoints = (plan: ExportPlan): MapPoint[] => plan.points.map(({number, at}) => ({number, at}));
function creditsOf(maps: readonly (MapAreaResponse | null)[], plan: ExportPlan): string {
  return [`${t.map}: ${MAP_CREDITS.osm}.`, maps.some(map => map?.relief) && `${t.relief}: ${MAP_CREDITS.relief}.`, plan.profile && plan.heightsCredit && t.heightsCredit(plan.heightsCredit)].filter(Boolean).join(' ');
}

/** The small map has no roads, but the towns and villages already loaded for the detailed pages help to place it. */
function withSettlements(maps: ExportMaps): MapAreaResponse | null {
  const points = new Map(maps.sheets.flatMap(sheet => sheet?.features?.points ?? []).filter(([kind]) => kind === 'town' || kind === 'village').map(point => [point.join('|'), point]));
  return maps.overview || points.size ? {relief: maps.overview?.relief ?? null, names: maps.overview?.names ?? [], features: {lines: {}, areas: {}, points: [...points.values()]}} : null;
}

export function planPage(plan: ExportPlan, sections: ExportSections, maps: ExportMaps): Page {
  const out: string[] = [];
  let y = 21;
  const titleSize = textWidth(plan.name, 8, true) <= INNER - 34 ? 8 : 6;
  for (const row of wrapText(plan.name, INNER - 34, titleSize, 2, true)) { out.push(svgText(M, y, row, titleSize, {bold: true, fill: GREEN})); y += titleSize * 1.1; }
  out.push(logo(PAGE.width - M - 26, 21));
  y += 6.4 - titleSize * 1.1;
  if (plan.subtitle) { out.push(svgText(M, y, fitText(plan.subtitle, INNER, 3.5), 3.5, {fill: MUTED})); y += 5; }
  if (plan.unreviewed) { out.push(`<g data-part="unreviewed">${svgText(M, y, t.unreviewed, 3.2, {bold: true, fill: AMBER})}</g>`); y += 4.8; }
  if (plan.verified) { out.push(`<g data-part="verified">${svgText(M, y, t.verified, 3.2, {bold: true, fill: GREEN})}</g>`); y += 4.8; }
  for (const hold of plan.holds) { out.push(`<g data-part="hold">${svgText(M, y, fitText(`${t.warning}: ${hold}`, INNER, 3.2, true), 3.2, {bold: true, fill: RED})}</g>`); y += 4.8; }

  const size = overviewSize(plan), gearRows = Math.ceil(plan.gear.length / 3);
  const drawing = drawMap({frame: overviewOf(plan), ...size, line: plan.line, points: mapPoints(plan), area: withSettlements(maps), overview: true,
    pages: plan.sheets.length > 1 ? plan.sheets.map((sheet, i) => ({frame: sheet.frame, label: t.sheetShort(i + 1)})) : []});
  out.push(`<g data-part="overview" transform="translate(${M} ${round(y)})">${drawing.svg}</g>`);
  y += size.height + 3.8;
  out.push(svgText(M, y, fitText([t.detailNext(plan.sheets.length), !maps.overview?.relief && t.noRelief].filter(Boolean).join(' '), INNER, 2.7), 2.7, {fill: MUTED}));
  y += 6;
  plan.stats.forEach(({label, value}, i) => { const x = M + i * INNER / 4; out.push(svgText(x, y, label, 3, {fill: MUTED}), svgText(x, y + 5.2, value, 5, {bold: true, fill: GREEN})); });
  y += 11.5;

  const showProfile = sections.profile && plan.profile !== null, top = y;
  if (sections.timeline) {
    const width = showProfile ? 116 : INNER, elevations = plan.points.some(point => point.elevation), nameX = M + (plan.timed ? 21 : 7);
    out.push(svgText(M, y, t.timeline, 3.4, {bold: true, fill: GREEN})); y += 5.4;
    for (const point of plan.points) {
      const rest = point.breakMinutes ? `· ${t.break(point.breakMinutes)}` : '', restWidth = rest ? textWidth(rest, 2.9) + 1 : 0, room = M + width - nameX - (elevations ? 17 : 2) - restWidth, name = fitText(point.name, room, 3.2);
      out.push(svgText(M, y, String(point.number), 3.2, {bold: true, fill: '#960a50'}));
      if (point.clock) out.push(svgText(M + 7, y, point.clock, 3.2, {bold: true, fill: TEXT}));
      out.push(svgText(nameX, y, name, 3.2, {fill: TEXT}));
      if (rest) out.push(svgText(nameX + textWidth(name, 3.2) + 1, y, rest, 2.9, {fill: MUTED}));
      if (point.elevation) out.push(svgText(M + width - 2, y, point.elevation, 3.2, {fill: MUTED, anchor: 'end'}));
      y += 5;
    }
  }
  if (showProfile) { const x = sections.timeline ? M + 122 : M; out.push(profileChart(plan.profile!, x, top, PAGE.width - M - x)); y = Math.max(y, top + 34); }
  if (sections.gear) {
    y += 0.5; out.push(rule(y)); y += 5.5;
    out.push(svgText(M, y, t.gear, 3.4, {bold: true, fill: GREEN}));
    if (plan.gearNote) out.push(svgText(PAGE.width - M, y, plan.gearNote, 2.6, {fill: MUTED, anchor: 'end'}));
    y += 5.6;
    plan.gear.forEach((item, i) => { const x = M + (i % 3) * INNER / 3, at = y + Math.floor(i / 3) * 5.6;
      out.push(`<rect x="${round(x)}" y="${round(at - 2.6)}" width="3" height="3" rx="0.5" fill="none" stroke="${MUTED}" stroke-width="0.3"/>`, svgText(x + 4.6, at, fitText(item, INNER / 3 - 6, 3.2), 3.2, {fill: TEXT})); });
    y += gearRows * 5.6;
  }
  // The safety line and credits stand at the bottom and cannot be switched off.
  const credits = wrapText(`${t.exported(plan.exportedOn)} ${creditsOf([maps.overview, ...maps.sheets], plan)}`, INNER, 2.4, 3);
  let foot = PAGE.height - 10 - (credits.length - 1) * 3.1;
  const bottom = Math.max(y, 0);
  credits.forEach((row, i) => out.push(svgText(M, foot + i * 3.1, row, 2.4, {fill: MUTED})));
  foot -= 4.2; out.push(`<g data-part="safety">${svgText(M, foot, t.safety, 3.2, {bold: true, fill: TEXT})}</g>`);
  out.push(rule(foot - 5));
  return {svg: pageSvg(out.join(''), `${t.planPage}: ${plan.name}`), bottom: bottom <= foot - 5 ? PAGE.height - 10 : bottom + 14};
}

function profileChart(profile: NonNullable<ExportPlan['profile']>, x: number, y: number, width: number): string {
  const heights = profile.points.map(point => point[1]), low = Math.min(...heights), high = Math.max(...heights), end = profile.points.at(-1)![0] || 1, height = 19, base = y + 25;
  // At least 100 m of height, so a flat route does not look steep.
  const span = Math.max(100, high - low), at = ([along, meters]: [number, number]) => `${round(x + along / end * width)} ${round(base - 2 - (meters - low) / span * (height - 2))}`;
  return `<g data-part="profile">${svgText(x, y, profile.returns ? t.profileOneWay : t.profile, 3.4, {bold: true, fill: GREEN})}<path d="M${x} ${base}L${profile.points.map(at).join('L')}L${round(x + width)} ${base}z" fill="#3f8f55"/>`
    + `${svgText(x, base + 3.6, t.meters(low, high), 2.7, {fill: MUTED})}${svgText(x + width, base + 3.6, profile.total, 2.7, {fill: MUTED, anchor: 'end'})}</g>`;
}

const LEGEND_ORDER: LegendKey[] = ['route', 'trail', 'path', 'ferrata', 'track', 'marked', 'road', 'major', 'service', 'rail', 'lift', 'stream', 'river', 'cliff', 'forest', 'rock', 'water', 'building', 'signpost', 'hut', 'peak', 'parking', 'drinking'];
function legendSample(key: LegendKey, x: number, y: number): {svg: string; width: number} {
  const line = (stroke: string, width: number, dash?: string) => `<path d="M${round(x)} ${round(y)}h8" stroke="${stroke}" stroke-width="${width}"${dash ? ` stroke-dasharray="${dash}"` : ''}/>`;
  if (key === 'route') return {svg: `<path d="M${round(x + 1)} ${round(y)}h6" stroke="${ROUTE_COLOR}" stroke-opacity="0.5" stroke-width="${ROUTE_WIDTH}" stroke-linecap="round"/>`, width: 8};
  if (key === 'signpost') return {svg: signpostIcon([x + 1.3, y]), width: 2.8};
  if (key === 'hut') return {svg: hutIcon([x + 1.4, y]), width: 2.8};
  if (key === 'peak') return {svg: peakIcon([x + 1.2, y]), width: 2.4};
  if (key === 'parking') return {svg: squareIcon([x + 1.2, y], ...PARKING), width: 2.4};
  if (key === 'drinking') return {svg: squareIcon([x + 1.2, y], ...WATER), width: 2.4};
  if (key === 'forest' || key === 'rock' || key === 'water' || key === 'building') return {svg: `<rect x="${round(x)}" y="${round(y - 1.2)}" width="4" height="2.4" fill="${AREA_FILL[key]}"/>`, width: 4};
  const style = LINE_STYLES[key];
  return {svg: (style.casing ? line(style.casing[0], style.casing[1]) : '') + line(style.stroke, style.width, style.dash), width: 8};
}
/** Only what this page shows is explained. */
function legend(keys: readonly LegendKey[], x: number, y: number, width: number): {svg: string; bottom: number} {
  const out: string[] = [];
  let at = x;
  for (const key of LEGEND_ORDER.filter(value => keys.includes(value))) {
    const text = t.legend[key], sampleWidth = legendSample(key, 0, 0).width, needed = sampleWidth + 1.4 + textWidth(text, 2.7);
    if (at + needed > x + width) { at = x; y += 4.3; }
    out.push(legendSample(key, at, y).svg, svgText(at + sampleWidth + 1.4, y + 0.95, text, 2.7, {fill: TEXT}));
    at += needed + 4;
  }
  return {svg: `<g data-part="legend">${out.join('')}</g>`, bottom: y};
}

export function mapPage(plan: ExportPlan, index: number, maps: ExportMaps): Page {
  const sheet = plan.sheets[index]!, area = maps.sheets[index] ?? null, sideways = sheet.orientation === 'landscape';
  const width = sideways ? PAGE.height : PAGE.width, height = sideways ? PAGE.width : PAGE.height, x = (width - sheet.widthMm) / 2, top = 17, out: string[] = [];
  const next = plan.sheets[index + 1], previous = plan.sheets[index - 1];
  const drawing = drawMap({frame: sheet.frame, width: sheet.widthMm, height: sheet.heightMm, line: plan.line, points: mapPoints(plan), area,
    links: [...(next ? [{at: pointAt(plan.line, sheet.toMeters), label: t.toSheet(index + 2)}] : []), ...(previous ? [{at: pointAt(plan.line, sheet.fromMeters), label: t.fromSheet(index)}] : [])]});
  const facts = [plan.sheets.length > 1 && `${formatHikingDistance(sheet.fromMeters)} – ${formatHikingDistance(sheet.toMeters)}`, t.scale(formatSlovenianNumber(sheet.scale)),
    area?.relief && t.contours(area.relief.contourMeters), t.north].filter(Boolean).join(' · '), heading = t.sheet(index + 1, plan.sheets.length);
  out.push(svgText(x, 9.5, fitText(`${heading}: ${plan.name}`, sheet.widthMm - 32, 4.6, true), 4.6, {bold: true, fill: GREEN}), svgText(x, 14.2, facts, 2.9, {fill: MUTED}), logo(x + sheet.widthMm - 26, 12));
  out.push(`<g transform="translate(${round(x)} ${top})">${drawing.svg}<rect width="${sheet.widthMm}" height="${sheet.heightMm}" fill="none" stroke="${GREEN}" stroke-width="0.3"/></g>`);
  if (!area?.features) {
    // Without roads the page must not be mistaken for a map to walk by.
    const text = `${t.noRoads} ${t.notEnough}`, w = textWidth(text, 3.4, true) + 8;
    out.push(`<g data-part="no-roads"><rect x="${round(width / 2 - w / 2)}" y="${top + 3}" width="${round(w)}" height="8" rx="1.2" fill="#fbeceb" stroke="${RED}" stroke-width="0.4"/>${svgText(width / 2, top + 8.2, text, 3.4, {bold: true, fill: RED, anchor: 'middle'})}</g>`);
  }
  const key = legend(drawing.legend, x, top + sheet.heightMm + 5, sheet.widthMm);
  out.push(key.svg);
  let y = key.bottom + 5.6;
  const notes = [plan.reducedScale && t.reducedScale, !area?.relief && t.noRelief, plan.returns && t.returnNote, area?.features && t.incomplete, t.safety].filter(Boolean).join(' ');
  for (const row of wrapText(notes, sheet.widthMm, 2.7, 2, true)) { out.push(svgText(x, y, row, 2.7, {bold: true, fill: TEXT})); y += 3.5; }
  for (const row of wrapText(creditsOf([area], {...plan, profile: null}), sheet.widthMm, 2.4, 2)) { out.push(svgText(x, y, row, 2.4, {fill: MUTED})); y += 3.1; }
  const body = sideways ? `<g transform="translate(${PAGE.width} 0) rotate(90)">${out.join('')}</g>` : out.join('');
  return {svg: pageSvg(body, `${heading}: ${plan.name}. ${facts}`), bottom: y - 3.1};
}
function pointAt(line: readonly LngLat[], meters: number): LngLat {
  let sum = 0;
  for (let i = 1; i < line.length; i++) {
    const [a, b] = [line[i - 1]!, line[i]!], length = Math.hypot((b[0] - a[0]) * 111320 * Math.cos(a[1] * Math.PI / 180), (b[1] - a[1]) * 110574);
    if (sum + length >= meters) { const f = length ? (meters - sum) / length : 0; return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]; }
    sum += length;
  }
  return line.at(-1)!;
}

// 0.4 mm shorter than A4, so rounding can never push a page onto an extra empty sheet.
const pageSvg = (content: string, title: string) => `<section><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${PAGE.width} ${PAGE.height - 0.4}" font-family="${FONT_FAMILY}" aria-label="${escapeXml(title)}">${content}</svg></section>`;
export const exportPages = (plan: ExportPlan, sections: ExportSections, maps: ExportMaps): Page[] => [planPage(plan, sections, maps), ...plan.sheets.map((_, i) => mapPage(plan, i, maps))];

/** One document for the preview and the PDF. It has no scripts and loads nothing. */
export function exportHtml(plan: ExportPlan, sections: ExportSections, maps: ExportMaps): string {
  return `<!DOCTYPE html><html lang="sl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=8">`
    + `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'"><title>${escapeXml(plan.name)}</title><style>`
    + '@page{size:A4 portrait;margin:0}html,body{margin:0;padding:0;background:#fff;-webkit-print-color-adjust:exact;print-color-adjust:exact}'
    + 'svg{display:block}section>svg{width:100%;height:auto}section{break-inside:avoid;break-after:page}section:last-child{break-after:auto}'
    + '@media screen{body{background:#dfe6dc;padding:12px}section{background:#fff;margin-bottom:14px;box-shadow:0 2px 10px rgba(15,42,27,.18)}}'
    + `</style></head><body>${exportPages(plan, sections, maps).map(page => page.svg).join('')}</body></html>`;
}
