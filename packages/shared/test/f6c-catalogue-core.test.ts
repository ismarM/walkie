import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { assembleLine, decodePolyline, encodePolyline, overviewPoints, simplify3d, simplifyWithinLimit } from '../src/route-catalogue/geometry';
import { classifyDifficulty, describeRoute, displayName, provisionalDurationSeconds } from '../src/route-catalogue/classify';
import { assembleRings, inRings, PointGrid, samplePolyline, approxMeters } from '../src/route-catalogue/spatial';
import { fillShortGaps } from '../src/route-catalogue/elevation';
import { lineLengthMeters, type LngLat } from '../src/geo';
import { evaluateDurationModel } from '../src/route-catalogue/duration-validation';

const way = (id: number, coordinates: LngLat[]) => ({id, coordinates});
// ~110 m per 0.001° latitude
const north = (lon: number, from: number, to: number, n = 4): LngLat[] => Array.from({length: n}, (_, i) => [lon, from + (to - from) * i / (n - 1)] as LngLat);

describe('F6C line assembly (spec §4.2, F6 V2)', () => {
  it('joins ways in member order and reverses a way when needed', () => {
    const result = assembleLine([way(1, north(14, 46.3, 46.31)), way(2, north(14, 46.32, 46.31))]);
    assert.equal(result.status, 'ok');
    if (result.status === 'ok') { assert.equal(result.method, 'member-order'); assert.deepEqual(result.line.at(-1), [14, 46.32]); }
  });
  it('re-orders shuffled member order by geometry when the ways form one simple path', () => {
    const a = north(14, 46.30, 46.31), b = north(14, 46.31, 46.32), c = north(14, 46.32, 46.33);
    const result = assembleLine([way(3, c), way(1, a), way(2, b)]);
    assert.equal(result.status, 'ok');
    if (result.status === 'ok') {
      assert.equal(result.method, 'geometry-order');
      assert.ok(Math.abs(lineLengthMeters(result.line) - lineLengthMeters([...a, ...b.slice(1), ...c.slice(1)])) < 1);
    }
  });
  it('never bridges a gap', () => {
    const result = assembleLine([way(1, north(14, 46.30, 46.31)), way(2, north(14, 46.32, 46.33))]);
    assert.equal(result.status, 'gap');
  });
  it('rejects a branching relation instead of picking a branch', () => {
    const trunk = north(14, 46.30, 46.31);
    const left = [[14, 46.31], [13.999, 46.32]] as LngLat[], right = [[14, 46.31], [14.001, 46.32]] as LngLat[];
    assert.equal(assembleLine([way(1, trunk), way(2, left), way(3, right)]).status, 'branching');
  });
  it('closes a loop and reports an empty relation', () => {
    const loop = assembleLine([way(1, [[14, 46.3], [14.01, 46.3], [14.01, 46.31]]), way(2, [[14.01, 46.31], [14, 46.31], [14, 46.3]])]);
    assert.equal(loop.status, 'ok');
    assert.equal(assembleLine([]).status, 'empty');
  });
});

describe('F6C simplification and overview', () => {
  const profile = Array.from({length: 200}, (_, i) => [14 + i * 0.0001, 46.3, i < 100 ? i * 2 : 200 - (i - 100) * 2] as [number, number, number]);
  it('keeps elevation turning points and drops collinear flat vertices', () => {
    const out = simplify3d(profile, 2.5, 3);
    assert.ok(out.length < profile.length / 5);
    assert.ok(out.some(p => p[2] === 200), 'the peak vertex survives');
    assert.deepEqual(out[0], profile[0]); assert.deepEqual(out.at(-1), profile.at(-1));
  });
  it('never exceeds the vertex limit and keeps both ends', () => {
    const zig = Array.from({length: 600}, (_, i) => [14 + i * 0.00005, 46.3 + (i % 2) * 0.0002, null] as [number, number, null]);
    const result = simplifyWithinLimit(zig, 100);
    assert.ok(result.points.length <= 100);
    assert.deepEqual(result.points[0], zig[0]);
  });
  it('round-trips the encoded overview polyline to 1e-5° and keeps first and last points', () => {
    const line = north(14.1, 46.2, 46.4, 200);
    const overview = overviewPoints(line, 48);
    assert.equal(overview.length, 48);
    const decoded = decodePolyline(encodePolyline(overview));
    assert.equal(decoded.length, 48);
    decoded.forEach((p, i) => { assert.ok(Math.abs(p[0] - overview[i]![0]) < 1e-5 && Math.abs(p[1] - overview[i]![1]) < 1e-5); });
  });
});

