import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { clusterPoints, NO_CLUSTER_DELTA, regionForPoints, SLOVENIA_REGION, type MapPoint } from '../src/route-catalogue/map-cluster';
import { CatalogueIndexSchema } from '../src/route-catalogue/schema';

const root = join(__dirname, '../../../catalogue/v1');
const version = JSON.parse(readFileSync(join(root, 'manifest.json'), 'utf8')).catalogueVersion;
const routes = CatalogueIndexSchema.parse(JSON.parse(readFileSync(join(root, version, 'index.json'), 'utf8'))).routes;
const points: MapPoint[] = routes.map(r => ({id: r.id, latitude: r.start.latitude, longitude: r.start.longitude}));

describe('F6C C5 marker clustering', () => {
  it('every visible route is in exactly one cluster, at any zoom', () => {
    for (const delta of [2, 1, 0.5, 0.2, 0.08, 0.04, 0.01]) {
      const region = {...SLOVENIA_REGION, latitudeDelta: delta * 1.75 / 1.75 + 0, longitudeDelta: delta * 1.5};
      const clusters = clusterPoints(points, {...region, latitude: 46.2, longitude: 14.3, latitudeDelta: delta, longitudeDelta: delta * 1.5}, {margin: 1000});
      const ids = clusters.flatMap(c => c.ids);
      assert.equal(ids.length, new Set(ids).size, `delta ${delta}: no route twice`);
      assert.equal(ids.length, points.length, `delta ${delta}: no route lost`);
      assert.ok(clusters.every(c => c.count === c.ids.length));
    }
  });
  it('clusters merge when zoomed out, split when zoomed in, and stop clustering when close', () => {
    const at = (delta: number) => clusterPoints(points, {...SLOVENIA_REGION, latitudeDelta: delta, longitudeDelta: delta * 1.5}, {margin: 1000}).length;
    assert.ok(at(1.75) < at(0.4) && at(0.4) <= at(0.1), 'more markers as the map zooms in');
    assert.ok(at(1.75) < 25, 'the whole country needs only a handful of clusters');
    assert.equal(at(NO_CLUSTER_DELTA), points.length, 'one marker per route when zoomed in');
  });
  it('only returns what is in view (with a margin) and is deterministic', () => {
    const julian = {latitude: 46.35, longitude: 13.8, latitudeDelta: 0.3, longitudeDelta: 0.4};
    const a = clusterPoints(points, julian), b = clusterPoints([...points].reverse(), julian);
    assert.deepEqual(a, b);
    assert.ok(a.length > 0 && a.flatMap(c => c.ids).length < points.length);
    for (const c of a) assert.ok(Math.abs(c.longitude - 13.8) < 0.4 && Math.abs(c.latitude - 46.35) < 0.3);
    assert.deepEqual(clusterPoints(points, {latitude: 0, longitude: 0, latitudeDelta: 1, longitudeDelta: 1}), []);
  });
  it('a cluster sits at the centre of its members and names them in order', () => {
    const pair: MapPoint[] = [{id: 'b', latitude: 46.03, longitude: 14.05}, {id: 'a', latitude: 46.032, longitude: 14.052}];
    const [c] = clusterPoints(pair, {latitude: 46, longitude: 14, latitudeDelta: 1, longitudeDelta: 1});
    assert.deepEqual([c!.count, c!.ids, +c!.latitude.toFixed(4), +c!.longitude.toFixed(4)], [2, ['a', 'b'], 46.031, 14.051]);
  });
  it('regionForPoints frames the points and never collapses to nothing', () => {
    assert.equal(regionForPoints([]), null);
    const one = regionForPoints([{latitude: 46, longitude: 14}])!;
    assert.ok(one.latitudeDelta >= 0.02 && one.longitudeDelta >= 0.02);
    const all = regionForPoints(points)!;
    for (const p of points) assert.ok(Math.abs(p.latitude - all.latitude) <= all.latitudeDelta / 2 && Math.abs(p.longitude - all.longitude) <= all.longitudeDelta / 2);
  });
});
