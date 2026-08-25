-- 迁移 0003_settings_workspace_scope.sql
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
-- 工作空间隔离：workspace_id='global' 只存 settings:workspaces / settings:activeWorkspace
-- 两个全局键（跨空间共享的注册表与当前指针），其余 settings:* 落在具体工作空间。
CREATE TABLE IF NOT EXISTS app_settings (
  workspace_id TEXT NOT NULL DEFAULT 'global',
  key          TEXT NOT NULL,
  value        TEXT NOT NULL,
  is_encrypted INTEGER NOT NULL DEFAULT 0,
  updated_at   INTEGER NOT NULL,
  PRIMARY KEY (workspace_id, key)
);

-- 索引说明：按工作空间读取全部设置（WHERE workspace_id = ? ORDER BY key）命中复合主键前缀。

-- ============================================================================
-- 既有数据迁移（手写追加）：app_settings 从 key 单主键 → (workspace_id, key) 复合主键。
-- SQLite 不支持 ALTER 改主键，故重建表并迁移数据：
--   - settings:workspaces / settings:activeWorkspace → global 作用域（跨空间共享注册表）；
--   - 其余既有设置 → 默认工作空间 'ws-default'（与前端默认工作空间一致）。
-- 索引说明：新复合主键 (workspace_id, key) 前缀命中“按工作空间读取全部设置”的查询。
-- ============================================================================
CREATE TABLE IF NOT EXISTS app_settings_new (
  workspace_id TEXT NOT NULL DEFAULT 'global',
  key          TEXT NOT NULL,
  value        TEXT NOT NULL,
  is_encrypted INTEGER NOT NULL DEFAULT 0,
  updated_at   INTEGER NOT NULL,
  PRIMARY KEY (workspace_id, key)
);

INSERT INTO app_settings_new (workspace_id, key, value, is_encrypted, updated_at)
  SELECT
    CASE WHEN key IN ('settings:workspaces', 'settings:activeWorkspace')
         THEN 'global' ELSE 'ws-default' END,
    key, value, is_encrypted, updated_at
  FROM app_settings;

DROP TABLE app_settings;
ALTER TABLE app_settings_new RENAME TO app_settings;
