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
