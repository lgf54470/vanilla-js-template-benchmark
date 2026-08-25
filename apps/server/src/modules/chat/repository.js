/**
 * chat 模块 repository —— chat_config / chat_conversations / app_settings(llm:*) 唯一 DB 访问点。
 *
 * 工作空间隔离：config 与会话按当前活跃工作空间（从全局指针 settings:activeWorkspace 解析，
 * 兜底 'ws-default'）；llm:* 全局设置键（供应商目录 / MCP / 默认参数 / API Key）按参考项目
 * scope.js 语义固定在 global 作用域（isGlobalSettingsKey 含 llm: 前缀）。
 *
 * 加密约定（AGENTS.md § 8）：chat_config.secrets 整块加密落库；app_settings llm:* 中
 * 敏感键（llm:apikeys 等）以 is_encrypted=1 存储，读取时按标记解密。
 */

/** 未设置活跃工作空间时的兜底（与前端默认工作空间一致）。 */
export const DEFAULT_WORKSPACE_ID = 'ws-default';
/** 全局作用域（settings:activeWorkspace 与 llm:* 所在处），与 settings 模块约定一致。 */
const GLOBAL_WORKSPACE_ID = 'global';
const SETTINGS_POINTER_KEY = 'settings:activeWorkspace';

/**
 * @param {import('../../../../../packages/contracts/types/index.js').DbAdapter} db
 * @param {{ decrypt?: (payload: string) => Promise<string>|string }} [deps]
 */
export function createChatRepository(db, { decrypt } = {}) {
  const dec = decrypt || ((payload) => payload);

  return {
    /** 解析当前活跃工作空间 id（读全局指针，兜底默认工作空间）。 */
    async resolveWorkspaceId() {
      const rows = await db.query('SELECT value FROM app_settings WHERE workspace_id = ? AND key = ?', [
        GLOBAL_WORKSPACE_ID,
        SETTINGS_POINTER_KEY,
      ]);
      return (rows[0] && rows[0].value) || DEFAULT_WORKSPACE_ID;
    },

    /** 读某工作空间 chat_config 行（config 明文 + secrets 密文）；不存在返回 null。 */
    async loadConfig(ws) {
      const rows = await db.query('SELECT config, secrets FROM chat_config WHERE workspace_id = ?', [ws]);
      return rows[0] || null;
    },

    /** 写入/更新某工作空间 chat_config（secrets 以密文整块落库；同工作空间 upsert）。 */
    async upsertConfig(ws, configJson, secretsEncrypted, updatedAt) {
      await db.run(
        `INSERT INTO chat_config (workspace_id, config, secrets, updated_at) VALUES (?, ?, ?, ?)
         ON CONFLICT(workspace_id) DO UPDATE SET config = excluded.config, secrets = excluded.secrets, updated_at = excluded.updated_at`,
        [ws, configJson, secretsEncrypted, updatedAt],
      );
    },

    /** 读全局 llm:* 设置键（原始行，含 is_encrypted 标记；敏感键由 service 解密）。 */
    async loadGlobalLlm() {
      const rows = await db.query(
        "SELECT key, value, is_encrypted FROM app_settings WHERE workspace_id = ? AND key LIKE 'llm:%'",
        [GLOBAL_WORKSPACE_ID],
      );
      const out = {};
      for (const r of rows || []) {
        out[r.key] = {
          value: r.value,
          isEncrypted: !!r.is_encrypted,
          reveal: async () => (r.is_encrypted ? dec(r.value) : r.value),
        };
      }
      return out;
    },

    /** 写全局 llm:* 设置键（upsert，落到 global 作用域；敏感键由调用方标记加密）。 */
    async upsertGlobalSetting(key, value, { isEncrypted = false, encrypt } = {}) {
      const stored = isEncrypted && encrypt ? await encrypt(value) : value;
      await db.run(
        `INSERT INTO app_settings (workspace_id, key, value, is_encrypted, updated_at) VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(workspace_id, key) DO UPDATE SET value = excluded.value, is_encrypted = excluded.is_encrypted, updated_at = excluded.updated_at`,
        [GLOBAL_WORKSPACE_ID, key, stored, isEncrypted ? 1 : 0, Date.now()],
      );
    },

    /** 会话列表（按 pinned 置顶 + 最近活跃倒序；与参考项目一致，整表返回）。 */
    async listConversations(ws) {
      return db.query(
        'SELECT * FROM chat_conversations WHERE workspace_id = ? ORDER BY pinned DESC, updated_at DESC',
        [ws],
      );
    },

    /** 单个会话；不存在返回 null。 */
    async getConversation(ws, id) {
      const rows = await db.query('SELECT * FROM chat_conversations WHERE id = ? AND workspace_id = ?', [id, ws]);
      return rows[0] || null;
    },

    /** 写入/更新会话（upsert：完整覆盖非主键列，保留 created_at）。 */
    async upsertConversation(ws, c, createdAt, updatedAt) {
      await db.run(
        `INSERT INTO chat_conversations
          (id, workspace_id, title, group_id, tag_ids, favorite, pinned, archived, provider, model, prompt_id, params, messages, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
          title = excluded.title, group_id = excluded.group_id, tag_ids = excluded.tag_ids,
          favorite = excluded.favorite, pinned = excluded.pinned, archived = excluded.archived,
          provider = excluded.provider, model = excluded.model, prompt_id = excluded.prompt_id,
          params = excluded.params, messages = excluded.messages, updated_at = excluded.updated_at`,
        [
          c.id, ws, c.title, c.groupId, JSON.stringify(c.tagIds),
          c.favorite ? 1 : 0, c.pinned ? 1 : 0, c.archived ? 1 : 0,
          c.provider, c.model, c.promptId, JSON.stringify(c.params),
          JSON.stringify(c.messages), createdAt, updatedAt,
        ],
      );
    },

    /** 批量删除会话（受控循环逐条删除，与参考项目一致；ids 已由 service 校验长度）。 */
    async deleteConversations(ws, ids) {
      let removed = 0;
      for (const id of ids) {
        const r = await db.run('DELETE FROM chat_conversations WHERE id = ? AND workspace_id = ?', [id, ws]);
        removed += r.changes || 0;
      }
      return { removed };
    },
  };
}
