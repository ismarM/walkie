import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { describe, it } from 'node:test';

const require = createRequire(import.meta.url);
const appJson = require('../app.json') as {expo: {plugins: unknown[]; ios?: Record<string, unknown>}};
type Plugin = string | [string, Record<string, unknown>];
function configWith(flag: string | undefined, profile?: string): {plugins: Plugin[]; ios: {infoPlist?: Record<string, unknown>}} {
  const previous = {flag: process.env.WALKIE_F7_BACKGROUND, ci: process.env.CI, profile: process.env.EAS_BUILD_PROFILE};
  if (profile === undefined) delete process.env.EAS_BUILD_PROFILE; else process.env.EAS_BUILD_PROFILE = profile;
  process.env.CI = '1';
  if (flag === undefined) delete process.env.WALKIE_F7_BACKGROUND; else process.env.WALKIE_F7_BACKGROUND = flag;
  const path = require.resolve('../app.config.js');
  delete require.cache[path];
  try { return (require('../app.config.js') as (a: {config: unknown}) => ReturnType<typeof configWith>)({config: structuredClone(appJson.expo)}); }
  finally { if (previous.flag === undefined) delete process.env.WALKIE_F7_BACKGROUND; else process.env.WALKIE_F7_BACKGROUND = previous.flag; process.env.CI = previous.ci; if (previous.profile === undefined) delete process.env.EAS_BUILD_PROFILE; else process.env.EAS_BUILD_PROFILE = previous.profile; delete require.cache[path]; }
}
const location = (c: {plugins: Plugin[]}) => c.plugins.find((p): p is [string, Record<string, unknown>] => Array.isArray(p) && p[0] === 'expo-location')![1];

describe('F7-4 native gate: UIBackgroundModes location only in an explicit background build', () => {
  it('the default build, a preview build and a production build never enable the iOS background location mode', () => {
    for (const flag of [undefined, '', '0', 'true', 'yes']) assert.equal(location(configWith(flag)).isIosBackgroundLocationEnabled, undefined, String(flag));
  });
  it('WALKIE_F7_BACKGROUND=1 in the development-background profile enables it, with a truthful permission text', () => {
    const options = location(configWith('1', 'development-background'));
    assert.equal(options.isIosBackgroundLocationEnabled, true);
    assert.match(String(options.locationWhenInUsePermission), /sledenje v ozadju/);
  });
  it('a leaked flag is ignored in any EAS build that is not the development-background profile', () => {
    for (const profile of ['production', 'preview', 'development']) assert.equal(location(configWith('1', profile)).isIosBackgroundLocationEnabled, undefined, profile);
    assert.equal(location(configWith('1', '')).isIosBackgroundLocationEnabled, undefined, 'a local/empty profile needs the explicit local opt-in too');
    assert.equal(location(configWith('1', 'development-background')).isIosBackgroundLocationEnabled, true);
  });
  it('a local non-EAS build gets the mode only with the explicit local opt-in (a stray .env value is not enough)', () => {
    process.env.WALKIE_F7_BACKGROUND_LOCAL = '1';
    try { assert.equal(location(configWith('1')).isIosBackgroundLocationEnabled, true); } finally { delete process.env.WALKIE_F7_BACKGROUND_LOCAL; }
    assert.equal(location(configWith('1')).isIosBackgroundLocationEnabled, undefined);
  });
  it('no UIBackgroundModes is hard-coded anywhere in the static config', () => {
    assert.equal(JSON.stringify(appJson).includes('UIBackgroundModes'), false);
    assert.equal(configWith(undefined).ios.infoPlist?.UIBackgroundModes, undefined);
  });
  // The REAL Info.plist, after every config plugin (expo-task-manager's own plugin adds `fetch` to every build unless it is removed).
  const introspect = (env: Record<string, string>) => {
    const out = execFileSync('npx', ['expo', 'config', '--type', 'introspect', '--json'], {cwd: new URL('..', import.meta.url), encoding: 'utf8', timeout: 100_000,
      env: {...process.env, CI: '1', EXPO_NO_TELEMETRY: '1', WALKIE_F7_BACKGROUND: '', EAS_BUILD_PROFILE: '', ...env}});
    return (JSON.parse(out) as {ios: {infoPlist: Record<string, unknown>}}).ios.infoPlist;
  };
  it('Info.plist of a normal/production build has no background modes at all and only truthful, Slovenian location texts', () => {
    for (const env of [{}, {EAS_BUILD_PROFILE: "production"}, {WALKIE_F7_BACKGROUND: "1", EAS_BUILD_PROFILE: "production"}, {WALKIE_F7_BACKGROUND: "1", EAS_BUILD_PROFILE: "preview"}, {WALKIE_F7_BACKGROUND: "1", EAS_BUILD_PROFILE: "development"}] as Record<string, string>[]) {
      const plist = introspect(env);
      assert.equal(plist.UIBackgroundModes, undefined, JSON.stringify(env));
      assert.match(String(plist.NSMotionUsageDescription), /ne uporablja podatkov o gibanju/);
      assert.equal(plist.NSLocationTemporaryUsageDescriptionDictionary, undefined);
      for (const key of ['NSLocationWhenInUseUsageDescription', 'NSLocationAlwaysAndWhenInUseUsageDescription', 'NSLocationAlwaysUsageDescription'])
        assert.doesNotMatch(String(plist[key]), /\$\(PRODUCT_NAME\)|Allow /, key);
      assert.match(String(plist.NSLocationWhenInUseUsageDescription), /v ozadju se ne spremlja/);
    }
  });
  it('Info.plist of the development-background build has exactly the location mode and a text that no longer denies background tracking', () => {
    const plist = introspect({WALKIE_F7_BACKGROUND: '1', EAS_BUILD_PROFILE: 'development-background'});
    assert.deepEqual(plist.UIBackgroundModes, ['location']);
    assert.doesNotMatch(String(plist.NSLocationWhenInUseUsageDescription), /v ozadju se ne spremlja/);
  });
  it('the default permission texts never claim background tracking and never ask for "Always"', () => {
    const options = location(configWith(undefined));
    assert.match(String(options.motionUsagePermission), /ne uporablja podatkov o gibanju/); assert.equal(options.locationFullAccuracyPermission, false);
    assert.match(String(options.locationWhenInUsePermission), /v ozadju se ne spremlja/);
    assert.match(String(options.locationAlwaysAndWhenInUsePermission), /ne zahteva dovoljenja »Vedno«/);
    assert.equal(options.isAndroidBackgroundLocationEnabled, undefined);
  });
  it('the EAS profile that sets the flags extends development and is the only one that does (production enablement needs this AND the app.config.js allowlist)', () => {
    const eas = require('../eas.json') as {build: Record<string, {extends?: string; env?: Record<string, string>}>};
    assert.equal(eas.build['development-background']!.extends, 'development');
    assert.equal(eas.build['development-background']!.env!.WALKIE_F7_BACKGROUND, '1');
    assert.equal(eas.build['development-background']!.env!.EXPO_PUBLIC_F7_BACKGROUND, '1');
    for (const name of Object.keys(eas.build).filter(n => n !== 'development-background')) { assert.equal(eas.build[name]!.env?.WALKIE_F7_BACKGROUND, undefined, name); assert.equal(eas.build[name]!.env?.EXPO_PUBLIC_F7_BACKGROUND, undefined, name); }
  });
});
