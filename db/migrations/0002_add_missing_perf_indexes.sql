-- 迁移 0002_add_missing_perf_indexes.sql
-- 由 scripts/generate-migration.mjs 生成，请勿手改编号；表结构真源在 modules/<id>/schema.sql

-- ============================================================================
-- 模块：chat（来源 apps/server/src/modules/chat/schema.sql）
-- ============================================================================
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

-- ============================================================================
-- 模块：notes（来源 apps/server/src/modules/notes/schema.sql）
-- ============================================================================
-- notes 模块表结构（ARCHITECTURE.md § 6.3 命名规范：[module]_[entity]）
-- id 由应用层生成（crypto.randomUUID），时间戳为 epoch 毫秒 INTEGER。

CREATE TABLE IF NOT EXISTS notes_data (
  id         TEXT PRIMARY KEY,
  title      TEXT NOT NULL,
  content    TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

-- 索引说明：支撑笔记列表游标分页（WHERE created_at < ? OR (created_at = ? AND id < ?)
-- ORDER BY created_at DESC, id DESC），O(log n)，替代 OFFSET 分页的全表扫描。
CREATE INDEX IF NOT EXISTS idx_notes_data_created_at ON notes_data (created_at DESC, id DESC);

CREATE TABLE IF NOT EXISTS notes_tags (
  id         TEXT PRIMARY KEY,
  name       TEXT NOT NULL UNIQUE,
  created_at INTEGER NOT NULL
);

-- 关联表：[module]_[entityA]_[entityB]
CREATE TABLE IF NOT EXISTS notes_data_tags (
  note_id TEXT NOT NULL REFERENCES notes_data(id) ON DELETE CASCADE,
  tag_id  TEXT NOT NULL REFERENCES notes_tags(id) ON DELETE CASCADE,
  PRIMARY KEY (note_id, tag_id)
);

-- 索引说明：支撑“按标签筛选笔记”的 EXISTS 半连接（WHERE tag_id = ?）。
CREATE INDEX IF NOT EXISTS idx_notes_data_tags_tag_id ON notes_data_tags (tag_id);

-- 索引说明：标签列表游标分页（ORDER BY created_at DESC, id DESC），避免全表排序。
CREATE INDEX IF NOT EXISTS idx_notes_tags_created_at ON notes_tags (created_at DESC, id DESC);

-- ============================================================================
-- 模块：settings（来源 apps/server/src/modules/settings/schema.sql）
-- ============================================================================
-- settings 模块表结构（全局配置 KV 表，ARCHITECTURE.md § 6.3 命名规范）
-- 本表由 settings 模块独占读写；其他模块需要配置数据时经 settings/public-api.js。
CREATE TABLE IF NOT EXISTS app_settings (
  key          TEXT PRIMARY KEY,
  value        TEXT NOT NULL,
  is_encrypted INTEGER NOT NULL DEFAULT 0,
  updated_at   INTEGER NOT NULL
);

-- ============================================================================
-- 索引结构调整（对已应用 0001 的库生效）
-- 0001 中 idx_chat_conversations_updated_at 为单列索引，无法命中游标分页的
-- (updated_at DESC, id DESC) 排序；此处先 DROP 旧索引再重建为复合索引。
-- 全新安装时本段等价于幂等重建，无副作用。
-- ============================================================================
DROP INDEX IF EXISTS idx_chat_conversations_updated_at;
CREATE INDEX IF NOT EXISTS idx_chat_conversations_updated_at ON chat_conversations (updated_at DESC, id DESC);
