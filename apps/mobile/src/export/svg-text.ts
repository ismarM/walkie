// Text in the exported pages is placed by hand, so its width must be known without a screen. Widths are the public Helvetica/Arial
// metrics (per 1000 of the font size) for the characters from space to "~"; accented letters are as wide as their base letter.
export const FONT_FAMILY = 'Helvetica, Arial, &quot;Liberation Sans&quot;, sans-serif';
const REGULAR = [278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 278, 278, 584, 584, 584, 556, 1015,
  667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 278, 278, 278, 469, 556, 333,
  556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556, 556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584];
const BOLD = [278, 333, 474, 556, 556, 889, 722, 238, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 333, 333, 584, 584, 584, 611, 975,
  722, 722, 722, 722, 667, 611, 778, 722, 278, 556, 722, 611, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 333, 278, 333, 584, 556, 333,
  556, 611, 556, 611, 556, 333, 611, 611, 278, 278, 556, 278, 889, 611, 611, 611, 611, 389, 556, 333, 611, 556, 778, 556, 556, 500, 389, 280, 389, 584];
const OTHER = 600; // anything outside the table counts as a wide letter, so text is never measured too short

export function textWidth(text: string, size: number, bold = false): number {
  const table = bold ? BOLD : REGULAR;
  let sum = 0;
  for (const char of text.normalize('NFD').replace(/[\u0300-\u036f]/g, '')) sum += table[char.codePointAt(0)! - 32] ?? OTHER;
  return sum * size / 1000;
}
/** Text for SVG or HTML. Control characters are not allowed in XML, so they are removed. */
export const escapeXml = (text: string) => text.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

export function fitText(text: string, width: number, size: number, bold = false): string {
  if (textWidth(text, size, bold) <= width) return text;
  const chars = [...text];
  while (chars.length && textWidth(`${chars.join('').trimEnd()}…`, size, bold) > width) chars.pop();
  return `${chars.join('').trimEnd()}…`;
}
/** Breaks at spaces into at most `maxLines` lines; the last one is shortened when the text is longer. */
export function wrapText(text: string, width: number, size: number, maxLines: number, bold = false): string[] {
  const words = text.trim().split(/\s+/), lines: string[] = [];
  while (words.length && lines.length < maxLines) {
    if (lines.length === maxLines - 1) { lines.push(fitText(words.join(' '), width, size, bold)); break; }
    let line = words.shift()!;
    while (words.length && textWidth(`${line} ${words[0]}`, size, bold) <= width) line += ` ${words.shift()}`;
    lines.push(fitText(line, width, size, bold));
  }
  return lines;
}
export const round = (value: number) => Math.round(value * 100) / 100;
export function svgText(x: number, y: number, text: string, size: number, {bold = false, fill = '#24392d', anchor = 'start', halo = 0, rotate = 0}:
  {bold?: boolean; fill?: string; anchor?: 'start' | 'middle' | 'end'; halo?: number; rotate?: number} = {}): string {
  return `<text x="${round(x)}" y="${round(y)}" font-size="${size}"${bold ? ' font-weight="700"' : ''} fill="${fill}"${anchor === 'start' ? '' : ` text-anchor="${anchor}"`}`
    + `${halo ? ` stroke="#fff" stroke-width="${halo}" stroke-linejoin="round" paint-order="stroke"` : ''}${rotate ? ` transform="rotate(${round(rotate)} ${round(x)} ${round(y)})"` : ''}>${escapeXml(text)}</text>`;
}
