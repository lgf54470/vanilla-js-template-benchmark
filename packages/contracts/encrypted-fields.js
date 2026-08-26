/**
 * packages/contracts/encrypted-fields.js —— 敏感字段注册表（ARCHITECTURE.md § 6.3）
 *
 * “必须加密的字段清单”的唯一权威来源。repository 写入前调用
 * encryptFields(record, fields)，读出后调用 decryptFields(record, fields)；
 * key 为 app_settings 的 KV 键名（<domain>:<name>），值为该记录中的加密字段名列表。
 */
export const ENCRYPTED_FIELDS = Object.freeze({
  /** 用户个人资料：全部属于 PII（AGENTS.md § 9 判定标准） */
  'settings:profile': Object.freeze(['username', 'email', 'phone', 'address']),
});
