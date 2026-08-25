import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { SqliteAdapter } from '../../src/core/adapters/db/sqlite.adapter.js';
import { createApp } from '../../src/app.js';
import { createNullLogger } from '../../src/core/logger/index.js';
import { applyMigrations } from '../../../../scripts/migrate.mjs';
import { hashPassword } from '../../src/core/auth/password.js';
import { createTestApp, login, TEST_PASSWORD, TOKEN_SECRET, ENCRYPTION_KEY } from './helpers.js';

let app;
let close;

beforeEach(async () => {
  ({ app, close } = await createTestApp());
});

afterEach(() => close());

test('health endpoint is public', async () => {
  const res = await app.request('/api/health');
  assert.equal(res.status, 200);
  const json = await res.json();
  assert.equal(json.ok, true);
  assert.equal(json.data.status, 'ok');
});

test('login with wrong password returns 401 AUTH_INVALID_PASSWORD', async () => {
  const res = await app.request('/api/auth/login', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ password: 'wrong', duration: '24h' }),
  });
  assert.equal(res.status, 401);
  const json = await res.json();
  assert.equal(json.error.code, 'AUTH_INVALID_PASSWORD');
});

test('login with valid password returns token and expiresAt', async () => {
  const data = await login(app);
  assert.ok(data.token);
  assert.ok(data.expiresAt > Date.now());
  assert.equal(data.token.split('.').length, 3);
});

test('login with invalid duration returns 400', async () => {
  const res = await app.request('/api/auth/login', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ password: TEST_PASSWORD, duration: '1x' }),
  });
  assert.equal(res.status, 400);
  const json = await res.json();
  assert.equal(json.error.code, 'AUTH_INVALID_DURATION');
});

test('protected route without token returns 401', async () => {
  const res = await app.request('/api/notes');
  assert.equal(res.status, 401);
  const json = await res.json();
  assert.equal(json.error.code, 'AUTH_UNAUTHORIZED');
});

test('protected route with invalid token returns 401', async () => {
  const res = await app.request('/api/notes', { headers: { 'x-auth-password': 'garbage.token.here' } });
  assert.equal(res.status, 401);
});

test('protected route with valid token succeeds', async () => {
  const { token } = await login(app);
  const res = await app.request('/api/notes', { headers: { 'x-auth-password': token } });
  assert.equal(res.status, 200);
});

test('brute force locks after 9 failures', async () => {
  const attempt = () =>
    app.request('/api/auth/login', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-forwarded-for': '203.0.113.9' },
      body: JSON.stringify({ password: 'bad', duration: '24h' }),
    });
  for (let i = 0; i < 9; i += 1) {
    const res = await attempt();
    assert.equal(res.status, 401);
  }
  const locked = await attempt();
  assert.equal(locked.status, 429);
  const json = await locked.json();
  assert.equal(json.error.code, 'AUTH_RATE_LIMITED');
});

test('x-forwarded-for is ignored without TRUST_PROXY (socket IP governs)', async () => {
  // 未配置 TRUST_PROXY 时 XFF 不可信：锁定键必须来自 env.__clientIp（socket 地址），
  // 攻击者轮换 XFF 也无法拆散失败计数（9 次后仍锁定）。
  const { app: appNoProxy, close: closeNoProxy } = await createTestApp({ env: { TRUST_PROXY: '' } });
  try {
    const attempt = (xff) =>
      appNoProxy.request(
        '/api/auth/login',
        {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'x-forwarded-for': xff },
          body: JSON.stringify({ password: 'bad', duration: '24h' }),
        },
        { __clientIp: '198.51.100.7' },
      );
    for (let i = 0; i < 9; i += 1) {
      const res = await attempt(i % 2 === 0 ? '203.0.113.1' : '203.0.113.2');
      assert.equal(res.status, 401);
    }
    const locked = await attempt('203.0.113.99');
    assert.equal(locked.status, 429);
  } finally {
    closeNoProxy();
  }
});

