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

test('overview aggregates empty state', async () => {
  const res = await authed(app, '/api/dashboard/overview', { token });
  assert.equal(res.status, 200);
  const data = res.json.data;
  assert.equal(data.notes.totalNotes, 0);
  assert.equal(data.notes.totalTags, 0);
  assert.equal(data.chat.totalConversations, 0);
  assert.equal(data.chat.totalMessages, 0);
  assert.ok(data.generatedAt);
});

test('overview reflects notes and chat activity', async () => {
  const tag = await authed(app, '/api/notes/tags', { token, method: 'POST', body: { name: 't' } });
  await authed(app, '/api/notes', { token, method: 'POST', body: { title: 'note1', tagIds: [tag.json.data.id] } });
  const conv = await authed(app, '/api/chat/conversations', { token, method: 'POST', body: { title: 'c' } });
  await authed(app, `/api/chat/conversations/${conv.json.data.id}/messages`, { token, method: 'POST', body: { content: 'hi' } });

  const data = (await authed(app, '/api/dashboard/overview', { token })).json.data;
  assert.equal(data.notes.totalNotes, 1);
  assert.equal(data.notes.totalTags, 1);
  assert.equal(data.notes.recentNotes.length, 1);
  assert.equal(data.chat.totalConversations, 1);
  assert.equal(data.chat.totalMessages, 2);
  assert.equal(data.chat.recentMessages.length, 2);
});

test('overview is cached within TTL', async () => {
  const first = (await authed(app, '/api/dashboard/overview', { token })).json.data;
  const second = (await authed(app, '/api/dashboard/overview', { token })).json.data;
  // 5s TTL 内第二次请求应命中缓存：generatedAt 相同（未被重新计算）
  assert.equal(second.generatedAt, first.generatedAt);
  assert.deepEqual(second, first);
});

test('dashboard requires auth', async () => {
  const res = await app.request('/api/dashboard/overview');
  assert.equal(res.status, 401);
});
