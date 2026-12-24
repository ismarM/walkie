import { crc32, deflateSync, inflateSync } from 'node:zlib';

// The two PNG shapes the printed map needs: reading 8-bit RGB height tiles and writing 8-bit palette pictures.
const SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

export function decodeRgbPng(file: Buffer): {width: number; height: number; rgb: Buffer} {
  if (!file.subarray(0, 8).equals(SIGNATURE)) throw new Error('png_signature');
  let width = 0, height = 0;
  const data: Buffer[] = [];
  for (let at = 8; at + 12 <= file.length;) {
    const length = file.readUInt32BE(at), type = file.toString('latin1', at + 4, at + 8), body = file.subarray(at + 8, at + 8 + length);
    if (body.length !== length) throw new Error('png_truncated');
    if (type === 'IHDR') {
      width = body.readUInt32BE(0); height = body.readUInt32BE(4);
      if (body[8] !== 8 || body[9] !== 2 || body[12] !== 0 || !width || !height || width > 1024 || height > 1024) throw new Error('png_format');
    } else if (type === 'IDAT') data.push(body);
    else if (type === 'IEND') break;
    at += 12 + length;
  }
  const stride = width * 3;
  if (!stride) throw new Error('png_format');
  const raw = inflateSync(Buffer.concat(data), {maxOutputLength: (stride + 1) * height});
  if (raw.length !== (stride + 1) * height) throw new Error('png_truncated');
  const rgb = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)]!, from = y * (stride + 1) + 1, to = y * stride;
    for (let i = 0; i < stride; i++) {
      const left = i >= 3 ? rgb[to + i - 3]! : 0, up = y ? rgb[to + i - stride]! : 0, corner = y && i >= 3 ? rgb[to + i - stride - 3]! : 0;
      let predicted = 0;
      if (filter === 1) predicted = left;
      else if (filter === 2) predicted = up;
      else if (filter === 3) predicted = (left + up) >> 1;
      else if (filter === 4) {
        const p = left + up - corner, a = Math.abs(p - left), b = Math.abs(p - up), c = Math.abs(p - corner);
        predicted = a <= b && a <= c ? left : b <= c ? up : corner;
      } else if (filter !== 0) throw new Error('png_filter');
      rgb[to + i] = raw[from + i]! + predicted;
    }
  }
  return {width, height, rgb};
}

function chunk(type: string, body: Buffer): Buffer {
  const out = Buffer.alloc(body.length + 12);
  out.writeUInt32BE(body.length, 0); out.write(type, 4, 'latin1'); body.copy(out, 8);
  out.writeUInt32BE(crc32(out.subarray(4, 8 + body.length)), 8 + body.length);
  return out;
}
/** One byte per pixel; the palette holds red, green, blue and opacity. */
export function encodePalettePng(pixels: Uint8Array, width: number, height: number, palette: readonly (readonly [number, number, number, number])[]): Buffer {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0); header.writeUInt32BE(height, 4); header[8] = 8; header[9] = 3;
  const raw = Buffer.alloc((width + 1) * height);
  for (let y = 0; y < height; y++) raw.set(pixels.subarray(y * width, (y + 1) * width), y * (width + 1) + 1);
  return Buffer.concat([SIGNATURE, chunk('IHDR', header), chunk('PLTE', Buffer.from(palette.flatMap(([r, g, b]) => [r, g, b]))),
    chunk('tRNS', Buffer.from(palette.map(color => color[3]))), chunk('IDAT', deflateSync(raw, {level: 6})), chunk('IEND', Buffer.alloc(0))]);
}
