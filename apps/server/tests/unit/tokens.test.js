import { test } from 'node:test';
import assert from 'node:assert/strict';
import { signToken, verifyToken, parseSecret } from '../../src/core/auth/tokens.js';

const SECRET = parseSecret('bG9uZ2Vub3VnaHNlY3JldHZhbHVlZm9ydGVzdGluZzEyMzQ1Ng==');

test('sign and verify roundtrip', async () => {
  const { token, expiresAt } = await signToken({ sid: 's1', dur: '24h' }, SECRET, 3600_000);
  assert.equal(typeof token, 'string');
  assert.ok(expiresAt > Date.now());
  const payload = await verifyToken(token, SECRET);
  assert.equal(payload.sid, 's1');
  assert.equal(payload.dur, '24h');
  assert.equal(payload.exp, expiresAt);
});

test('tampered token rejected', async () => {
  const { token } = await signToken({ sid: 's1', dur: '24h' }, SECRET, 3600_000);
  const parts = token.split('.');
  const tamperedBody = parts[1].slice(0, -1) + (parts[1].endsWith('A') ? 'B' : 'A');
  const tampered = `${parts[0]}.${tamperedBody}.${parts[2]}`;
  assert.equal(await verifyToken(tampered, SECRET), null);
});

test('wrong secret rejected', async () => {
  const { token } = await signToken({ sid: 's1', dur: '24h' }, SECRET, 3600_000);
  const other = parseSecret('YW5vdGhlcnNlY3JldHZhbHVlZm9ydGVzdGluZzEyMzQ1Ng==');
  assert.equal(await verifyToken(token, other), null);
});

test('expired token rejected', async () => {
  const { token } = await signToken({ sid: 's1', dur: '24h' }, SECRET, -1000);
  assert.equal(await verifyToken(token, SECRET), null);
});

test('malformed token rejected', async () => {
  assert.equal(await verifyToken('garbage', SECRET), null);
  assert.equal(await verifyToken('a.b', SECRET), null);
  assert.equal(await verifyToken('', SECRET), null);
  assert.equal(await verifyToken(null, SECRET), null);
});

test('each token carries a unique jti (for revocation)', async () => {
  const a = await signToken({ sid: 's1', dur: '24h' }, SECRET, 3600_000);
  const b = await signToken({ sid: 's1', dur: '24h' }, SECRET, 3600_000);
  const pa = await verifyToken(a.token, SECRET);
  const pb = await verifyToken(b.token, SECRET);
  assert.ok(pa.jti);
  assert.equal(typeof pa.jti, 'string');
  assert.notEqual(pa.jti, pb.jti);
  assert.equal(pa.dur, '24h');
});

test('token with invalid dur is rejected even if signature is valid', async () => {
  // 手工构造签名有效的畸形 payload（dur 非法），验证防御性校验
  const enc = new TextEncoder();
  const b64url = (bytes) =>
    btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const header = b64url(enc.encode(JSON.stringify({ alg: 'HS256' })));
  const body = b64url(enc.encode(JSON.stringify({ sid: 's1', dur: 'not-a-duration', jti: 'j1', exp: Date.now() + 3600_000 })));
  const key = await crypto.subtle.importKey('raw', SECRET, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', key, enc.encode(`${header}.${body}`)));
  const forged = `${header}.${body}.${b64url(sig)}`;
  assert.equal(await verifyToken(forged, SECRET), null);
});

test('token missing jti is rejected', async () => {
  const enc = new TextEncoder();
  const b64url = (bytes) =>
    btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const header = b64url(enc.encode(JSON.stringify({ alg: 'HS256' })));
  const body = b64url(enc.encode(JSON.stringify({ sid: 's1', dur: '24h', exp: Date.now() + 3600_000 })));
  const key = await crypto.subtle.importKey('raw', SECRET, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', key, enc.encode(`${header}.${body}`)));
  const forged = `${header}.${body}.${b64url(sig)}`;
  assert.equal(await verifyToken(forged, SECRET), null);
});
