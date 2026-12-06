import {test} from 'node:test';
import assert from 'node:assert/strict';
import {transformSync} from '@babel/core';
import {root} from '../dev-config.mjs';

test('SDK 58 development planning uses the launcher API origin instead of the dotenv HMR override', () => {
  const previous = process.env.EXPO_PUBLIC_API_URL;
  try {
    for (const origin of ['https://first-session.example', 'https://second-session.example', undefined]) {
      if (origin === undefined) delete process.env.EXPO_PUBLIC_API_URL;
      else process.env.EXPO_PUBLIC_API_URL = origin;
      const {code} = transformSync('export const apiUrl = process.env.EXPO_PUBLIC_API_URL;', {
        cwd: `${root}/apps/mobile`, filename: `${root}/apps/mobile/src/session-origin.ts`,
        caller: {name: 'metro', bundler: 'metro', platform: 'ios', isDev: true, isServer: false, supportsStaticESM: true},
      });
      assert.ok(!code.includes('expo/virtual/env'), 'API origin must not use dotenv-overridable virtual env');
      assert.ok(!code.includes('process.env.EXPO_PUBLIC_API_URL'));
      assert.ok(code.includes(origin ? JSON.stringify(origin) : 'void 0'));
    }
  } finally {
    if (previous === undefined) delete process.env.EXPO_PUBLIC_API_URL;
    else process.env.EXPO_PUBLIC_API_URL = previous;
  }
});
