-- 迁移 0004_hub.sql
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

-- 索引说明：全局按时间倒序排的消息查询（聊天列表/搜索兜底排序）。
CREATE INDEX IF NOT EXISTS idx_chat_messages_created_at ON chat_messages (created_at DESC, id DESC);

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
