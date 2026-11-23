// Helpers for `npm run device` (one-command iPhone development-build session).
import { execFileSync } from 'node:child_process';
import { constants, copyFileSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname } from 'node:path';
import { crc32, deflateSync } from 'node:zlib';

export const envFiles = ['apps/api/.env', 'apps/mobile/.env'];

/** Root of the main checkout that owns this worktree, or undefined. */
export function mainCheckout(root, run = args => execFileSync('git', args, {cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore']})) {
  try {
    const common = run(['rev-parse', '--path-format=absolute', '--git-common-dir']).trim();
    const main = dirname(common);
    return main.replace(/\/$/, '') === root.replace(/\/$/, '') ? undefined : main;
  } catch { return undefined; }
}

/**
 * Copies missing private .env files from the main checkout into this worktree.
 * Never overwrites, never reads or prints values; copies are owner-only (0600).
 */
export function copyMissingEnvFiles(root, source, fs = {existsSync, copyFileSync}) {
  const report = [];
  for (const file of envFiles) {
    const target = `${root}/${file}`;
    if (fs.existsSync(target)) { report.push({file, status: 'present'}); continue; }
    if (!source || !fs.existsSync(`${source}/${file}`)) { report.push({file, status: 'missing'}); continue; }
    fs.copyFileSync(`${source}/${file}`, target, constants.COPYFILE_EXCL);
    report.push({file, status: 'copied'});
  }
  return report;
}

/** Minimal grayscale PNG of a QR matrix (no extra dependency). */
export function qrPng(matrix, size, scale = 10, border = 4) {
  const width = (size + border * 2) * scale;
  const raw = Buffer.alloc((width + 1) * width, 255);
  for (let y = 0; y < width; y++) {
    raw[y * (width + 1)] = 0;
    const my = Math.floor(y / scale) - border;
    for (let x = 0; x < width; x++) {
      const mx = Math.floor(x / scale) - border;
      if (mx >= 0 && my >= 0 && mx < size && my < size && matrix[my * size + mx]) raw[y * (width + 1) + 1 + x] = 0;
    }
  }
  const chunk = (type, data) => {
    const length = Buffer.alloc(4); length.writeUInt32BE(data.length);
    const body = Buffer.concat([Buffer.from(type), data]);
    const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(body));
    return Buffer.concat([length, body, crc]);
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0); header.writeUInt32BE(width, 4);
  header[8] = 8; header[9] = 0; header[10] = 0; header[11] = 0; header[12] = 0;
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

/** Writes the development-client deep link as a scannable PNG; reuses Expo's QR encoder. */
export function writeQrImage(link, file) {
  const require = createRequire(import.meta.url);
  const {toQR} = require(require.resolve('toqr', {paths: [require.resolve('@expo/cli/package.json')]}));
  const matrix = toQR(link);
  mkdirSync(dirname(file), {recursive: true});
  writeFileSync(file, qrPng(matrix, Math.sqrt(matrix.length)));
  return file;
}
