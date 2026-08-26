import test from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../../src/app.js';
import { setupTestEnv, makeLogin, TEST_PASSWORD } from './helpers/test-env.js';

/** 每个文件独立的 app 实例；环境在 before 阶段注入 */
const env = await setupTestEnv({ RATE_LIMIT_MAX_FAILS: undefined });
const app = createApp();
const login = makeLogin(app);

test('GET /api/health 免鉴权且回传 X-Trace-Id', async () => {
  const res = await app.request('/api/health', {
    headers: { 'x-trace-id': 'trace-fixed-0001' },
  });
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.deepEqual(body, { ok: true, data: { status: 'up' } });
  assert.equal(res.headers.get('x-trace-id'), 'trace-fixed-0001', '外部 traceId 应透传');
});

test('未携带令牌访问受保护路径 → 契约化 401', async () => {
  const res = await app.request('/api/settings/display');
  assert.equal(res.status, 401);
  const body = await res.json();
  assert.equal(body.ok, false);
  assert.equal(body.error.code, 'UNAUTHORIZED');
  assert.ok(body.error.traceId);
});

test('登录缺少 password / duration → 400 VALIDATION_ERROR', async () => {
  for (const payload of [{ duration: '4h' }, { password: TEST_PASSWORD }, { password: 'x', duration: 'bogus' }]) {
    const res = await app.request('/api/auth/login', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(payload),
    });
    assert.equal(res.status, 400);
    const body = await res.json();
    assert.equal(body.error.code, 'VALIDATION_ERROR');
  }
});

test('错误密码 → 401 INVALID_CREDENTIALS（消息按语言本地化）', async () => {
  const { res, body } = await login({ password: 'totally-wrong', locale: 'en-US' });
  assert.equal(res.status, 401);
  assert.equal(body.error.code, 'INVALID_CREDENTIALS');
  assert.equal(body.error.message, 'Incorrect password');

  const zh = await login({ password: 'totally-wrong' });
  assert.equal(zh.body.error.message, '密码错误');
});

test('正确登录 → 签发令牌；session 自检与 logout 可用', async () => {
  const { res, body } = await login({ duration: '24h' });
  assert.equal(res.status, 200);
  assert.equal(body.ok, true);
  assert.ok(typeof body.data.token === 'string');
  assert.equal(body.data.duration, '24h');
  assert.ok(body.data.expiresAt > Date.now());

  const sessionRes = await app.request('/api/auth/session', {
    headers: { 'x-auth-password': body.data.token },
  });
  const session = await sessionRes.json();
  assert.equal(session.ok, true);
  assert.equal(session.data.expiresAt, body.data.expiresAt);

  const logoutRes = await app.request('/api/auth/logout', {
    method: 'POST',
    headers: { 'x-auth-password': body.data.token },
  });
  assert.equal(logoutRes.status, 204);

  // 无效令牌访问 session → 401
  const bad = await app.request('/api/auth/session', {
    headers: { 'x-auth-password': 'forged.token.value' },
  });
  assert.equal(bad.status, 401);
});

test('until-browser-close 时长可登录且返回特殊键', async () => {
  const { body } = await login({ duration: 'until-browser-close' });
  assert.equal(body.data.duration, 'until-browser-close');
});

test('连续失败触发指数退避锁定（429 + retryAfterMs）', async () => {
  const ip = '203.0.113.77';
  let last;
  for (let i = 0; i < 8; i += 1) {
    last = await login({ password: `wrong-${i}`, ip });
  }
  assert.equal(last.res.status, 429);
  assert.equal(last.body.error.code, 'RATE_LIMITED');
  assert.ok(last.body.error.details.retryAfterMs > 0);
});
