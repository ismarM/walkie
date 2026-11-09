import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PreparationDto } from '@walkie/shared';
import { createApp } from '../src/app';
import { createPreparationUsageGuard } from '../src/preparation/service';
import { requestPlan, requestPreparation } from '../../mobile/src/api';
import { preparationRequest, planningResult, now, forecast, poi } from './preparation-fixtures';

// Actual client/HTTP/service/DTO pipeline; only external retrieval boundaries are fixtures.
for (const weatherAvailable of [false, true]) {
  for (const poisAvailable of [false, true]) {
    test(`007 T8 mobile -> HTTP -> mock service: weather ${weatherAvailable}, POIs ${poisAvailable}; preserves original plan`, async () => {
      const original = planningResult(); let calls = 0;
      const route = async () => {calls++; return calls === 1 ? original.route : {...original.route, distanceMeters: 9000};};
      const weather = async () => weatherAvailable ? {status: 'available' as const, samples: [forecast()]} : original.weather;
      const pois = async () => poisAvailable ? {status: 'available' as const, items: [poi(123)]} : original.pointsOfInterest;
      const server = createApp(route, weather, pois, {env: {PREPARATION_MODE: 'mock', NODE_ENV: 'test'},
        clock: () => now, reserve: createPreparationUsageGuard()}).listen(0, '127.0.0.1');
      try {
        await new Promise<void>(resolve => server.once('listening', resolve));
        const address = server.address(); assert.ok(address && typeof address === 'object');
        const url = `http://127.0.0.1:${address.port}`;
        const input = preparationRequest();
        const plan = await requestPlan(url, input.hike); const snapshot = JSON.stringify(plan);
        input.preferences = {experience: 'regular', availableMinutes: 180};
        const result = await requestPreparation(url, input);
        assert.equal(result.source, 'mock'); assert.ok(result.dto instanceof PreparationDto);
        assert.equal(result.context.route.distanceMeters, 9000); assert.equal(plan.route.distanceMeters, 5200);
        assert.equal(result.context.weather.status, weatherAvailable ? 'available' : 'unavailable');
        assert.equal(result.context.pointsOfInterest.status, poisAvailable ? 'available' : 'unavailable');
        assert.equal(result.dto.suggestions.poiSuggestions.length, poisAvailable ? 1 : 0);
        assert.deepEqual(result.context.preferences, {experience: 'regular', availableMinutes: 180});
        assert.equal(calls, 2); assert.equal(JSON.stringify(plan), snapshot);
      } finally { await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve())); }
    });
  }
}
for (const env of [{PREPARATION_MODE: 'disabled', NODE_ENV: 'test'},
  {PREPARATION_MODE: 'mock', NODE_ENV: 'production'}, {PREPARATION_MODE: 'mock'}]) {
  test(`007 T8 client unavailable state for ${env.PREPARATION_MODE}/${env.NODE_ENV ?? 'unset'}; ordinary planning works`, async () => {
    const plan = planningResult(); let calls = 0;
    const server = createApp(async () => {calls++; return plan.route;}, async () => plan.weather, async () => plan.pointsOfInterest,
      {env, clock: () => now, reserve: createPreparationUsageGuard()}).listen(0, '127.0.0.1');
    try {
      await new Promise<void>(resolve => server.once('listening', resolve));
      const address = server.address(); assert.ok(address && typeof address === 'object');
      const url = `http://127.0.0.1:${address.port}`;
      await assert.rejects(requestPreparation(url, preparationRequest()), /Priprava trenutno ni na voljo/);
      assert.equal(calls, 0);
      assert.deepEqual(await requestPlan(url, preparationRequest().hike), plan);
      assert.equal(calls, 1);
    } finally { await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve())); }
  });
}
