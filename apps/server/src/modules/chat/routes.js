/**
 * chat 模块 routes —— 聊天模块路由（工作空间隔离 + 流式补全代理）。
 *
 * 移植自参考项目 server/api/routes/chat.js，适配 Hono 子应用（挂载于 /api/chat）。
 *
 * GET    /state            全量状态(配置 + 密钥 + 会话列表)
 * PUT    /config           保存配置与密钥(密钥加密落库)
 * GET    /conversations    会话列表(或 ?id= 取单个含消息)
 * POST   /conversations    新建会话
 * PUT    /conversations    保存/更新会话(upsert)
 * DELETE /conversations    批量删除 { ids: [...] }
 * GET    /providers        内置供应商目录
 * POST   /models           获取供应商模型列表 { providerId }
 * POST   /balance          查询供应商余额 { providerId }
 * POST   /mcp/tools        拉取 MCP 服务器工具列表 { url, protocol }
 * POST   /stream           流式补全(SSE,统一事件格式)
 *
 * 除 stream 外均走 ok() 统一 JSON 契约；stream 直接写 text/event-stream（Hono streamSSE）。
 */

import { Hono } from 'hono';
import { streamSSE } from 'hono/streaming';
import { ok, fail } from '../../core/http/response.js';
import { readBody } from '../../core/http/validate.js';

