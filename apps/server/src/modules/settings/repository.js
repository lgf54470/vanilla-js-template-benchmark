/**
 * settings 模块 repository —— 唯一可访问 app_settings 表的文件（按工作空间分片）。
 *
 * 加密约定（AGENTS.md § 8 / ARCHITECTURE.md § 6.3）：
 * 敏感 key（见 contracts ENCRYPTED_SETTING_KEYS）写入前统一调用 core/crypto.encryptField，
 * 读取后统一 decryptField；本模块之外禁止出现零散的加解密调用。
 *
 * 表结构：app_settings(workspace_id, key, value, is_encrypted, updated_at)，
 * 复合主键 (workspace_id, key)。'global' 作用域只存工作空间注册表与当前指针。
 */

import { encryptField, decryptField } from '../../core/crypto/index.js';

/**
 * @param {import('../../../../../packages/contracts/types/index.js').DbAdapter} db
 * @param {{ crypto?: { encryptField: Function; decryptField: Function } }} [opts]
 *   注入与 env 绑定的加解密工具（默认读 process.env）
 */
export function createSettingsRepository(db, { crypto } = {}) {
  const enc = crypto?.encryptField ?? encryptField;
  const dec = crypto?.decryptField ?? decryptField;

  return {
    /** 读取一行（按工作空间）；不存在返回 null。 */
    async get(workspace, key) {
      const rows = await db.query(
        'SELECT workspace_id, key, value, is_encrypted, updated_at FROM app_settings WHERE workspace_id = ? AND key = ?',
        [workspace, key],
      );
      return rows[0] ?? null;
    },

    /** 读取某工作空间全部行（按 key 排序）。 */
    async getAll(workspace) {
      return db.query(
        'SELECT workspace_id, key, value, is_encrypted, updated_at FROM app_settings WHERE workspace_id = ? ORDER BY key',
        [workspace],
      );
    },

    /** 读取全局作用域（工作空间注册表 + 当前指针）。 */
    async getGlobal() {
      return db.query(
        "SELECT workspace_id, key, value, is_encrypted, updated_at FROM app_settings WHERE workspace_id = 'global' ORDER BY key",
      );
    },

    /** 读取全局指针（settings:activeWorkspace 的 value）；未设置返回 null。 */
    async getActiveWorkspace() {
      const rows = await db.query(
        "SELECT value FROM app_settings WHERE workspace_id = 'global' AND key = 'settings:activeWorkspace'",
      );
      return rows[0]?.value ?? null;
    },

    /**
     * 写入（UPSERT，按工作空间 + key）。isEncrypted 为 true 时加密存储。
     * @returns {Promise<{ workspace: string; key: string; isEncrypted: boolean; updatedAt: number }>}
     */
    async set(workspace, key, rawValue, { isEncrypted = false } = {}) {
      const stored = isEncrypted ? await enc(rawValue) : rawValue;
      const updatedAt = Date.now();
      await db.run(
        `INSERT INTO app_settings (workspace_id, key, value, is_encrypted, updated_at) VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(workspace_id, key) DO UPDATE SET value = excluded.value, is_encrypted = excluded.is_encrypted, updated_at = excluded.updated_at`,
        [workspace, key, stored, isEncrypted ? 1 : 0, updatedAt],
      );
      return { workspace, key, isEncrypted, updatedAt };
    },

    /** 批量删除某工作空间的指定 key（返回删除行数）。 */
    async deleteMany(workspace, keys) {
      if (!keys.length) return 0;
      // 固定块大小 IN（50/块 + 空串填充），SQL 形状恒定命中 prepared statement 缓存
      const CHUNK = 50;
      let changes = 0;
      for (let i = 0; i < keys.length; i += CHUNK) {
        const chunk = keys.slice(i, i + CHUNK);
        while (chunk.length < CHUNK) chunk.push('');
        // 拼接固定形状 IN 子句（形状恒定命中 prepared statement 缓存，与 notes queryInChunks 同法）
        const placeholders = chunk.map(() => '?').join(', ');
        const result = await db.run(
          'DELETE FROM app_settings WHERE workspace_id = ? AND key IN (' + placeholders + ')',
          [workspace, ...chunk],
        );
        changes += result.changes ?? 0;
      }
      return changes;
    },

    /** 解密一行（is_encrypted 标记时）。失败抛错（由上层记录日志）。 */
    async reveal(row) {
      if (!row) return null;
      const value = row.is_encrypted ? await dec(row.value) : row.value;
      return { ...row, value };
    },
  };
}
