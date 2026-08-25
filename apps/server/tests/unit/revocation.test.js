import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TokenRevocation } from '../../src/core/auth/revocation.js';

test('revoked jti is rejected until expiry, then auto-expires', () => {
  const r = new TokenRevocation();
  r.revoke('jti-1', 1000);
  assert.equal(r.isRevoked('jti-1', 500), true);
  assert.equal(r.isRevoked('jti-1', 999), true);
  // 到期后黑名单条目自动失效并清理
  assert.equal(r.isRevoked('jti-1', 1000), false);
  assert.equal(r.size, 0);
});

test('unknown jti is not revoked', () => {
  const r = new TokenRevocation();
  assert.equal(r.isRevoked('nope'), false);
  assert.equal(r.size, 0);
});

test('prune removes expired entries only', () => {
  const r = new TokenRevocation();
  r.revoke('a', 100);
  r.revoke('b', 5000);
  r.prune(200);
  assert.equal(r.size, 1);
  assert.equal(r.isRevoked('a', 300), false);
  assert.equal(r.isRevoked('b', 300), true);
});

test('capacity cap evicts earliest-expiring entry', () => {
  const nowRef = { now: 0 };
  const r = new TokenRevocation({ maxEntries: 2, now: () => nowRef.now });
  r.revoke('a', 1000);
  r.revoke('b', 2000);
  r.revoke('c', 3000);
  assert.equal(r.size, 2);
  assert.equal(r.isRevoked('a', 500), false); // 最早过期者被逐出
  assert.equal(r.isRevoked('b', 500), true);
  assert.equal(r.isRevoked('c', 500), true);
});

test('revoke ignores invalid arguments', () => {
  const r = new TokenRevocation();
  r.revoke('', 100);
  r.revoke(null, 100);
  r.revoke('x', NaN);
  r.revoke('x', Infinity);
  assert.equal(r.size, 0);
});
