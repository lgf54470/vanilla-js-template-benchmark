/**
 * chat 模块集成测试 —— 参考项目 chats 工作台 API（Hono app.request，不起真实服务器）。
 * 覆盖：state / config 保存与密钥加密 / 会话 CRUD（含批量删除）/ 供应商目录 / 鉴权。
 */

import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { createTestApp, login, authed } from './helpers.js';

let app;
let close;
let token;

beforeEach(async () => {
  ({ app, close } = await createTestApp());
  token = (await login(app)).token;
});

afterEach(() => close());

test('state 返回配置 + secrets + 会话列表', async () => {
  const res = await authed(app, '/api/chat/state', { token });
  assert.equal(res.status, 200);
  assert.ok(res.json.ok);
  assert.ok(res.json.data.config);
  assert.equal(res.json.data.config.defaults.provider, 'opencode-go');
  assert.deepEqual(res.json.data.secrets.providerKeys, {});
  assert.deepEqual(res.json.data.conversations, []);
});

test('保存配置后 state 能读回（含密钥加密落库）', async () => {
  const put = await authed(app, '/api/chat/config', {
    token,
    method: 'PUT',
    body: {
      config: {
        groups: [{ id: 'g1', name: '工作' }],
        defaults: { provider: 'anthropic', model: 'claude-sonnet-4-5' },
      },
      secrets: { providerKeys: { anthropic: 'sk-ant-test' }, searchKeys: {} },
    },
  });
  assert.equal(put.status, 200);
  assert.equal(put.json.data.config.groups[0].name, '工作');

  const state = await authed(app, '/api/chat/state', { token });
  assert.equal(state.json.data.config.defaults.provider, 'anthropic');
  assert.equal(state.json.data.secrets.providerKeys.anthropic, 'sk-ant-test');
});

test('会话 CRUD：新建/列表/详情/更新/批量删除', async () => {
  const created = await authed(app, '/api/chat/conversations', {
    token,
    method: 'POST',
    body: { conversation: { title: '讨论' } },
  });
  assert.equal(created.status, 200);
  const id = created.json.data.conversation.id;

  const list = await authed(app, '/api/chat/conversations', { token });
  assert.equal(list.json.data.conversations.length, 1);
  assert.equal(list.json.data.conversations[0].title, '讨论');
  assert.equal(list.json.data.conversations[0].messageCount, 0);

  // 带消息更新（upsert）
  const msgs = [
    { role: 'user', content: '你好', createdAt: new Date().toISOString() },
    { role: 'assistant', content: '你好！', createdAt: new Date().toISOString() },
  ];
  const updated = await authed(app, '/api/chat/conversations', {
    token,
    method: 'PUT',
    body: { conversation: { id, title: '讨论', messages: msgs, pinned: true } },
  });
  assert.equal(updated.status, 200);
  assert.equal(updated.json.data.conversation.messages.length, 2);
  assert.equal(updated.json.data.conversation.pinned, true);

  // 列表含预览与计数
  const list2 = await authed(app, '/api/chat/conversations', { token });
  assert.equal(list2.json.data.conversations[0].messageCount, 2);
  assert.equal(list2.json.data.conversations[0].preview, '你好！');

  // ?id= 取单个
  const single = await authed(app, `/api/chat/conversations?id=${id}`, { token });
  assert.equal(single.json.data.conversation.messages.length, 2);

  // 批量删除
  const del = await authed(app, '/api/chat/conversations', { token, method: 'DELETE', body: { ids: [id] } });
  assert.equal(del.status, 200);
  assert.equal(del.json.data.removed, 1);
  const after = await authed(app, '/api/chat/conversations', { token });
  assert.equal(after.json.data.conversations.length, 0);
});

test('供应商目录接口', async () => {
  const res = await authed(app, '/api/chat/providers', { token });
  assert.equal(res.status, 200);
  assert.ok(res.json.data.providers.length >= 20);
  assert.ok(res.json.data.providers.some((p) => p.id === 'openai'));
});

test('未鉴权访问返回 401', async () => {
  const res = await app.request('/api/chat/state');
  assert.equal(res.status, 401);
});

test('流式接口在无供应商时返回统一 error 事件（SSE）', async () => {
  const res = await app.request('/api/chat/stream', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-auth-password': token },
    body: JSON.stringify({ providerId: 'no-such-provider', messages: [{ role: 'user', content: 'hi' }] }),
  });
  assert.equal(res.status, 200);
  const text = await res.text();
  assert.ok(text.includes('data:'));
  assert.ok(text.includes('未知供应商'));
});
