import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { createMemoryDb, nullLogger } from './helpers.js';
import { createChatRepository } from '../../src/modules/chat/repository.js';
import { createChatService } from '../../src/modules/chat/service.js';

let db;
let service;

beforeEach(async () => {
  db = await createMemoryDb();
  service = createChatService({ repository: createChatRepository(db), logger: nullLogger });
});

test('createConversation persists and lists', async () => {
  const conv = await service.createConversation({ title: '闲聊' });
  assert.ok(conv.id);
  const list = await service.listConversations();
  assert.equal(list.items.length, 1);
  assert.equal(list.items[0].title, '闲聊');
  assert.equal(list.items[0].messageCount, 0);
  assert.equal(list.nextCursor, null);
});

test('createConversation rejects empty title', async () => {
  await assert.rejects(service.createConversation({ title: '' }), (err) => err.code === 'VALIDATION_ERROR');
});

test('sendMessage persists user + assistant messages and bumps activity', async () => {
  const conv = await service.createConversation({ title: 'c' });
  const { userMessage, assistantMessage } = await service.sendMessage(conv.id, { content: '你好' });
  assert.equal(userMessage.role, 'user');
  assert.equal(assistantMessage.role, 'assistant');
  assert.ok(assistantMessage.content.includes('你好'));

  const detail = await service.getConversation(conv.id);
  assert.equal(detail.messages.length, 2);
  // 会话活跃时间被刷新
  assert.ok(detail.updatedAt >= detail.createdAt);
});

test('sendMessage rejects missing conversation', async () => {
  await assert.rejects(service.sendMessage('nope', { content: 'x' }), (err) => err.code === 'CHAT_CONVERSATION_NOT_FOUND');
});

test('deleteConversation cascades messages', async () => {
  const conv = await service.createConversation({ title: 'c' });
  await service.sendMessage(conv.id, { content: 'hi' });
  await service.deleteConversation(conv.id);
  await assert.rejects(service.getConversation(conv.id), (err) => err.code === 'CHAT_CONVERSATION_NOT_FOUND');
  const { totalMessages } = await service.getStats(5);
  assert.equal(totalMessages, 0);
});

test('getStats aggregates', async () => {
  const conv = await service.createConversation({ title: 'c' });
  await service.sendMessage(conv.id, { content: 'hi' });
  const stats = await service.getStats(5);
  assert.equal(stats.totalConversations, 1);
  assert.equal(stats.totalMessages, 2);
  assert.equal(stats.recentMessages.length, 2);
});
