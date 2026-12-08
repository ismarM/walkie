import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { MAX_TRAIL_PLAN_PAYLOAD_CHARS, SavedPlanSchema, SavedTrailPlanSchema, buildCatalogueTrailRoute, catalogueChange, trailCopyOf, trailSnapshotOf, type RouteDetail, type SavedTrailPlan } from '../src';

const release = join(__dirname, '../../../catalogue/v1/2026-12-06.2');
const detail = (id: string) => JSON.parse(readFileSync(join(release, 'routes', `${id}.json`), 'utf8')) as RouteDetail;
const planOf = (id: string, change: Partial<SavedTrailPlan> = {}): SavedTrailPlan => SavedTrailPlanSchema.parse({
  id: 'plan-1', name: 'Moj pohod', geometrySource: 'catalogue-trail', routeId: id, trail: trailCopyOf(detail(id), '2026-12-06.2', '2026-12-08T10:00:00.000Z'),
  direction: 'one-way', stops: [], includeHighest: true, turnAroundBreakMinutes: 0, departureDateTime: null, durationModel: null, revision: 1, lastModified: '2026-12-08T10:00:00.000Z', ...change});

describe('F6b saved catalogue-trail plan (AC10, D8)', () => {
  const plan = planOf('osm-r16667332');
  it('round-trips through JSON and reopens to the identical snapshot, with no network and no catalogue', () => {
    const again = SavedTrailPlanSchema.parse(JSON.parse(JSON.stringify(plan)));
    const first = trailSnapshotOf(plan, true), second = trailSnapshotOf(again, true);
    assert.deepEqual(first, second);
    assert.equal(first.ok && first.plan.route.fingerprint, second.ok && second.plan.route.fingerprint);
  });
  it('keeps the original geometry exactly, whatever the catalogue says later', () => {
    const copy = plan.trail.geometry.coordinates;
    const changedCatalogue = {catalogueVersion: '2027-01-10.1', contentHash: 'b'.repeat(28)};
    assert.equal(catalogueChange(plan, changedCatalogue), 'newer');
    assert.equal(catalogueChange(plan, {catalogueVersion: '2026-12-06.2', contentHash: plan.trail.contentHash}), 'same');
    assert.equal(catalogueChange(plan, null), 'withdrawn');
    assert.deepEqual(plan.trail.geometry.coordinates, copy);
  });
  it('is not an ORS plan: today\'s parser rejects it (an older build shows "unsupported", it does not crash)', () => {
    assert.equal(SavedPlanSchema.safeParse(JSON.parse(JSON.stringify(plan))).success, false);
    assert.doesNotThrow(() => SavedPlanSchema.safeParse({...plan, geometrySource: 'catalogue-trail'}));
  });
  it('validates: matching route id, an offset that fits Europe/Ljubljana, no return on a loop, no unknown fields', () => {
    const bad = (change: Record<string, unknown>) => SavedTrailPlanSchema.safeParse({...plan, ...change}).success;
    assert.equal(bad({}), true);
    assert.equal(bad({routeId: 'osm-r1'}), false);
    assert.equal(bad({departureDateTime: '2026-07-04T08:00:00+00:00'}), false);
    assert.equal(bad({departureDateTime: '2026-07-04T08:00:00+02:00'}), true);
    assert.equal(bad({extra: 1}), false);
    assert.equal(bad({stops: Array.from({length: 9}, (_, i) => ({id: `s${i}`, alongMeters: 100 + i, label: 'x', breakMinutes: 5, source: 'user'}))}), false);
  });
  it('stays well inside the record bound for every one of the 118 routes, return trips included', () => {
    let largest = 0;
    for (const file of readdirSync(join(release, 'routes'))) {
      const id = file.replace('.json', '');
      const loop = detail(id).loop;
      const saved = planOf(id, {direction: loop ? 'one-way' : 'return-same-way', stops: [{id: 's1', alongMeters: 300, label: 'Postanek', breakMinutes: 10, source: 'user'}]});
      const size = JSON.stringify(saved).length;
      largest = Math.max(largest, size);
      assert.ok(size < MAX_TRAIL_PLAN_PAYLOAD_CHARS, `${id} ${size}`);
      assert.equal(buildCatalogueTrailRoute({copy: saved.trail, direction: saved.direction, stops: saved.stops, validated: true}).ok, true, id);
    }
    assert.ok(largest < 150_000, `largest plan ${largest} chars`);
  });
});
