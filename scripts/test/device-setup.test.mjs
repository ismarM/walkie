import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, statSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { inflateSync } from 'node:zlib';
import { copyMissingEnvFiles, mainCheckout, qrPng } from '../device-setup.mjs';

test('missing .env files are copied from the main checkout; existing files are never overwritten', () => {
  const base = mkdtempSync(`${tmpdir()}/walkie-device-`);
  try {
    const main = `${base}/main`, worktree = `${base}/worktree`;
    for (const dir of [`${main}/apps/api`, `${main}/apps/mobile`, `${worktree}/apps/api`, `${worktree}/apps/mobile`]) mkdirSync(dir, {recursive: true});
    writeFileSync(`${main}/apps/api/.env`, 'ORS_API_KEY=synthetic-main');
    writeFileSync(`${main}/apps/mobile/.env`, 'EXPO_PUBLIC_X=synthetic-main');
    writeFileSync(`${worktree}/apps/mobile/.env`, 'EXPO_PUBLIC_X=local');
    assert.deepEqual(copyMissingEnvFiles(worktree, main), [{file: 'apps/api/.env', status: 'copied'}, {file: 'apps/mobile/.env', status: 'present'}]);
    assert.equal(readFileSync(`${worktree}/apps/api/.env`, 'utf8'), 'ORS_API_KEY=synthetic-main');
    assert.equal(readFileSync(`${worktree}/apps/mobile/.env`, 'utf8'), 'EXPO_PUBLIC_X=local');
    assert.ok(statSync(`${worktree}/apps/api/.env`).isFile());
    rmSync(`${worktree}/apps/api/.env`);
    assert.deepEqual(copyMissingEnvFiles(worktree, undefined)[0], {file: 'apps/api/.env', status: 'missing'});
  } finally { rmSync(base, {recursive: true, force: true}); }
});

test('main checkout is the parent of the git common dir, and undefined inside the main checkout', () => {
  assert.equal(mainCheckout('/w/tree', () => '/home/u/walkie/.git\n'), '/home/u/walkie');
  assert.equal(mainCheckout('/home/u/walkie', () => '/home/u/walkie/.git\n'), undefined);
  assert.equal(mainCheckout('/w/tree', () => { throw Error('no git'); }), undefined);
});

test('QR PNG has a valid signature, size and the matrix modules as black pixels', () => {
  const matrix = Uint8Array.from([1, 0, 0, 1]);
  const png = qrPng(matrix, 2, 1, 1);
  assert.deepEqual([...png.subarray(0, 8)], [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  assert.equal(png.readUInt32BE(16), 4); assert.equal(png.readUInt32BE(20), 4);
  const idat = png.indexOf('IDAT');
  const raw = inflateSync(png.subarray(idat + 4, idat + 4 + png.readUInt32BE(idat - 4)));
  const pixel = (x, y) => raw[y * 5 + 1 + x];
  assert.equal(pixel(0, 0), 255); assert.equal(pixel(1, 1), 0); assert.equal(pixel(2, 1), 255);
  assert.equal(pixel(1, 2), 255); assert.equal(pixel(2, 2), 0);
});
