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

test('conversation lifecycle', async () => {
  const created = await authed(app, '/api/chat/conversations', { token, method: 'POST', body: { title: '讨论' } });
  assert.equal(created.status, 201);
  const id = created.json.data.id;

  const list = await authed(app, '/api/chat/conversations', { token });
  assert.equal(list.json.data.items.length, 1);
  assert.equal(list.json.data.items[0].messageCount, 0);

  const detail = await authed(app, `/api/chat/conversations/${id}`, { token });
  assert.equal(detail.json.data.title, '讨论');
  assert.deepEqual(detail.json.data.messages, []);

  const deleted = await authed(app, `/api/chat/conversations/${id}`, { token, method: 'DELETE' });
  assert.equal(deleted.status, 200);
  const gone = await authed(app, `/api/chat/conversations/${id}`, { token });
  assert.equal(gone.status, 404);
});

test('sendMessage returns user + assistant messages', async () => {
  const conv = await authed(app, '/api/chat/conversations', { token, method: 'POST', body: { title: 'c' } });
  const id = conv.json.data.id;
  const sent = await authed(app, `/api/chat/conversations/${id}/messages`, { token, method: 'POST', body: { content: '在吗' } });
  assert.equal(sent.status, 201);
  assert.equal(sent.json.data.userMessage.role, 'user');
  assert.equal(sent.json.data.assistantMessage.role, 'assistant');
  assert.ok(sent.json.data.assistantMessage.content.includes('在吗'));

  const list = await authed(app, '/api/chat/conversations', { token });
  assert.equal(list.json.data.items[0].messageCount, 2);
  assert.equal(list.json.data.items[0].lastMessage.includes('在吗'), true);
  assert.equal(list.json.data.items[0].lastRole, 'assistant');
});

test('conversation list is cursor paginated', async () => {
  for (let i = 0; i < 3; i += 1) {
    await authed(app, '/api/chat/conversations', { token, method: 'POST', body: { title: `c${i}` } });
  }
  const page1 = await authed(app, '/api/chat/conversations?limit=2', { token });
  assert.equal(page1.json.data.items.length, 2);
  assert.ok(page1.json.data.nextCursor);
  const page2 = await authed(app, `/api/chat/conversations?limit=2&cursor=${page1.json.data.nextCursor}`, { token });
  assert.equal(page2.json.data.items.length, 1);
  assert.equal(page2.json.data.nextCursor, null);
  // 两页无重叠
  const ids = [...page1.json.data.items, ...page2.json.data.items].map((i) => i.id);
  assert.equal(new Set(ids).size, 3);
});

test('message to missing conversation returns 404', async () => {
  const res = await authed(app, '/api/chat/conversations/nope/messages', { token, method: 'POST', body: { content: 'x' } });
  assert.equal(res.status, 404);
  assert.equal(res.json.error.code, 'CHAT_CONVERSATION_NOT_FOUND');
});

test('empty message rejected with 400', async () => {
  const conv = await authed(app, '/api/chat/conversations', { token, method: 'POST', body: { title: 'c' } });
  const id = conv.json.data.id;
  const res = await authed(app, `/api/chat/conversations/${id}/messages`, { token, method: 'POST', body: { content: '  ' } });
  assert.equal(res.status, 400);
});
