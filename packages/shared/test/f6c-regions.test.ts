import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { HOME_REGIONS } from '../src/hiker-profile';
import { REGION_TABLE_SOURCE } from '../src/route-catalogue/compose';
import { buildLocator, normaliseMunicipality, type MunicipalityTable } from '../src/route-catalogue/regions';

const square = (w: number, s: number, e: number, n: number): [number, number][] => [[w, s], [e, s], [e, n], [w, n], [w, s]];
const table: MunicipalityTable = {municipalities: [
  {lau: '4', name: 'Bohinj', nuts3: 'SI042', region: 'gorenjska'}, {lau: '1', name: 'Tolmin', nuts3: 'SI043', region: 'goriska'},
  {lau: '9', name: 'Hoče-Slivnica', nuts3: 'SI032', region: 'podravska'}]};

describe('F6C municipality -> statistical region', () => {
  it('finds the region from the municipality boundary, not from a guess', () => {
    const locate = buildLocator([
      {id: 1, name: 'Občina Bohinj', ref: null, rings: [[[13.0, 46.0], [13.5, 46.0]], [[13.5, 46.0], [13.5, 46.5], [13.0, 46.5], [13.0, 46.0]]]},
      {id: 2, name: 'Tolmin', ref: null, rings: [square(13.5, 46.0, 14.0, 46.5)]}], table);
    assert.deepEqual(locate([13.2, 46.2]), {municipality: 'Bohinj', homeRegion: 'gorenjska'});
    assert.deepEqual(locate([13.8, 46.2]), {municipality: 'Tolmin', homeRegion: 'goriska'});
    assert.deepEqual(locate([20, 40]), {municipality: null, homeRegion: null});
  });
  it('gives no region to a neighbouring country\'s municipality or one the table does not know', () => {
    const locate = buildLocator([{id: 3, name: 'Villach', ref: null, rings: [square(13.0, 46.5, 14.0, 47.0)]}], table);
    assert.deepEqual(locate([13.5, 46.7]), {municipality: null, homeRegion: null});
  });
  it('lets an enclave win over the municipality around it', () => {
    const locate = buildLocator([
      {id: 1, name: 'Bohinj', ref: null, rings: [square(13.0, 46.0, 14.0, 47.0)]}, {id: 2, name: 'Tolmin', ref: null, rings: [square(13.4, 46.4, 13.5, 46.5)]}], table);
    assert.equal(locate([13.45, 46.45]).homeRegion, 'goriska');
    assert.equal(locate([13.1, 46.1]).homeRegion, 'gorenjska');
  });
  it('matches names regardless of prefix, case, diacritics and dashes', () => {
    assert.equal(normaliseMunicipality('Občina Hoče–Slivnica'), normaliseMunicipality('Hoče-Slivnica'));
    assert.equal(normaliseMunicipality('Šentjur'), 'sentjur');
  });
  it('the committed table covers all 212 municipalities and every app home region, and its source matches the release attribution', () => {
    const file = JSON.parse(readFileSync(join(__dirname, '../../../data/catalogue/municipality-regions.json'), 'utf8')) as MunicipalityTable & {source: {licence: unknown; attribution: string}};
    assert.equal(file.municipalities.length, 212);
    assert.equal(new Set(file.municipalities.map(m => m.lau)).size, 212);
    assert.deepEqual([...new Set(file.municipalities.map(m => m.region))].sort(), [...HOME_REGIONS].sort());
    assert.deepEqual(file.source.licence, REGION_TABLE_SOURCE.licence);
    assert.equal(file.source.attribution, REGION_TABLE_SOURCE.attribution);
    const bohinj = file.municipalities.find(m => m.name === 'Bohinj');
    assert.equal(bohinj?.region, 'gorenjska');
  });
});
