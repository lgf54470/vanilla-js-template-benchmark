-- chat 模块表结构（ARCHITECTURE.md § 6.3 命名规范）
-- 模板的对话模块不含 LLM 接入：assistant 消息为占位自动回复（见 service.js 注释）。

CREATE TABLE IF NOT EXISTS chat_conversations (
  id         TEXT PRIMARY KEY,
  title      TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

-- 索引说明：会话列表按最近活跃排序 + 游标分页（ORDER BY updated_at DESC, id DESC）。
CREATE INDEX IF NOT EXISTS idx_chat_conversations_updated_at ON chat_conversations (updated_at DESC, id DESC);

CREATE TABLE IF NOT EXISTS chat_messages (
  id              TEXT PRIMARY KEY,
  conversation_id TEXT NOT NULL REFERENCES chat_conversations(id) ON DELETE CASCADE,
  role            TEXT NOT NULL CHECK (role IN ('user', 'assistant', 'system')),
  content         TEXT NOT NULL,
  created_at      INTEGER NOT NULL
);

-- 索引说明：读取某会话全部消息（按时间升序），及“最近活跃会话”子查询。
CREATE INDEX IF NOT EXISTS idx_chat_messages_conversation_created
  ON chat_messages (conversation_id, created_at);

-- 索引说明：最近消息统计（dashboard recentMessages 按 created_at DESC 全局排序）。
CREATE INDEX IF NOT EXISTS idx_chat_messages_created_at ON chat_messages (created_at DESC, id DESC);
