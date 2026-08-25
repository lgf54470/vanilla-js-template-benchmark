/**
 * hub 模块集成测试（Hub-aware 全局鉴权 + API Hub 管理端点）。
 *
 * 覆盖核心价值：
 *   - /api/hub/* 管理接口强制会话鉴权；
 *   - 路由发现（内置 + 自定义，隐藏管理接口自身）；
 *   - 把内置路由设为公开 → 无需令牌即可访问；
 *   - 把内置路由设为 api-key / global-password 鉴权 → 按密钥/全局密码校验；
 *   - secrets（API Key）加密落库，API 读回原文；
 *   - 自定义路由与内置路由重名拒绝保存（冲突检测）；
 *   - 请求运行历史保存/读取。
 */
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { createTestApp, login, authed, TEST_PASSWORD } from './helpers.js';

let app;
let db;
let close;
let token;

beforeEach(async () => {
  ({ app, db, close } = await createTestApp());
  token = (await login(app)).token;
});

afterEach(() => close());

test('hub management endpoint requires auth', async () => {
  const res = await app.request('/api/hub/state');
  assert.equal(res.status, 401);
  const json = await res.json();
  assert.equal(json.error.code, 'AUTH_UNAUTHORIZED');
});

test('hub state returns discovered routes + default config + empty secrets/history', async () => {
  const { json } = await authed(app, '/api/hub/state', { token });
  assert.equal(json.ok, true);
  const d = json.data;
  // 路由发现：包含内置路由（health/login/notes/chat/settings），不含 /api/hub/* 自身
  assert.ok(d.routes.some((r) => r.method === 'GET' && r.path === '/api/health' && r.builtIn && r.public));
  assert.ok(d.routes.some((r) => r.method === 'POST' && r.path === '/api/notes'));
  assert.ok(!d.routes.some((r) => r.path.startsWith('/api/hub/')));
  assert.ok(d.routes.some((r) => r.desc));
  // 默认配置：默认鉴权 session，无分组/标签/覆盖/自定义路由
  assert.equal(d.config.defaults.auth, 'session');
  assert.deepEqual(d.config.groups, []);
  assert.deepEqual(d.config.tags, []);
  assert.deepEqual(d.config.customRoutes, []);
  assert.deepEqual(d.secrets, { apiKeys: {} });
  assert.deepEqual(d.history, []);
});

test('making a built-in route public removes the auth requirement', async () => {
  // 先确认默认需要令牌
  let res = await app.request('/api/notes');
  assert.equal(res.status, 401);
  // 在 Hub 中把 GET /api/notes 设为公开
  const put = await authed(app, '/api/hub/config', {
    token,
    method: 'PUT',
    body: {
      config: { routes: { 'GET /api/notes': { public: true } } },
      secrets: {},
    },
  });
  assert.equal(put.status, 200);
  assert.equal(put.json.data.config.routes['GET /api/notes'].public, true);
  // 公开后无需令牌可访问
  res = await app.request('/api/notes');
  assert.equal(res.status, 200);
});

test('api-key auth mode requires a valid x-api-key', async () => {
  await authed(app, '/api/hub/config', {
    token,
    method: 'PUT',
    body: {
      config: { routes: { 'GET /api/notes': { auth: 'api-key' } } },
      secrets: { apiKeys: { 'GET /api/notes': 's3cret-key' } },
    },
  });
  // 无 key → 401
  let res = await app.request('/api/notes');
  assert.equal(res.status, 401);
  // 错误 key → 401
  res = await app.request('/api/notes', { headers: { 'x-api-key': 'wrong' } });
  assert.equal(res.status, 401);
  // 正确 key → 200
  res = await app.request('/api/notes', { headers: { 'x-api-key': 's3cret-key' } });
  assert.equal(res.status, 200);
  // 用会话令牌（不带 key）也应 401——该路由已改用 api-key 鉴权
  res = await app.request('/api/notes', { headers: { 'x-auth-password': token } });
  assert.equal(res.status, 401);
});

