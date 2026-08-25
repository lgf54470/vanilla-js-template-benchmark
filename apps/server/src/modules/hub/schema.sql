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