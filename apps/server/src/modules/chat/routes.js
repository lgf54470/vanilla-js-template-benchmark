/**
 * chat 模块 routes —— 仅参数校验 + 调用 service。
 */

import { Hono } from 'hono';
import { ok } from '../../core/http/response.js';
import {
  readBody,
  requiredString,
  optionalPositiveInt,
  encodeCursor,
  decodeCursor,
} from '../../core/http/validate.js';

export function createChatRoutes({ service, logger }) {
  const app = new Hono();

  // 会话列表（游标分页）
  app.get('/conversations', async (c) => {
    const cursor = decodeCursor(c.req.query('cursor'));
    const limit = optionalPositiveInt(c.req.query('limit'), 'limit', { fallback: 50, max: 100 });
    const { items, nextCursor } = await service.listConversations({ cursor, limit });
    return ok(c, { items, nextCursor: nextCursor ? encodeCursor(nextCursor) : null });
  });

  // 新建会话
  app.post('/conversations', async (c) => {
    const traceId = c.get('traceId');
    const body = await readBody(c);
    const title = requiredString(body?.title, 'title', { max: 100 });
    const conv = await service.createConversation({ title }, { traceId });
    logger.info('conversation created via api', { conversationId: conv.id, traceId });
    return ok(c, conv, 201);
  });

  // 会话详情（含消息）
  app.get('/conversations/:id', async (c) => {
    return ok(c, await service.getConversation(c.req.param('id')));
  });

  // 删除会话
  app.delete('/conversations/:id', async (c) => {
    const traceId = c.get('traceId');
    const id = c.req.param('id');
    await service.deleteConversation(id, { traceId });
    logger.info('conversation deleted via api', { conversationId: id, traceId });
    return ok(c, { id });
  });

  // 发送消息（保存用户消息 + 占位 assistant 回复）
  app.post('/conversations/:id/messages', async (c) => {
    const traceId = c.get('traceId');
    const id = c.req.param('id');
    const body = await readBody(c);
    const content = requiredString(body?.content, 'content', { max: 10_000 });
    const result = await service.sendMessage(id, { content }, { traceId });
    logger.info('message sent via api', { conversationId: id, traceId });
    return ok(c, result, 201);
  });

  return app;
}
