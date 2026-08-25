/**
 * chat 模块 service —— 业务逻辑（不直接碰 db）。
 *
 * 模板说明：本模块是“对话骨架”，未接入真实 LLM。
 * 发送消息时除保存用户消息外，还会生成一条占位 assistant 自动回复，
 * 使前端交互闭环可演示；接入真实模型时只需替换 replyFor()。
 */

import { AppError } from '../../core/http/errors.js';

function validateTitle(title) {
  if (typeof title !== 'string' || title.trim().length === 0 || title.trim().length > 100) {
    throw new AppError('VALIDATION_ERROR', { status: 400, details: { title: 'required, max 100 chars' } });
  }
}

function validateContent(content) {
  if (typeof content !== 'string' || content.trim().length === 0 || content.length > 10_000) {
    throw new AppError('VALIDATION_ERROR', { status: 400, details: { content: 'required, max 10000 chars' } });
  }
}

/** 占位自动回复（接入真实模型时替换此处）。 */
function replyFor(userContent) {
  return `[模板占位回复] 已收到你的消息：「${userContent.slice(0, 60)}」。接入真实模型后，这里将返回模型回答。`;
}

export function createChatService({ repository, logger }) {
  return {
    /** 游标分页会话列表。cursor 为路由层解码后的 [updatedAt, id] 数组或 null。 */
    async listConversations({ cursor = null, limit = 50 } = {}) {
      const rows = await repository.listConversations({ cursor, limit });
      const hasMore = rows.length > limit;
      const items = (hasMore ? rows.slice(0, limit) : rows).map((r) => ({
        id: r.id,
        title: r.title,
        createdAt: Number(r.created_at),
        updatedAt: Number(r.updated_at),
        messageCount: Number(r.message_count),
        lastMessage: r.last_message,
        lastRole: r.last_role,
      }));
      const last = items[items.length - 1];
      const nextCursor = hasMore && last ? [last.updatedAt, last.id] : null;
      return { items, nextCursor };
    },

    async createConversation({ title }, { traceId } = {}) {
      validateTitle(title);
      const now = Date.now();
      const id = crypto.randomUUID();
      await repository.createConversation({ id, title, createdAt: now, updatedAt: now });
      logger.info('conversation created', { conversationId: id, traceId });
      return { id, title, createdAt: now, updatedAt: now, messageCount: 0, lastMessage: null, lastRole: null };
    },

    /** 会话详情 + 全部消息；不存在抛 404。 */
    async getConversation(id) {
      const conv = await repository.getConversation(id);
      if (!conv) throw new AppError('CHAT_CONVERSATION_NOT_FOUND', { status: 404 });
      const messages = await repository.listMessages(id);
      return {
        id: conv.id,
        title: conv.title,
        createdAt: Number(conv.created_at),
        updatedAt: Number(conv.updated_at),
        messages,
      };
    },

    /** 删除会话；不存在抛 404（用 DELETE 影响行数判断，免先读后写）。 */
    async deleteConversation(id, { traceId } = {}) {
      const deleted = await repository.deleteConversation(id);
      if (!deleted) throw new AppError('CHAT_CONVERSATION_NOT_FOUND', { status: 404 });
      logger.info('conversation deleted', { conversationId: id, traceId });
      return { id };
    },

    /**
     * 发送消息：保存用户消息 + 生成占位 assistant 回复 + 刷新会话活跃时间（事务）。
     * @returns {Promise<{ userMessage: object; assistantMessage: object }>}
     */
    async sendMessage(conversationId, { content }, { traceId } = {}) {
      validateContent(content);
      const conv = await repository.getConversation(conversationId);
      if (!conv) throw new AppError('CHAT_CONVERSATION_NOT_FOUND', { status: 404 });
      const now = Date.now();
      let userMessage;
      let assistantMessage;
      await repository.transaction(async (tx) => {
        userMessage = await tx.createMessage({
          id: crypto.randomUUID(),
          conversationId,
          role: 'user',
          content,
          createdAt: now,
        });
        assistantMessage = await tx.createMessage({
          id: crypto.randomUUID(),
          conversationId,
          role: 'assistant',
          content: replyFor(content),
          createdAt: now + 1,
        });
        await tx.touchConversation(conversationId, now);
      });
      logger.info('message sent', { conversationId, traceId });
      return { userMessage, assistantMessage };
    },

    // ---------- 统计（public-api 用） ----------

    async getStats(limit = 5) {
      const [totalConversations, totalMessages, recentMessages] = await Promise.all([
        repository.countConversations(),
        repository.countMessages(),
        repository.recentMessages(limit),
      ]);
      return { totalConversations, totalMessages, recentMessages };
    },
  };
}
