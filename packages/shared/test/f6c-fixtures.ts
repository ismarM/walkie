import { densify } from '../src/trail/pipeline';
import type { BatchesConfig } from '../src/route-catalogue/compose';
import type { LonLat, RouteSource, SourceFile } from '../src/route-catalogue/types';

export const CONFIG: BatchesConfig = {
  version: 1,
  areas: [{id: 'julijske-alpe', name: 'Julijske Alpe', polygon: [[13.9, 46.2], [14.2, 46.2], [14.2, 46.5], [13.9, 46.5], [13.9, 46.2]]}],
  batches: [{id: 'julijske-alpe', area: 'julijske-alpe', bbox: [13.9, 46.2, 14.2, 46.5]}],
  editorialRelations: {}, review: {sampleFraction: 0.1, minSample: 5, seed: 'test'}, release: {revision: 1},
  thresholds: {spotHeightMeters: 15, maxStepMeters: 60, maxRelationAgeYears: 15},
};
export const FILE_META: Pick<SourceFile, 'batch' | 'osmBase' | 'elevation'> = {
  batch: 'julijske-alpe', osmBase: '2026-12-06T21:21:20Z',
  elevation: {dataset: 'GURS DMV 5 m', provider: 'GURS', resolutionMeters: 5, samplingStepMeters: 25,
    licence: {name: 'CC BY 4.0', url: 'https://creativecommons.org/licenses/by/4.0/'}, attribution: 'Geodetska uprava RS, DMV 5 m, CC BY 4.0'},
};
export const PATH: LonLat[] = Array.from({length: 7}, (_, i) => [14.0, 46.3 + 0.0045 * i]);

/** A rebuildable synthetic route: 3 km north, climbing 700 m -> 1500 m evenly. */
export function source(id = 100, over: Partial<RouteSource> = {}): RouteSource {
  const dense = densify(PATH);
  return {
    reversed: false,
    relation: {id, version: 4, timestamp: '2025-06-01T00:00:00Z', tags: {name: 'Start – Testna gora', from: 'Start', to: 'Testna gora', operator: 'PD Test', network: 'lwn'}},
    ways: [{id: 1, tags: {highway: 'path', sac_scale: 'mountain_hiking'}, coords: PATH}],
    evidence: {start: {kind: 'parking', name: null, osmId: 'node/2', distanceMeters: 3}, end: {loop: false, kind: 'peak', name: 'Testna gora', osmId: 'node/1', distanceMeters: 5},
      startName: 'Start', endName: 'Testna gora', insideSloveniaShare: 1, selfOverlapShare: 0, majorRoadShare: 0},
    features: [['node/1', 'peak', 'Testna gora', PATH.at(-1)![1], 14.0], ['node/9', 'hut', 'Testna koča', PATH[3]![1], 14.0003]],
    elevation: {status: 'verified', interpolated: 0, samples: dense.map((_, i) => Math.round((700 + 800 * i / (dense.length - 1)) * 10) / 10),
      spotHeights: [{osmId: 'node/1', name: 'Testna gora', osmEle: 1500, dmvMax: 1498.4, distanceMeters: 3}]},
    ...over,
  };
}
export const sourceFile = (routes: RouteSource[], batch = 'julijske-alpe'): SourceFile => ({format: 1, batch, osmBase: FILE_META.osmBase, elevation: FILE_META.elevation, routes});
