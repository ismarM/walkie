import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validEmail, validName, authError } from '../src/auth/errors';
test('auth validation rejects malformed email and empty or oversized names',()=>{
 assert.equal(validEmail('hiker@example.com'),true);
 for(const email of ['', 'x', 'a b@example.com']) assert.equal(validEmail(email),false);
 for(const name of ['', '   ', 'x'.repeat(81)]) assert.equal(validName(name),false);
 assert.equal(validName(' Ana '),true);
});
test('safe Slovenian auth messages do not expose raw provider errors',()=>{
 assert.match(authError({code:'auth/account-exists-with-different-credential'}),/prvotni/);
 assert.equal(authError(new Error('private token')), 'Dejanje ni uspelo. Poskusi znova.');
});
