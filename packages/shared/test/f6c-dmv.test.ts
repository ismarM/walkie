import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it, after } from 'node:test';
import { Dmv, listZip, readEntry, toD96 } from '../../../scripts/catalogue/dmv';

// Minimal stored (uncompressed) ZIP writer so the reader is tested without any ZIP tool.
function zip(entries: {name: string; data: string}[]): Buffer {
  const locals: Buffer[] = [], centrals: Buffer[] = [];
  let offset = 0;
  for (const {name, data} of entries) {
    const n = Buffer.from(name, 'latin1'), d = Buffer.from(data, 'latin1');
    const local = Buffer.alloc(30); local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(20, 4); local.writeUInt32LE(d.length, 18); local.writeUInt32LE(d.length, 22); local.writeUInt16LE(n.length, 26);
    const central = Buffer.alloc(46); central.writeUInt32LE(0x02014b50, 0); central.writeUInt16LE(20, 4); central.writeUInt16LE(20, 6);
    central.writeUInt32LE(d.length, 20); central.writeUInt32LE(d.length, 24); central.writeUInt16LE(n.length, 28); central.writeUInt32LE(offset, 42);
    locals.push(local, n, d); centrals.push(central, n); offset += 30 + n.length + d.length;
  }
  const cd = Buffer.concat(centrals);
  const end = Buffer.alloc(22); end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(entries.length, 8); end.writeUInt16LE(entries.length, 10); end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, cd, end]);
}

const dir = mkdtempSync(join(tmpdir(), 'walkie-dmv-'));
after(() => rmSync(dir, {recursive: true, force: true}));
// Sheet origin (409000, 137000); a plane z = 1000 + 0.1 (E-410500) + 0.2 (N-138275) on a 5 m patch around the Triglav test point.
const plane = (e: number, n: number) => 1000 + 0.1 * (e - 410500) + 0.2 * (n - 138275);
const rows = ['409000 137000 50.0'];
for (let e = 410500; e <= 410520; e += 5) for (let n = 138275; n <= 138295; n += 5) rows.push(`${e} ${n} ${plane(e, n).toFixed(2)}`);
const file = join(dir, 'DMV_TEST.ZIP');
writeFileSync(file, zip([{name: 'readme.txt', data: 'not a sheet'}, {name: 'B01_TEST.xyz', data: rows.join('\n') + '\n'}]));

describe('F6C GURS DMV reader', () => {
  it('projects WGS84 to D96/TM like PROJ (EPSG:3794) to a centimetre', () => {
    const cases: [number, number, number, number][] = [[13.83667, 46.37833, 410510.0169, 138283.1059], [15.34, 46.45, 526120.5762, 145647.5580], [14.0, 46.2, 422824.1498, 118290.8690]];
    for (const [lon, lat, e, n] of cases) { const [x, y] = toD96(lon, lat); assert.ok(Math.abs(x - e) < 0.01 && Math.abs(y - n) < 0.01, `${lon},${lat} -> ${x},${y}`); }
  });
  it('lists and reads ZIP entries', () => {
    const entries = listZip(file);
    assert.deepEqual(entries.map(entry => entry.name), ['readme.txt', 'B01_TEST.xyz']);
    assert.equal(readEntry(file, entries[0]!).toString(), 'not a sheet');
  });
  it('indexes only .xyz sheets and samples bilinearly', () => {
    const dmv = new Dmv([file], join(dir, 'sheets.json'));
    assert.equal(dmv.sheetCount(), 1);
    assert.equal(dmv.gridValue(410510, 138285), plane(410510, 138285));
    const [e, n] = toD96(13.83667, 46.37833);
    assert.ok(Math.abs(dmv.elevationAt(13.83667, 46.37833)! - plane(e, n)) < 0.02);
    assert.equal(dmv.elevationAt(15, 46.0), null, 'no sheet, no value');
    assert.equal(new Dmv([file], join(dir, 'sheets.json')).sheetCount(), 1, 'the index file is reused');
  });
  it('finds the highest value within a radius', () => {
    const dmv = new Dmv([file], join(dir, 'sheets.json'));
    assert.ok(Math.abs(dmv.maxWithin(13.83667, 46.37833, 12)! - plane(410515, 138290)) < 3);
    assert.equal(dmv.maxWithin(15, 46.0, 30), null);
  });
});