test('global-password auth mode validates against the configured password', async () => {
  await authed(app, '/api/hub/config', {
    token,
    method: 'PUT',
    body: { config: { routes: { 'GET /api/notes': { auth: 'global-password' } } }, secrets: {} },
  });
  let res = await app.request('/api/notes', { headers: { 'x-auth-password': 'wrong-password' } });
  assert.equal(res.status, 401);
  // 开发默认密码为 admin123（TEST_PASSWORD），与全局密码一致
  res = await app.request('/api/notes', { headers: { 'x-auth-password': TEST_PASSWORD } });
  assert.equal(res.status, 200);
});

test('secrets are encrypted at rest but read back as plaintext via API', async () => {
  await authed(app, '/api/hub/config', {
    token,
    method: 'PUT',
    body: {
      config: { routes: { 'GET /api/notes': { auth: 'api-key' } } },
      secrets: { apiKeys: { 'GET /api/notes': 'super-secret-value' } },
    },
  });
  // 库中为密文（不含明文）
  const rows = await db.query('SELECT secrets FROM apihub_config');
  assert.ok(!rows[0].secrets.includes('super-secret-value'));
  // API 读回解密密文
  const { json } = await authed(app, '/api/hub/state', { token });
  assert.equal(json.data.secrets.apiKeys['GET /api/notes'], 'super-secret-value');
});

test('custom route that collides with a built-in route is rejected with 400', async () => {
  const put = await authed(app, '/api/hub/config', {
    token,
    method: 'PUT',
    body: {
      config: {
        customRoutes: [{ id: 'cr-1', method: 'GET', path: '/api/notes', responseType: 'echo', name: 'evil' }],
      },
      secrets: {},
    },
  });
  assert.equal(put.status, 400);
  assert.equal(put.json.error.code, 'BAD_CONFIG');
});

test('custom echo route is discoverable, requires session auth, and executes', async () => {
  await authed(app, '/api/hub/config', {
    token,
    method: 'PUT',
    body: {
      config: {
        customRoutes: [
          { id: 'cr-echo', method: 'POST', path: '/api/echo-test', responseType: 'echo', name: 'Echo' },
        ],
      },
      secrets: {},
    },
  });
  // 自定义路由出现在发现列表 + 默认需要 session
  const { json } = await authed(app, '/api/hub/state', { token });
  assert.ok(json.data.routes.some((r) => r.method === 'POST' && r.path === '/api/echo-test' && !r.builtIn));
  let res = await app.request('/api/echo-test', { method: 'POST' });
  assert.equal(res.status, 401);
  // 带令牌执行 echo（回显 body）
  res = await app.request('/api/echo-test', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-auth-password': token },
    body: JSON.stringify({ hello: 'world' }),
  });
  assert.equal(res.status, 200);
  const echo = await res.json();
  assert.equal(echo.method, 'POST');
  assert.equal(echo.path, '/api/echo-test');
  assert.deepEqual(echo.body, { hello: 'world' });
});

test('group public cascade makes member routes public without auth', async () => {
  await authed(app, '/api/hub/config', {
    token,
    method: 'PUT',
    body: {
      config: {
        groups: [{ id: 'g1', name: 'PublicAPI', public: true }],
        routes: { 'GET /api/notes': { groupIds: ['g1'] } },
      },
      secrets: {},
    },
  });
  const res = await app.request('/api/notes');
  assert.equal(res.status, 200);
});

test('request history is saved then returned in hub state', async () => {
  const entry = { method: 'GET', path: '/api/notes', status: 200, ts: Date.now() };
  const put = await authed(app, '/api/hub/history', { token, method: 'PUT', body: { history: [entry, entry] } });
  assert.equal(put.status, 200);
  // 同 ts 去重
  assert.equal(put.json.data.history.length, 1);
  const { json } = await authed(app, '/api/hub/state', { token });
  assert.equal(json.data.history.length, 1);
  assert.equal(json.data.history[0].path, '/api/notes');
});