export function createChatRoutes({ service, logger }) {
  const app = new Hono();

  /** 全量状态（配置 + 密钥 + 会话列表）。 */
  app.get('/state', async (c) => {
    try {
      const { config, secrets } = await service.loadAll();
      const conversations = await service.listConversations();
      return ok(c, { config, secrets, conversations });
    } catch (e) {
      return fail(c, 500, 'INTERNAL_ERROR', String((e && e.message) || e), c.get('traceId'));
    }
  });

  /** 保存配置与密钥。 */
  app.put('/config', async (c) => {
    let body;
    try {
      body = await readBody(c);
    } catch (e) {
      return fail(c, 400, 'BAD_JSON', '请求体不是合法 JSON', c.get('traceId'));
    }
    try {
      const saved = await service.saveAll(body || {});
      logger.info('chat config saved via api', { traceId: c.get('traceId') });
      return ok(c, { config: saved.config, secrets: saved.secrets });
    } catch (e) {
      return fail(c, 400, 'BAD_CONFIG', String((e && e.message) || e), c.get('traceId'));
    }
  });

  /** 会话列表（或 ?id= 取单个含消息）。 */
  app.get('/conversations', async (c) => {
    try {
      const id = c.req.query('id') || '';
      if (id) {
        const conv = await service.getConversation(id);
        return ok(c, { conversation: conv });
      }
      const conversations = await service.listConversations();
      return ok(c, { conversations });
    } catch (e) {
      return fail(c, 500, 'INTERNAL_ERROR', String((e && e.message) || e), c.get('traceId'));
    }
  });

  /** 新建会话。 */
  app.post('/conversations', async (c) => {
    let body;
    try {
      body = await readBody(c);
    } catch (e) {
      return fail(c, 400, 'BAD_JSON', '请求体不是合法 JSON', c.get('traceId'));
    }
    try {
      const conv = await service.upsertConversation(body && body.conversation);
      return ok(c, { conversation: conv });
    } catch (e) {
      return fail(c, 400, 'BAD_CONVERSATION', String((e && e.message) || e), c.get('traceId'));
    }
  });

  /** 保存/更新会话。 */
  app.put('/conversations', async (c) => {
    let body;
    try {
      body = await readBody(c);
    } catch (e) {
      return fail(c, 400, 'BAD_JSON', '请求体不是合法 JSON', c.get('traceId'));
    }
    try {
      const conv = await service.upsertConversation(body && body.conversation);
      return ok(c, { conversation: conv });
    } catch (e) {
      return fail(c, 400, 'BAD_CONVERSATION', String((e && e.message) || e), c.get('traceId'));
    }
  });

  /** 批量删除会话。 */
  app.delete('/conversations', async (c) => {
    let body;
    try {
      body = await readBody(c);
    } catch (e) {
      return fail(c, 400, 'BAD_JSON', '请求体不是合法 JSON', c.get('traceId'));
    }
    try {
      const result = await service.deleteConversations(body && body.ids);
      logger.info('conversations deleted via api', { removed: result.removed, traceId: c.get('traceId') });
      return ok(c, { ok: true, removed: result.removed });
    } catch (e) {
      return fail(c, 400, 'BAD_REQUEST', String((e && e.message) || e), c.get('traceId'));
    }
  });

  /** 内置供应商目录。 */
  app.get('/providers', async (c) => {
    try {
      const catalog = service.listCatalog();
      return ok(c, { providers: catalog });
    } catch (e) {
      return fail(c, 500, 'INTERNAL_ERROR', String((e && e.message) || e), c.get('traceId'));
    }
  });

  /** 获取供应商模型列表。 */
  app.post('/models', async (c) => {
    let body;
    try {
      body = await readBody(c);
    } catch (e) {
      return fail(c, 400, 'BAD_JSON', '请求体不是合法 JSON', c.get('traceId'));
    }
    try {
      const { secrets } = await service.loadAll();
      const providerId = body && body.providerId;
      const apiKey =
        body && typeof body.apiKey === 'string'
          ? body.apiKey
          : (secrets.providerKeys && secrets.providerKeys[providerId]) || '';
      const result = await service.listModels(providerId, apiKey);
      return ok(c, { models: result.models });
    } catch (e) {
      return fail(c, 400, 'MODELS_FAILED', String((e && e.message) || e), c.get('traceId'));
    }
  });

  /** 查询供应商余额。 */
  app.post('/balance', async (c) => {
    let body;
    try {
      body = await readBody(c);
    } catch (e) {
      return fail(c, 400, 'BAD_JSON', '请求体不是合法 JSON', c.get('traceId'));
    }
    try {
      const { secrets } = await service.loadAll();
      const providerId = body && body.providerId;
      const apiKey =
        body && typeof body.apiKey === 'string'
          ? body.apiKey
          : (secrets.providerKeys && secrets.providerKeys[providerId]) || '';
      const result = await service.checkBalance(providerId, apiKey);
      return ok(c, result);
    } catch (e) {
      return fail(c, 400, 'BALANCE_FAILED', String((e && e.message) || e), c.get('traceId'));
    }
  });

  /** 拉取 MCP 服务器工具列表。 */
  app.post('/mcp/tools', async (c) => {
    let body;
    try {
      body = await readBody(c);
    } catch (e) {
      return fail(c, 400, 'BAD_JSON', '请求体不是合法 JSON', c.get('traceId'));
    }
    try {
      const result = await service.listMcpTools(body || {});
      return ok(c, result);
    } catch (e) {
      return fail(c, 400, 'MCP_FAILED', String((e && e.message) || e), c.get('traceId'));
    }
  });

  /**
   * 流式补全(SSE)。统一事件格式（每行 data: <json>），与参考项目一致：
   * {type:'start'} {type:'delta',text} {type:'thinking',text}
   * {type:'tool_start'|'tool_arg'|'tool_end'|'tool_result'}
   * {type:'done',finishReason,usage} {type:'error',message}
   *
   * 客户端断开（stream.aborted）→ abort 上游 fetch，避免泄漏连接（黄金法则 13 之外
   * 的常规资源约束：长连接必须可中止）。
   */
  app.post('/stream', async (c) => {
    let body;
    try {
      body = await readBody(c);
    } catch (e) {
      return fail(c, 400, 'BAD_JSON', '请求体不是合法 JSON', c.get('traceId'));
    }
    return streamSSE(c, async (stream) => {
      const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
      let aborted = false;
      stream.onAbort(() => {
        aborted = true;
        if (controller) controller.abort();
      });
      // streamChat 的 onEvent 是“发射后不管”（参考项目 res.write 同步），而 Hono 的
      // writeSSE 是异步写。用写链串行化，保证流结束前全部落盘；失败视为客户端断开。
      let writeChain = Promise.resolve();
      const send = (obj) => {
        writeChain = writeChain.then(() => stream.writeSSE({ data: JSON.stringify(obj) }));
        return writeChain.catch(() => {
          aborted = true;
          if (controller) controller.abort();
        });
      };
      try {
        await service.streamChat(body || {}, {
          signal: controller ? controller.signal : null,
          isAborted: () => aborted || (controller ? controller.signal.aborted : false),
          onEvent: send,
        });
      } catch (e) {
        await send({ type: 'error', message: String((e && e.message) || e) });
      }
      // 等写链排空，避免流结束时仍有未 flush 的事件（Hono writeSSE 异步）
      await writeChain.catch(() => {});
    });
  });

  return app;
}