describe('F6C difficulty from sac_scale (DC8, DC8a)', () => {
  const sections = (...items: [string | undefined, number][]) => items.map(([sacScale, meters]) => ({sacScale, meters}));
  it('maps the highest grade covering ≥ 100 m when ≥ 60 % of the length is tagged', () => {
    assert.deepEqual(classifyDifficulty(sections(['hiking', 900], [undefined, 100])), {level: 'easy', basis: 'sac-scale', sacScale: 'T1'});
    assert.equal(classifyDifficulty(sections(['mountain_hiking', 500], ['hiking', 500])).level, 'demanding');
    assert.equal(classifyDifficulty(sections(['demanding_mountain_hiking', 300], ['hiking', 700])).sacScale, 'T3');
    assert.equal(classifyDifficulty(sections(['alpine_hiking', 200], ['hiking', 800])).level, 'very-demanding');
  });
  it('ignores a hard grade that covers less than 100 m', () => {
    assert.equal(classifyDifficulty(sections(['alpine_hiking', 60], ['hiking', 940])).sacScale, 'T1');
  });
  it('is unknown, never guessed, when too little is tagged', () => {
    assert.deepEqual(classifyDifficulty(sections(['hiking', 200], [undefined, 800])), {level: 'unknown', basis: null, sacScale: null});
    assert.deepEqual(classifyDifficulty(sections([undefined, 1000])), {level: 'unknown', basis: null, sacScale: null});
  });
  it('does not hide a known demanding section behind "unknown"', () => {
    assert.deepEqual(classifyDifficulty(sections(['mountain_hiking', 300], [undefined, 1700])), {level: 'demanding', basis: 'sac-scale-partial', sacScale: 'T2'});
  });
});

describe('F6C provisional duration (DC7)', () => {
  it('is DIN 33466 × 0.75, rounded to 5 minutes', () => {
    // 10.42 km, 1050 m up, 23 m down: h = 2.605, v = 3.5 + 0.046 = 3.546 -> 3.546 + 1.3025 = 4.8485 h × 0.75 = 3.636 h
    assert.equal(provisionalDurationSeconds(10420, 1050, 23), Math.round(3.6364 * 3600 / 300) * 300);
    assert.equal(provisionalDurationSeconds(500, 0, 0), 300, 'never below 5 minutes');
  });
  it('rises with distance and climb', () => {
    assert.ok(provisionalDurationSeconds(5000, 500, 0) > provisionalDurationSeconds(5000, 100, 0));
    assert.ok(provisionalDurationSeconds(8000, 300, 0) > provisionalDurationSeconds(4000, 300, 0));
  });
});

describe('F6C names and descriptions (C11, DC11)', () => {
  it('uses from/to when the name is only a code and keeps the code as the reference', () => {
    assert.deepEqual(displayName({name: 'JK12b', from: 'Bohinj', to: 'Kobla'}), {name: 'Bohinj – Kobla', ref: 'JK12b'});
    assert.deepEqual(displayName({name: '019 ~ Pot kurirjev in vezistov NOV Slovenije'}), {name: 'Pot kurirjev in vezistov NOV Slovenije', ref: '019'});
    assert.equal(displayName({name: 'Mislinja - Rogla'}).name, 'Mislinja – Rogla');
    assert.equal(displayName({name: 'E7'}).name, null);
    assert.equal(displayName({}).name, null);
  });
  it('writes a fixed Slovenian template from facts only', () => {
    const text = describeRoute({from: 'Mojstrana', to: 'Triglav', operator: 'PD Dovje-Mojstrana', loop: false, distanceMeters: 6100, keyPointNames: ['Vrtaško Sleme'], osmDescription: null});
    assert.equal(text.basis, 'template');
    assert.match(text.text, /^Pot od Mojstrana do Triglav, 6,1 km\./);
    assert.match(text.text, /PD Dovje-Mojstrana/);
    assert.match(text.text, /Na poti: Vrtaško Sleme\./);
    assert.equal(describeRoute({from: null, to: null, operator: null, loop: false, distanceMeters: 2000, keyPointNames: [], osmDescription: 'Lepa pot.'}).basis, 'osm-tag');
  });
});

