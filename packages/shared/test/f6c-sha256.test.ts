import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { sha256Hex } from '../src/route-catalogue/sha256';

const reference = (text: string) => createHash('sha256').update(text, 'utf8').digest('hex');
describe('F6C pure TypeScript SHA-256 (device has no node:crypto)', () => {
  it('matches the standard test vectors', () => {
    assert.equal(sha256Hex(''), 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
    assert.equal(sha256Hex('abc'), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
    assert.equal(sha256Hex('abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq'), '248d6a61d20638b8e5c026930c3e6039a33ce45964ff2167f6ecedd419db06c1');
  });
  it('matches node:crypto at every padding boundary and for non-ASCII, astral and surrogate text', () => {
    for (let length = 0; length < 200; length++) assert.equal(sha256Hex('x'.repeat(length)), reference('x'.repeat(length)), `length ${length}`);
    for (const text of ['Šteharski vrh – žig', 'Črnivec č š ž', '🏔️ hike', '\ud800 lone surrogate', 'a€b']) assert.equal(sha256Hex(text), reference(text), text);
  });
  it('matches node:crypto on the committed catalogue index, as the device will compute it', () => {
    const root = join(__dirname, '../../../catalogue/v1');
    const manifest = JSON.parse(readFileSync(join(root, 'manifest.json'), 'utf8'));
    const text = readFileSync(join(root, manifest.files.index.path), 'utf8');
    assert.equal(sha256Hex(text), manifest.files.index.sha256);
  });
});
