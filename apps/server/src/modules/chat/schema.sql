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

-- 索引说明：会话列表按 pinned 置顶 + 最近活跃排序（ORDER BY pinned DESC, updated_at DESC），
-- 命中复合索引前缀 (workspace_id, updated_at)；置顶过滤可退化为该前缀索引。
CREATE INDEX IF NOT EXISTS idx_chat_convs_ws ON chat_conversations (workspace_id, updated_at);
