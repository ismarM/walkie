// F6C C1: shapes of the raw OSM extract (scripts/catalogue/osm_extract.py) and of the committed per-route
// source records. Pure types; no I/O.
import type { HomeRegion } from '../hiker-profile';

export type LonLat = [number, number];

export type ExtractRelation = {id: number; version: number; timestamp: string; tags: Record<string, string>; members: [string, number, string][]};
export type ExtractWay = {tags: Record<string, string>; coords: LonLat[]};
/** [osmId, kind, name, latitude, longitude, ele-tag] */
export type ExtractFeature = [string, string, string | null, number, number, string | null];
export type ExtractArea = {id: string; kind: string; name: string; p: LonLat[]};
export type ExtractFile = {
  format: 1;
  source: {file: string; sha256: string; osmBase: string; licence: string; attribution: string};
  bboxes: number[][];
  relations: ExtractRelation[];
  ways: Record<string, ExtractWay>;
  features: ExtractFeature[];
  areas: ExtractArea[];
  roads: {c: string; p: LonLat[]}[];
  boundary: LonLat[][];
  /** admin_level=8 boundaries near the requested boxes (OSM names; neighbouring countries included). */
  municipalities?: {id: number; name: string; ref: string | null; rings: LonLat[][]}[];
};

export type FeatureKind = 'peak' | 'saddle' | 'pass' | 'hut' | 'shelter' | 'trailhead' | 'parking' | 'bus-stop' | 'viewpoint'
  | 'waterfall' | 'cave' | 'castle' | 'church' | 'place' | 'lake';

/** Why an OSM relation did not become a catalogue route. `check` is the F6C spec §5.3 check id. */
export type RejectionCode = 'not-hiking-network' | 'no-name' | 'incomplete-geometry' | 'assembly-gap' | 'assembly-branching' | 'no-geometry'
  | 'length-out-of-range' | 'via-ferrata' | 'restricted-access' | 'road-walk' | 'outside-slovenia' | 'self-overlap'
  | 'start-not-reachable' | 'end-not-destination' | 'long-distance-fragment' | 'duplicate' | 'duplicate-of-editorial' | 'outside-batch-area' | 'invalid-geometry';
export type Rejection = {relationId: number; version: number; name: string | null; code: RejectionCode; check: string; detail: string};

export type Gateway = {kind: string; name: string | null; osmId: string | null; distanceMeters: number};

/** One OSM way of a relation, in member order, exactly as extracted. */
export type SourceWay = {id: number; tags: Record<string, string>; coords: LonLat[]};
export type SourceSpotHeight = {osmId: string; name: string | null; osmEle: number; dmvMax: number; distanceMeters: number};

/** Everything needed to rebuild one catalogue route offline (committed under data/catalogue/sources/). */
export type RouteSource = {
  /** Municipality (OSM boundary) containing the published start, and its statistical region from the Eurostat LAU–NUTS table. */
  municipality?: string | null;
  homeRegion?: HomeRegion | null;
  /** True when the assembled member line runs from destination to start; the build reverses it. */
  reversed: boolean;
  relation: {id: number; version: number; timestamp: string; tags: Record<string, string>};
  ways: SourceWay[];
  evidence: {
    start: Gateway;                       // how a hiker reaches the start (road, trailhead, hut, ...)
    end: (Gateway & {loop: false}) | {loop: true; kind: 'loop'; name: null; osmId: null; distanceMeters: number};
    startName: string | null; endName: string | null;
    insideSloveniaShare: number; selfOverlapShare: number; majorRoadShare: number;
  };
  features: [string, string, string | null, number, number][];   // [osmId, kind, name, lat, lon] within 100 m of the line
  elevation: {status: 'verified'; samples: number[]; interpolated: number; spotHeights: SourceSpotHeight[]} | {status: 'unavailable'; reason: string};
};
export type SourceFile = {
  format: 1; batch: string; osmBase: string;
  elevation: {dataset: string; provider: string; resolutionMeters: number; licence: {name: string; url: string}; attribution: string; samplingStepMeters: number};
  routes: RouteSource[];
};
