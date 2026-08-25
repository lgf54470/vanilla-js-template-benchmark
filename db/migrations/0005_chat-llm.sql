-- 迁移 0005_chat-llm.sql
-- 由 scripts/generate-migration.mjs 生成，请勿手改编号；表结构真源在 modules/<id>/schema.sql

-- ============================================================================
-- 模块：chat（来源 apps/server/src/modules/chat/schema.sql）
-- ============================================================================
-- chat 模块表结构（ARCHITECTURE.md § 6.3 命名规范：[module]_[entity]）
-- 移植自参考项目 server/db/schema.js（chats 完整 LLM 聊天工作台）。
-- 工作空间隔离：chat_config 每工作空间一行；chat_conversations 按 workspace_id 分片。
-- 加密约定（AGENTS.md § 8）：config 明文 / secrets（供应商 API Key、MCP Key、搜索 Key）加密落库。

-- 聊天配置表：每个工作空间一行，config 明文 / secrets 加密落库；
-- 复用 app_settings 的活跃工作空间指针（settings:activeWorkspace）决定落到哪个工作空间。
-- MCP 服务器列表与设置页共享全局 app_settings llm:mcp（参考项目语义），本表只存分组/标签/提示词等模块级配置。
CREATE TABLE IF NOT EXISTS chat_config (
  workspace_id TEXT PRIMARY KEY,
  config       TEXT NOT NULL,
  secrets      TEXT NOT NULL,
  updated_at   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

-- 聊天会话表：一行一个会话，消息以 JSON 数组内嵌（messages 列），按工作空间隔离。
-- 时间戳为 ISO-8601 文本（与参考项目一致，前端 new Date(iso) 直接解析）。
CREATE TABLE IF NOT EXISTS chat_conversations (
  id           TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  title        TEXT NOT NULL,
  group_id     TEXT NOT NULL DEFAULT '',
  tag_ids      TEXT NOT NULL DEFAULT '[]',
  favorite     INTEGER NOT NULL DEFAULT 0,
  pinned       INTEGER NOT NULL DEFAULT 0,
  archived     INTEGER NOT NULL DEFAULT 0,
  provider     TEXT NOT NULL DEFAULT '',
  model        TEXT NOT NULL DEFAULT '',
  prompt_id    TEXT NOT NULL DEFAULT '',
  params       TEXT NOT NULL DEFAULT '{}',
  messages     TEXT NOT NULL DEFAULT '[]',
  created_at   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

-- 索引 idx_chat_convs_ws 见文末手写迁移块（旧表无 workspace_id 列，须先重建表再建索引）。

-- ============================================================================
-- 模块：hub（来源 apps/server/src/modules/hub/schema.sql）
-- ============================================================================
-- hub（API Hub）模块表结构（ARCHITECTURE.md § 6.3 命名规范：[module]_[entity]）
-- 工作空间隔离：每个工作空间一行 config / 每条独立 history / 每条独立 logs。
-- 加密约定（AGENTS.md § 8）：config 明文 / secrets（各路由 API Key，含 secret → 敏感键）加密落库。

-- API Hub 配置表：每个工作空间一行，config 明文 / secrets 加密落库；
-- 复用 app_settings 的活跃工作空间指针（settings:activeWorkspace）决定落到哪个工作空间。
CREATE TABLE IF NOT EXISTS apihub_config (
  workspace_id TEXT PRIMARY KEY,
  config       TEXT NOT NULL,
  secrets      TEXT NOT NULL,
  updated_at   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

-- API Hub 请求运行历史（工作空间隔离，条数上限由 service 控制）。
CREATE TABLE IF NOT EXISTS apihub_history (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  workspace_id TEXT NOT NULL,
  method       TEXT NOT NULL,
  path         TEXT NOT NULL,
  status       INTEGER NOT NULL,
  ts           INTEGER NOT NULL
);

-- 索引说明：按工作空间读取历史（ORDER BY ts DESC LIMIT n）命中复合索引前缀。
CREATE INDEX IF NOT EXISTS idx_apihub_history_ws ON apihub_history (workspace_id, ts);

-- API Hub 请求访问日志（工作空间隔离，受条数上限 / 保留天数驱动，service 清理旧行）。
CREATE TABLE IF NOT EXISTS apihub_logs (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  workspace_id TEXT NOT NULL,
  method       TEXT NOT NULL,
  path         TEXT NOT NULL,
  status       INTEGER NOT NULL,
  ts           INTEGER NOT NULL,
  ip           TEXT,
  ua           TEXT,
  ms           INTEGER
);

-- 索引说明：按工作空间读/删日志（WHERE workspace_id = ? AND ts >= ? ORDER BY ts DESC LIMIT n），
-- 以及“清理超出上限的旧行”子查询，均命中复合索引前缀。
CREATE INDEX IF NOT EXISTS idx_apihub_logs_ws ON apihub_logs (workspace_id, ts);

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
-- 本表由 settings 模块独占读写；鉴权读取设置直接经 settings service（app.js 组合根装配）。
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
-- 既有数据迁移（手写追加）：chat 表从“占位模板结构”重建为“参考项目 chats 结构”。
-- ============================================================================
-- 旧结构（0001/0003/0004 已建）：
--   chat_conversations(id, title, created_at INTEGER, updated_at INTEGER)
--   chat_messages(id, conversation_id, role, content, created_at INTEGER)
-- 新结构：chat_conversations 增加 workspace_id/group_id/tag_ids/favorite/pinned/archived/
--   provider/model/prompt_id/params/messages，时间戳改为 ISO-8601 文本，消息 JSON 内嵌，
--   不再有 chat_messages 表。SQLite 不支持 ALTER 改列，故沿用 0003 app_settings 先例：
--   改名旧表 → 建新表 → 迁移数据 → 删旧表。
-- 旧占位会话（模板假数据）一并保留：标题/时间迁入，消息按 {id,role,content,createdAt} 嵌入。

-- 1. 旧表改名（新库此表为上方 IF NOT EXISTS 新建的空表，同样走改名，行为一致）
ALTER TABLE chat_conversations RENAME TO chat_conversations_legacy;

-- 2. 建新表（与上方 schema 段一致；此处不能用 IF NOT EXISTS——legacy 已被改名腾出名字）
CREATE TABLE chat_conversations (
  id           TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  title        TEXT NOT NULL,
  group_id     TEXT NOT NULL DEFAULT '',
  tag_ids      TEXT NOT NULL DEFAULT '[]',
  favorite     INTEGER NOT NULL DEFAULT 0,
  pinned       INTEGER NOT NULL DEFAULT 0,
  archived     INTEGER NOT NULL DEFAULT 0,
  provider     TEXT NOT NULL DEFAULT '',
  model        TEXT NOT NULL DEFAULT '',
  prompt_id    TEXT NOT NULL DEFAULT '',
  params       TEXT NOT NULL DEFAULT '{}',
  messages     TEXT NOT NULL DEFAULT '[]',
  created_at   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

-- 3. 迁移数据：旧 INTEGER 毫秒时间戳 → ISO-8601 文本；消息从 chat_messages 聚合为 JSON 内嵌
INSERT INTO chat_conversations (id, workspace_id, title, messages, created_at, updated_at)
SELECT
  c.id,
  'ws-default',
  c.title,
  COALESCE((
    SELECT json_group_array(json_object(
      'id', m.id,
      'role', m.role,
      'content', m.content,
      'createdAt', strftime('%Y-%m-%dT%H:%M:%fZ', m.created_at / 1000, 'unixepoch')
    ))
    FROM chat_messages m
    WHERE m.conversation_id = c.id
  ), '[]'),
  strftime('%Y-%m-%dT%H:%M:%fZ', c.created_at / 1000, 'unixepoch'),
  strftime('%Y-%m-%dT%H:%M:%fZ', c.updated_at / 1000, 'unixepoch')
FROM chat_conversations_legacy c;

-- 4. 删旧表（chat_messages 在旧库存在，新库从未建立）
DROP TABLE IF EXISTS chat_messages;
DROP TABLE chat_conversations_legacy;

-- 5. 会话列表按 pinned 置顶 + 最近活跃排序（ORDER BY pinned DESC, updated_at DESC），
--    命中复合索引前缀 (workspace_id, updated_at)；置顶过滤可退化为该前缀索引。
CREATE INDEX IF NOT EXISTS idx_chat_convs_ws ON chat_conversations (workspace_id, updated_at);
