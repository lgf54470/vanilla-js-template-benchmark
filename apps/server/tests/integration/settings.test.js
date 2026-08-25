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

test('public settings endpoint is unauthenticated', async () => {
  const res = await app.request('/api/settings/public');
  assert.equal(res.status, 200);
  const json = await res.json();
  assert.equal(json.data.locale, 'zh-CN');
  assert.equal(json.data.theme, 'system');
});

test('write and read display settings', async () => {
  const put = await authed(app, '/api/settings/settings:display', {
    token,
    method: 'PUT',
    body: { value: { theme: 'dark', locale: 'en' } },
  });
  assert.equal(put.status, 200);
  const read = await authed(app, '/api/settings/settings:display', { token });
  assert.equal(read.json.data.value.theme, 'dark');
  // 公开接口同步生效（写穿透缓存）
  const pub = await app.request('/api/settings/public');
  const pubJson = await pub.json();
  assert.equal(pubJson.data.theme, 'dark');
});

test('sensitive settings are encrypted at rest', async () => {
  await authed(app, '/api/settings/settings:profile', {
    token,
    method: 'PUT',
    body: { value: { name: '张三', email: 'zhang@example.com' } },
  });
  // 直查库：is_encrypted=1 且不含明文
  const row = await db.query('SELECT value, is_encrypted FROM app_settings WHERE key = ?', ['settings:profile']);
  assert.equal(row[0].is_encrypted, 1);
  assert.ok(!row[0].value.includes('张三'));
  // API 读回解密后的原文
  const read = await authed(app, '/api/settings/settings:profile', { token });
  assert.equal(read.json.data.value.name, '张三');
  assert.equal(read.json.data.value.email, 'zhang@example.com');
});

test('non-sensitive settings stored in plaintext', async () => {
  await authed(app, '/api/settings/settings:display', { token, method: 'PUT', body: { value: { theme: 'light' } } });
  const row = await db.query('SELECT is_encrypted FROM app_settings WHERE key = ?', ['settings:display']);
  assert.equal(row[0].is_encrypted, 0);
});

test('missing setting returns 404', async () => {
  const res = await authed(app, '/api/settings/settings:missing', { token });
  assert.equal(res.status, 404);
  assert.equal(res.json.error.code, 'SETTINGS_NOT_FOUND');
});

test('malformed setting key is rejected with 400', async () => {
  // 无 <domain>:<name> 形态的 key 一律 400（S-05 格式白名单）
  const read = await authed(app, '/api/settings/no-such-key', { token });
  assert.equal(read.status, 400);
  assert.equal(read.json.error.code, 'VALIDATION_ERROR');
  const put = await authed(app, '/api/settings/..%2F..%2Fetc', { token, method: 'PUT', body: { value: 'x' } });
  assert.equal(put.status, 400);
  const dotPut = await authed(app, '/api/settings/settings:display:extra', { token, method: 'PUT', body: { value: 'x' } });
  assert.equal(dotPut.status, 400);
});

