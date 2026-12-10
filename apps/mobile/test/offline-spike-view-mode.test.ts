import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { chooseViewMode, type ModeInput } from '../src/offline-spike/view-mode';

const healthy = (): ModeInput => ({engineAvailable: true, pack: {terrainComplete: true, flatLayerComplete: true}, userPreference: '3d', manualReenable3d: false,
  health: {engineFailed: false, fpsCollapsed: false, memoryWarning: false, thermal: 'nominal', missingTilesInView: false, uncleanExitWhile3d: false}});
const with_ = (patch: Partial<ModeInput['health']> & {}, top: Partial<ModeInput> = {}): ModeInput => ({...healthy(), ...top, health: {...healthy().health, ...patch}});

describe('F8-0 spike: view-mode policy (spec §4.1 fallback ladder)', () => {
  it('3D only when everything is healthy', () => assert.deepEqual(chooseViewMode(healthy()), {mode: '3d', reason: 'ok'}));
  it('each automatic trigger lands in 2D with its own reason', () => {
    assert.deepEqual(chooseViewMode(with_({fpsCollapsed: true})), {mode: '2d', reason: 'fps-collapse'});
    assert.deepEqual(chooseViewMode(with_({memoryWarning: true})), {mode: '2d', reason: 'memory-pressure'});
    assert.deepEqual(chooseViewMode(with_({thermal: 'serious'})), {mode: '2d', reason: 'thermal-pressure'});
    assert.deepEqual(chooseViewMode(with_({thermal: 'critical'})), {mode: '2d', reason: 'thermal-pressure'});
    assert.deepEqual(chooseViewMode(with_({missingTilesInView: true})), {mode: '2d', reason: 'missing-tiles'});
    assert.deepEqual(chooseViewMode(with_({}, {pack: {terrainComplete: false, flatLayerComplete: true}})), {mode: '2d', reason: 'no-terrain'});
  });
  it('fair thermal state does not force a fallback', () => assert.equal(chooseViewMode(with_({thermal: 'fair'})).mode, '3d'));
  it('user choice is immediate', () => assert.deepEqual(chooseViewMode({...healthy(), userPreference: '2d'}), {mode: '2d', reason: 'user-choice'}));
  it('an engine failure drops to the native line-only canvas, never to a second WebView 2D', () => {
    assert.deepEqual(chooseViewMode(with_({engineFailed: true})), {mode: 'line-only', reason: 'engine-failure'});
    assert.deepEqual(chooseViewMode({...healthy(), engineAvailable: false}), {mode: 'line-only', reason: 'no-engine'});
  });
  it('without a flat layer the fallback is line-only', () => assert.deepEqual(chooseViewMode(with_({fpsCollapsed: true}, {pack: {terrainComplete: true, flatLayerComplete: false}})), {mode: 'line-only', reason: 'fps-collapse'}));
  it('unclean exit during 3D stays 2D until 3D is re-enabled manually (crash-loop guard)', () => {
    assert.deepEqual(chooseViewMode(with_({uncleanExitWhile3d: true})), {mode: '2d', reason: 'unclean-exit'});
    assert.deepEqual(chooseViewMode(with_({uncleanExitWhile3d: true}, {manualReenable3d: true})), {mode: '3d', reason: 'ok'});
  });
  it('never flips back to 3D by itself: recovered health alone with a fallback flag stays decided by the caller input', () => {
    // The policy is pure; "manual only" is enforced by the caller keeping the trigger latched. A latched trigger always wins:
    assert.equal(chooseViewMode(with_({fpsCollapsed: true, thermal: 'nominal'})).mode, '2d');
  });
});