test('response carries x-trace-id header', async () => {
  const res = await app.request('/api/health');
  assert.ok(res.headers.get('x-trace-id'));
});

test('API responses carry security headers', async () => {
  const res = await app.request('/api/health');
  assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(res.headers.get('x-frame-options'), 'DENY');
  assert.equal(res.headers.get('referrer-policy'), 'no-referrer');
  assert.equal(res.headers.get('x-xss-protection'), '0');
  // 未登录的 401 同样带安全头
  const unauthorized = await app.request('/api/notes');
  assert.equal(unauthorized.headers.get('x-content-type-options'), 'nosniff');
});

test('error messages are localized by x-locale header', async () => {
  const res = await app.request('/api/notes', { headers: { 'x-locale': 'en' } });
  const json = await res.json();
  assert.equal(json.error.message, 'Not authenticated or session expired');
});

test('logout revokes the token server-side', async () => {
  const { token } = await login(app);
  // 撤销前可用
  let res = await app.request('/api/notes', { headers: { 'x-auth-password': token } });
  assert.equal(res.status, 200);
  // 登出：服务端把 jti 加入黑名单
  res = await app.request('/api/auth/logout', { method: 'POST', headers: { 'x-auth-password': token } });
  assert.equal(res.status, 200);
  const json = await res.json();
  assert.equal(json.data.loggedOut, true);
  // 撤销后同一令牌立即 401
  res = await app.request('/api/notes', { headers: { 'x-auth-password': token } });
  assert.equal(res.status, 401);
  const denied = await res.json();
  assert.equal(denied.error.code, 'AUTH_UNAUTHORIZED');
});

test('logout without token returns 401', async () => {
  const res = await app.request('/api/auth/logout', { method: 'POST' });
  assert.equal(res.status, 401);
});

test('logout is idempotent: second logout of revoked token still 401', async () => {
  const { token } = await login(app);
  await app.request('/api/auth/logout', { method: 'POST', headers: { 'x-auth-password': token } });
  const second = await app.request('/api/auth/logout', { method: 'POST', headers: { 'x-auth-password': token } });
  assert.equal(second.status, 401);
});

test('createApp fails fast in production without AUTH_PASSWORD_HASH', async () => {
  const db = new SqliteAdapter(':memory:');
  await applyMigrations(db, { logger: createNullLogger() });
  try {
    await assert.rejects(
      async () =>
        createApp({
          db,
          env: {
            NODE_ENV: 'production',
            AUTH_TOKEN_SECRET: TOKEN_SECRET,
            APP_ENCRYPTION_KEY: ENCRYPTION_KEY,
          },
          logger: createNullLogger(),
        }),
      /AUTH_PASSWORD_HASH/,
    );
  } finally {
    db.close();
  }
});

test('createApp fails fast on serverless platforms without AUTH_PASSWORD_HASH', async () => {
  const db = new SqliteAdapter(':memory:');
  await applyMigrations(db, { logger: createNullLogger() });
  try {
    await assert.rejects(
      async () =>
        createApp({
          db,
          env: {
            __platform: 'cloudflare',
            AUTH_TOKEN_SECRET: TOKEN_SECRET,
            APP_ENCRYPTION_KEY: ENCRYPTION_KEY,
          },
          logger: createNullLogger(),
        }),
      /AUTH_PASSWORD_HASH/,
    );
  } finally {
    db.close();
  }
});

test('createApp accepts explicit hash in production', async () => {
  const db = new SqliteAdapter(':memory:');
  await applyMigrations(db, { logger: createNullLogger() });
  try {
    const app = createApp({
      db,
      env: {
        NODE_ENV: 'production',
        AUTH_PASSWORD_HASH: await hashPassword(TEST_PASSWORD),
        AUTH_TOKEN_SECRET: TOKEN_SECRET,
        APP_ENCRYPTION_KEY: ENCRYPTION_KEY,
      },
      logger: createNullLogger(),
    });
    const res = await app.request('/api/health');
    assert.equal(res.status, 200);
  } finally {
    db.close();
  }
});
