/**
 * hub 模块 repository —— hub 表（apihub_config / apihub_history / apihub_logs）唯一 DB 访问点。
 *
 * 工作空间隔离：所有读写按当前活跃工作空间（从全局指针 settings:activeWorkspace 解析，
 * 兜底 'ws-default'）。secrets 整块加密落库（各路由 API Key 属敏感项，AGENTS.md § 8）。
 */

/** 未设置活跃工作空间时的兜底（与前端默认工作空间一致）。 */
export const DEFAULT_WORKSPACE_ID = 'ws-default';
/** 全局作用域（settings:activeWorkspace 所在处），与 settings 模块约定一致。 */
const GLOBAL_WORKSPACE_ID = 'global';
const SETTINGS_POINTER_KEY = 'settings:activeWorkspace';

/**
 * @param {import('../../../../../packages/contracts/types/index.js').DbAdapter} db
 * @param {{ decrypt?: (payload: string) => Promise<string>|string }} [deps]
 */
export function createHubRepository(db, { decrypt } = {}) {
  return {
    /** 解析当前活跃工作空间 id（读全局指针，兜底默认工作空间）。 */
    async resolveWorkspaceId() {
      const rows = await db.query('SELECT value FROM app_settings WHERE workspace_id = ? AND key = ?', [
        GLOBAL_WORKSPACE_ID,
        SETTINGS_POINTER_KEY,
      ]);
      return (rows[0] && rows[0].value) || DEFAULT_WORKSPACE_ID;
    },

    /** 读某工作空间 hub 配置行（config 明文 + secrets 密文）；不存在返回 null。 */
    async loadConfig(ws) {
      const rows = await db.query('SELECT config, secrets FROM apihub_config WHERE workspace_id = ?', [ws]);
      return rows[0] || null;
    },

    /** 写入/更新某工作空间 hub 配置（secrets 以密文整块落库；同工作空间 upsert）。 */
    async upsertConfig(ws, configJson, secretsEncrypted, updatedAt) {
      await db.run(
        `INSERT INTO apihub_config (workspace_id, config, secrets, updated_at) VALUES (?, ?, ?, ?)
         ON CONFLICT(workspace_id) DO UPDATE SET config = excluded.config, secrets = excluded.secrets, updated_at = excluded.updated_at`,
        [ws, configJson, secretsEncrypted, updatedAt],
      );
    },

    /** 读某工作空间请求运行历史（ts 倒序，截断到 cap）。 */
    async loadHistory(ws, cap) {
      return db.query(
        'SELECT method, path, status, ts FROM apihub_history WHERE workspace_id = ? ORDER BY ts DESC LIMIT ?',
        [ws, cap],
      );
    },

    /** 整表替换某工作空间请求运行历史（删除重写，配合 saveHistory 的“整表替换”语义）。
     *  服务层已把条数截断到 HISTORY_CAP（≤50），此处走受控循环逐条插入；
     *  与参考项目一致，且避免在 repository 内拼接可变占位符（AGENTS.md 黄金法则 6）。
     */
    async replaceHistory(ws, entries) {
      await db.run('DELETE FROM apihub_history WHERE workspace_id = ?', [ws]);
      if (!entries.length) return;
      for (const e of entries) {
        await db.run(
          'INSERT INTO apihub_history (workspace_id, method, path, status, ts) VALUES (?, ?, ?, ?, ?)',
          [ws, e.method, e.path, e.status, e.ts],
        );
      }
    },

    /** 读某工作空间请求访问日志（ts 倒序，cutoff 起，限制 maxLogs）。 */
    async loadLogs(ws, cutoff, max) {
      return db.query(
        'SELECT method, path, status, ts, ip, ua, ms FROM apihub_logs WHERE workspace_id = ? AND ts >= ? ORDER BY ts DESC LIMIT ?',
        [ws, cutoff, max],
      );
    },

    /** 追加一条请求访问日志。 */
    async appendLog(ws, entry) {
      await db.run(
        'INSERT INTO apihub_logs (workspace_id, method, path, status, ts, ip, ua, ms) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
        [ws, entry.method, entry.path, entry.status, entry.ts, entry.ip, entry.ua, entry.ms],
      );
    },

    /** 清理超出保留天数 / 超出条数上限的旧日志行（保留最新 maxLogs 行）。 */
    async pruneLogs(ws, cutoff, max) {
      await db.run(
        `DELETE FROM apihub_logs
         WHERE workspace_id = ? AND (ts < ? OR id NOT IN (
           SELECT id FROM apihub_logs WHERE workspace_id = ? ORDER BY ts DESC LIMIT ?
         ))`,
        [ws, cutoff, ws, max],
      );
    },

    /** 清空某工作空间全部请求访问日志。 */
    async clearLogs(ws) {
      await db.run('DELETE FROM apihub_logs WHERE workspace_id = ?', [ws]);
    },

    /**
     * 读旧版 app_settings 惰性迁移源数据（settings:hub:*）。返回值形如
     * { config, secrets, history, logs }，键不存在为 null。
     */
    async loadLegacyHubKeys() {
      const keys = ['settings:hub:config', 'settings:hub:secrets', 'settings:hub:history', 'settings:hub:logs'];
      const out = { config: null, secrets: null, history: null, logs: null };
      for (const key of keys) {
        const rows = await db.query('SELECT value FROM app_settings WHERE workspace_id = ? AND key = ?', [
          GLOBAL_WORKSPACE_ID,
          key,
        ]);
        out[key.slice('settings:hub:'.length)] = rows[0] ? rows[0].value : null;
      }
      return out;
    },

    /** 删除旧版 app_settings hub 迁移源键（迁移完成后清理）。 */
    async deleteLegacyHubKeys() {
      const keys = ['settings:hub:config', 'settings:hub:secrets', 'settings:hub:history', 'settings:hub:logs'];
      for (const key of keys) {
        await db.query('DELETE FROM app_settings WHERE workspace_id = ? AND key = ?', [GLOBAL_WORKSPACE_ID, key]);
      }
    },
  };
}