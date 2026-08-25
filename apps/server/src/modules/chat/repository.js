/**
 * chat 模块 repository —— 唯一可调用 core/adapters/db 的文件。
 */

const CONV_COLUMNS = 'id, title, created_at, updated_at';
const MSG_COLUMNS = 'id, conversation_id, role, content, created_at';

export function createChatRepository(db) {
  /** 生成 `?, ?, ...` 占位串（仅用于 IN 子句）。 */
  function placeholders(n) {
    return new Array(n).fill('?').join(', ');
  }
  /**
   * 事务：把事务适配器（tx）包装成同接口 repository 传给回调（详见 notes/repository.js）。
   * @template T
   * @param {(tx: ReturnType<typeof createChatRepository>) => Promise<T>} fn
   */
  function transaction(fn) {
    return db.transaction((txDb) => fn(createChatRepository(txDb)));
  }

  return {
    transaction,

    /**
     * 会话列表（含消息数、最后一条消息预览），按最近活跃排序，游标分页。
     * cursor 为 [updatedAt, id] 复合键（路由层已解码）。多取一条判断是否有下一页。
     *
     * 避免旧实现“每行 3 个相关子查询”的 N+1 式开销：
     * 只对本页会话（≤ limit+1 条）做 2 次批量查询——
     * COUNT 分组统计 + ROW_NUMBER 窗口函数取每条会话的最新消息。
     */
    async listConversations({ cursor = null, limit = 50 } = {}) {
      const where = [];
      const params = [];
      if (cursor) {
        where.push('(c.updated_at < ? OR (c.updated_at = ? AND c.id < ?))');
        params.push(cursor[0], cursor[0], cursor[1]);
      }
      let sql = 'SELECT c.id, c.title, c.created_at, c.updated_at FROM chat_conversations c';
      if (where.length > 0) sql += ' WHERE ' + where.join(' AND ');
      sql += ' ORDER BY c.updated_at DESC, c.id DESC LIMIT ?';
      params.push(limit + 1);
      const rows = await db.query(sql, params);
      if (rows.length === 0) return [];

      const page = rows.slice(0, limit);
      const ids = page.map((r) => r.id);
      const ph = placeholders(ids.length);
      const [counts, lastMsgs] = await Promise.all([
        db.query(
          'SELECT conversation_id, COUNT(*) AS n FROM chat_messages ' +
            'WHERE conversation_id IN (' + ph + ') GROUP BY conversation_id',
          ids,
        ),
        db.query(
          'SELECT conversation_id, content, role FROM (' +
            'SELECT m.conversation_id, m.content, m.role, ' +
            'ROW_NUMBER() OVER (PARTITION BY m.conversation_id ORDER BY m.created_at DESC, m.id DESC) AS rn ' +
            'FROM chat_messages m WHERE m.conversation_id IN (' + ph + ')' +
          ') WHERE rn = 1',
          ids,
        ),
      ]);
      const countMap = new Map(counts.map((r) => [r.conversation_id, Number(r.n)]));
      const lastMap = new Map(lastMsgs.map((r) => [r.conversation_id, r]));
      return rows.map((r) => ({
        id: r.id,
        title: r.title,
        created_at: Number(r.created_at),
        updated_at: Number(r.updated_at),
        message_count: countMap.get(r.id) ?? 0,
        last_message: lastMap.get(r.id)?.content ?? null,
        last_role: lastMap.get(r.id)?.role ?? null,
      }));
    },

    /** 单个会话；不存在返回 null。 */
    async getConversation(id) {
      const rows = await db.query('SELECT ' + CONV_COLUMNS + ' FROM chat_conversations WHERE id = ?', [id]);
      return rows[0] ?? null;
    },

    async createConversation({ id, title, createdAt, updatedAt }) {
      await db.run(
        'INSERT INTO chat_conversations (id, title, created_at, updated_at) VALUES (?, ?, ?, ?)',
        [id, title, createdAt, updatedAt],
      );
      return { id, title, created_at: createdAt, updated_at: updatedAt };
    },

    async touchConversation(id, updatedAt) {
      await db.run('UPDATE chat_conversations SET updated_at = ? WHERE id = ?', [updatedAt, id]);
    },

    /** 返回是否删除了行（供 service 判断 404，免先读后写）。 */
    async deleteConversation(id) {
      // 消息经 ON DELETE CASCADE 清除
      const result = await db.run('DELETE FROM chat_conversations WHERE id = ?', [id]);
      return result.changes > 0;
    },

    /** 某会话全部消息（时间升序）。 */
    async listMessages(conversationId) {
      const rows = await db.query(
        'SELECT ' + MSG_COLUMNS + ' FROM chat_messages WHERE conversation_id = ? ORDER BY created_at ASC, id ASC',
        [conversationId],
      );
      return rows.map((r) => ({
        id: r.id,
        conversationId: r.conversation_id,
        role: r.role,
        content: r.content,
        createdAt: Number(r.created_at),
      }));
    },

    async createMessage({ id, conversationId, role, content, createdAt }) {
      await db.run(
        'INSERT INTO chat_messages (id, conversation_id, role, content, created_at) VALUES (?, ?, ?, ?, ?)',
        [id, conversationId, role, content, createdAt],
      );
      return { id, conversationId, role, content, createdAt };
    },

    // ---------- 统计（public-api 用） ----------

    async countConversations() {
      const rows = await db.query('SELECT COUNT(*) AS n FROM chat_conversations');
      return Number(rows[0]?.n ?? 0);
    },

    async countMessages() {
      const rows = await db.query('SELECT COUNT(*) AS n FROM chat_messages');
      return Number(rows[0]?.n ?? 0);
    },

    async recentMessages(limit) {
      const rows = await db.query(
        'SELECT ' + MSG_COLUMNS + ' FROM chat_messages ORDER BY created_at DESC, id DESC LIMIT ?',
        [limit],
      );
      return rows.map((r) => ({
        id: r.id,
        conversationId: r.conversation_id,
        role: r.role,
        content: r.content,
        createdAt: Number(r.created_at),
      }));
    },
  };
}