describe('F6C spatial helpers', () => {
  it('finds points within a radius, nearest first', () => {
    const grid = new PointGrid<string>();
    grid.add([14, 46.3], 'a'); grid.add([14.0005, 46.3], 'b'); grid.add([14.01, 46.3], 'far');
    assert.deepEqual(grid.near([14, 46.3], 60).map(hit => hit.item), ['a', 'b']);
  });
  it('assembles boundary rings from ways and tests containment', () => {
    const rings = assembleRings([[[0, 0], [1, 0], [1, 1]], [[1, 1], [0, 1], [0, 0]]]);
    assert.equal(rings.length, 1);
    assert.equal(inRings([0.5, 0.5], rings), true);
    assert.equal(inRings([1.5, 0.5], rings), false);
    assert.equal(assembleRings([[[0, 0], [1, 0]]]).length, 0, 'an open way is not a ring');
  });
  it('samples a polyline at most `step` metres apart', () => {
    const samples = samplePolyline([[14, 46.3], [14, 46.31]], 25);
    for (let i = 1; i < samples.length; i++) assert.ok(approxMeters(samples[i - 1]!, samples[i]!) <= 26);
  });
});

describe('F6C elevation gap filling (F6 §5.3)', () => {
  it('interpolates short gaps and leaves long ones empty', () => {
    const short = fillShortGaps([...Array(50).fill(100), null, null, ...Array(50).fill(110)]);
    assert.equal(short.interpolated, 2); assert.equal(short.remaining, 0);
    assert.ok(short.values[50]! > 100 && short.values[51]! < 110);
    const long = fillShortGaps([...Array(100).fill(100), ...Array(5).fill(null), ...Array(100).fill(120)]);
    assert.equal(long.remaining, 5); assert.equal(long.interpolated, 0);
  });
  it('refuses to interpolate when more than 5 % is missing', () => {
    assert.equal(fillShortGaps([100, null, null, 100]).remaining, 2);
  });
  it('does not invent values at the ends', () => {
    assert.equal(fillShortGaps([null, ...Array(50).fill(100)]).remaining, 1);
  });
});

describe('F6C duration model validation gate (DC7)', () => {
  const exact = (id: string, terrain: 'gentle' | 'alpine', source: string, factor = 1, independentOfFit = true) => {
    const distanceMeters = 6000 + id.length * 100, ascentMeters = terrain === 'alpine' ? 900 : 120, descentMeters = terrain === 'alpine' ? 100 : 100;
    return {id, terrain, distanceMeters, ascentMeters, descentMeters, referenceSeconds: Math.round(provisionalDurationSeconds(distanceMeters, ascentMeters, descentMeters) * factor),
      source: {name: source, url: 'https://example.test', licence: 'test'}, independentOfFit};
  };
  const set = (n: number, factor = 1) => Array.from({length: n}, (_, i) => exact(`r${i}${'x'.repeat(i % 7)}`, i % 2 ? 'alpine' : 'gentle', i % 3 ? 'A' : 'B', factor));
  it('has no verdict without independent data: the model stays provisional', () => {
    assert.equal(evaluateDurationModel([]).verdict, 'insufficient-data');
    assert.equal(evaluateDurationModel(set(10)).verdict, 'insufficient-data');
  });
  it('validates a model that matches independent references and fails one that is biased', () => {
    assert.equal(evaluateDurationModel(set(40)).verdict, 'validated');
    const slow = evaluateDurationModel(set(40, 1.4));
    assert.equal(slow.verdict, 'failed');
    assert.ok(slow.reasons.some(reason => reason.includes('Median error')));
  });
  it('ignores references that were used to fit the factor', () => {
    const mixed = [...set(36), ...Array.from({length: 10}, (_, i) => exact(`fit${i}`, 'alpine', 'A', 2, false))];
    const result = evaluateDurationModel(mixed);
    assert.equal(result.routes, 36);
    assert.equal(result.verdict, 'validated');
    assert.ok(result.notes[0]!.includes('ignored'));
  });
  it('requires two sources', () => {
    assert.equal(evaluateDurationModel(set(40).map(r => ({...r, source: {...r.source, name: 'A'}}))).verdict, 'insufficient-data');
  });
});
