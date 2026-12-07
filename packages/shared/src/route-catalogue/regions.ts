// F6C C1 follow-up: which municipality (OSM admin_level=8 boundary) and which statistical region a point lies in.
// The region comes from the Eurostat LAU–NUTS table, not from OSM. A point in a neighbouring country, or in a
// municipality the table does not know, gets no region (null) rather than a guess.
import type { HomeRegion } from '../hiker-profile';
import { assembleRings, inRings } from './spatial';
import type { ExtractFile, LonLat } from './types';

export type MunicipalityTable = {municipalities: {lau: string; name: string; nuts3: string; region: HomeRegion}[]};
export type Locality = {municipality: string | null; homeRegion: HomeRegion | null};

export const normaliseMunicipality = (name: string) => name.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
  .replace(/^obcina\s+/, '').replace(/[-–/]/g, ' ').replace(/\s+/g, ' ').trim();

export function buildLocator(municipalities: NonNullable<ExtractFile['municipalities']>, table: MunicipalityTable): (point: LonLat) => Locality {
  const regionOf = new Map(table.municipalities.map(m => [normaliseMunicipality(m.name), {name: m.name, region: m.region}]));
  const box = (rings: LonLat[][]) => {
    const xs = rings.flat().map(p => p[0]), ys = rings.flat().map(p => p[1]);
    return (Math.max(...xs) - Math.min(...xs)) * (Math.max(...ys) - Math.min(...ys));
  };
  const shapes = municipalities.map(m => { const rings = assembleRings(m.rings); return {name: m.name, rings, known: regionOf.get(normaliseMunicipality(m.name)) ?? null, size: rings.length ? box(rings) : 0}; })
    .filter(shape => shape.rings.length).sort((a, b) => a.size - b.size);  // smallest first: an enclave wins over the municipality around it
  return point => {
    // A point may lie in a neighbouring country's municipality that shares a name with a Slovenian one: only table names count.
    const hit = shapes.find(shape => shape.known && inRings(point, shape.rings));
    return hit ? {municipality: hit.known!.name, homeRegion: hit.known!.region} : {municipality: null, homeRegion: null};
  };
}
