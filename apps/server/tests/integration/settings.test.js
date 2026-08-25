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

test('batch PUT writes multiple keys and GET returns them', async () => {
  const put = await authed(app, '/api/settings', {
    token,
    method: 'PUT',
    body: { settings: { 'settings:display': JSON.stringify({ theme: 'dark' }), 'settings:profile': JSON.stringify({ name: '李四' }) } },
  });
  assert.equal(put.status, 200);
  assert.equal(put.json.data.written, 2);
  const all = await authed(app, '/api/settings', { token });
  assert.equal(all.status, 200);
  assert.equal(JSON.parse(all.json.data['settings:display']).theme, 'dark');
  assert.equal(JSON.parse(all.json.data['settings:profile']).name, '李四');
  // 敏感 key 落库为密文
  const row = await db.query('SELECT is_encrypted FROM app_settings WHERE key = ?', ['settings:profile']);
  assert.equal(row[0].is_encrypted, 1);
});

test('llm:searchKeys 写入即加密，且合并进 chat secrets.searchKeys', async () => {
  const put = await authed(app, '/api/settings', {
    token,
    method: 'PUT',
    body: { settings: { 'llm:searchKeys': JSON.stringify({ tavily: 'tv-global-key' }) } },
  });
  assert.equal(put.status, 200);
  // 敏感 key 落库为密文
  const row = await db.query('SELECT value, is_encrypted FROM app_settings WHERE key = ?', ['llm:searchKeys']);
  assert.equal(row[0].is_encrypted, 1);
  assert.ok(!row[0].value.includes('tv-global-key'));
  // chat state 读回时把全局联网搜索 Key 合并进 secrets.searchKeys（供 stream 联网搜索使用）
  const state = await authed(app, '/api/chat/state', { token });
  assert.equal(state.status, 200);
  assert.equal(state.json.data.secrets.searchKeys.tavily, 'tv-global-key');
});

test('batch PUT rejects non-object settings body with 400', async () => {
  for (const bad of [{ settings: 'x' }, { settings: ['a'] }, {}]) {
    const res = await authed(app, '/api/settings', { token, method: 'PUT', body: bad });
    assert.equal(res.status, 400, JSON.stringify(bad));
    assert.equal(res.json.error.code, 'VALIDATION_ERROR');
  }
});

test('workspace-scoped GET/PUT isolate data per workspace', async () => {
  // 写 ws-a 专属键
  const putA = await authed(app, '/api/settings?workspace=ws-a', {
    token,
    method: 'PUT',
    body: { settings: { 'settings:display': JSON.stringify({ theme: 'dark', note: 'A' }) } },
  });
  assert.equal(putA.status, 200);
  // 默认工作空间看不到 ws-a 的数据
  const def = await authed(app, '/api/settings', { token });
  const defDisplay = def.json.data['settings:display']
    ? JSON.parse(def.json.data['settings:display']) : null;
  assert.equal(defDisplay?.note, undefined);
  // ws-a 能读到自己的数据
  const getA = await authed(app, '/api/settings?workspace=ws-a', { token });
  assert.equal(JSON.parse(getA.json.data['settings:display']).note, 'A');
  // 落库归属正确
  const row = await db.query('SELECT workspace_id FROM app_settings WHERE key = ?', ['settings:display']);
  assert.ok(row.some((r) => r.workspace_id === 'ws-a'));
});

test('global registry keys always land in global scope', async () => {
  await authed(app, '/api/settings?workspace=ws-a', {
    token,
    method: 'PUT',
    body: { settings: { 'settings:workspaces': JSON.stringify([{ id: 'ws-a' }]), 'settings:activeWorkspace': 'ws-a' } },
  });
  // 全局键不受 workspace 参数影响：两个作用域读到的注册表一致
  const def = await authed(app, '/api/settings', { token });
  const a = await authed(app, '/api/settings?workspace=ws-a', { token });
  assert.equal(def.json.data['settings:activeWorkspace'], 'ws-a');
  assert.equal(a.json.data['settings:activeWorkspace'], 'ws-a');
  const rows = await db.query("SELECT workspace_id FROM app_settings WHERE key = 'settings:workspaces'");
  assert.ok(rows.every((r) => r.workspace_id === 'global'));
});

test('batch DELETE removes keys in the target workspace only', async () => {
  await authed(app, '/api/settings?workspace=ws-b', {
    token,
    method: 'PUT',
    body: { settings: { 'settings:display': JSON.stringify({ theme: 'dark' }), 'settings:notifications': JSON.stringify({ mobile: true }) } },
  });
  const del = await authed(app, '/api/settings?workspace=ws-b', {
    token,
    method: 'DELETE',
    body: { keys: ['settings:display'] },
  });
  assert.equal(del.status, 200);
  assert.equal(del.json.data.removed, 1);
  const left = await authed(app, '/api/settings?workspace=ws-b', { token });
  assert.equal(left.json.data['settings:display'], undefined);
  assert.equal(JSON.parse(left.json.data['settings:notifications']).mobile, true);
});

test('reserved settings:auth:* keys are rejected with 403', async () => {
  for (const key of ['settings:auth:password-hash', 'settings:auth:whatever']) {
    const put = await authed(app, '/api/settings', {
      token,
      method: 'PUT',
      body: { settings: { [key]: 'x' } },
    });
    assert.equal(put.status, 403, key);
    assert.equal(put.json.error.code, 'SETTINGS_RESERVED_KEY');
    const get = await authed(app, `/api/settings/${encodeURIComponent(key)}`, { token });
    assert.equal(get.status, 403, key);
  }
});

test('malformed workspace id is rejected with 400', async () => {
  for (const ws of ['UPPER', 'has space', '中文', 'a'.repeat(101), '..']) {
    const res = await authed(app, `/api/settings?workspace=${encodeURIComponent(ws)}`, { token });
    assert.equal(res.status, 400, ws);
    assert.equal(res.json.error.code, 'VALIDATION_ERROR');
  }
});

test('activeWorkspace pointer switches default read scope', async () => {
  await authed(app, '/api/settings?workspace=ws-c', {
    token,
    method: 'PUT',
    body: { settings: { 'settings:display': JSON.stringify({ theme: 'dark' }), 'settings:activeWorkspace': 'ws-c' } },
  });
  // 全局指针指向 ws-c 后，无参数读取落到 ws-c
  const all = await authed(app, '/api/settings', { token });
  assert.equal(JSON.parse(all.json.data['settings:display']).theme, 'dark');
});

