import { offline } from '@walkie/shared';
import type { OfflineFiles } from '../offline/files';
import { tilePath } from '../offline/layout';

// F8 integration probe (NOT a decision): lets the F8-0 viewer read DEM tiles from an F8-1/F8-2/PMTiles pack instead of its own spike store.
// It only needs two things from the pack: the manifest (which tiles exist, per layer) and the F8 file store. Nothing here knows about MapLibre.
export type DemSource = {tileSize: number; zooms: number[]; attribution: string; read(z: number, x: number, y: number): Promise<{bytes: Uint8Array; format: offline.TileFormat} | null>};

/** Merges every `terrain-dem` layer of a pack (e.g. Mapterhorn z0-12 + z13-17) into one DEM source for the viewer. */
export function demSourceFromPack(manifest: offline.PackManifest, files: Pick<OfflineFiles, 'read'>): DemSource {
  const layers = manifest.layers.filter(l => l.source.kind === 'terrain-dem');
  if (!layers.length) throw new Error('This pack has no terrain layer.');
  const sizes = new Set(layers.map(l => l.source.tileSize)), encodings = new Set(layers.map(l => l.source.encoding));
  if (sizes.size !== 1 || encodings.size !== 1 || ![...encodings][0] || [...encodings][0] !== 'terrarium') throw new Error('Terrain layers must share one tile size and the terrarium encoding (the viewer cannot mix them).');
  const have = layers.map(l => ({layer: l, key: offline.layerKey(l.source), set: new Set(offline.manifestTiles({...manifest, layers: [l]}).map(t => t.ref.slice(t.ref.indexOf('/') + 1)))}));
  return {
    tileSize: [...sizes][0]!, zooms: [...new Set(layers.flatMap(l => l.zooms))].sort((a, b) => a - b), attribution: [...new Set(layers.map(l => l.source.attribution))].join(' · '),
    async read(z, x, y) {
      const hit = have.find(h => h.set.has(offline.tileKey({z, x, y})));
      if (!hit) return null;
      const bytes = await files.read(tilePath(hit.key, {z, x, y}, hit.layer.source.format));
      return bytes ? {bytes, format: hit.layer.source.format} : null;
    },
  };
}
/** What the viewer page reads from a pack. */
export const viewerManifestFor = (dem: DemSource) => ({zooms: dem.zooms, source: {attribution: dem.attribution}});
