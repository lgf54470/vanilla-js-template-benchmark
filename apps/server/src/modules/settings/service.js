/**
 * settings 模块 service —— 业务逻辑（不直接碰 db）。
 *
 * 缓存（ARCHITECTURE.md § 6.5）：
 * - 进程级 TTL 缓存承载 app_settings 热数据（默认 60s）；
 * - 写操作写穿透（write-through）：先写库，成功后立即更新缓存；
 * - 密码哈希读取绕过缓存（鉴权强一致数据不做长 TTL）。
 */

import { ENCRYPTED_SETTING_KEYS } from '../../../../../packages/contracts/error-codes.js';
import { AppError } from '../../core/http/errors.js';
import { readEnv } from '../../core/adapters/platform/index.js';

/**
 * 设置 key 格式白名单（docs/security/audit-2026-08-25.md S-05）：
 * 必须为 <domain>:<name>（domain 小写字母开头，name 允许字母/数字/._-），
 * 拒绝任意字符串注入——防止写入/读取未登记的 key 与畸形 key。
 */
const SETTING_KEY_RE = /^[a-z][a-z0-9-]*:[a-z0-9._-]+$/;

/** 校验 key 格式；不合法抛 400 VALIDATION_ERROR。 */
function assertValidKey(key) {
  if (typeof key !== 'string' || key.length === 0 || key.length > 200 || !SETTING_KEY_RE.test(key)) {
    throw new AppError('VALIDATION_ERROR', {
      status: 400,
      details: { key: 'must match <domain>:<name> (letters/digits/._-), max 200 chars' },
    });
  }
}

export function createSettingsService({ repository, cache, logger, env }) {
  /** 全量设置的缓存 key（getAllSettings 用）。 */
  const ALL_KEY = '__all_settings__';

  /** 读取并解析一个 key（走缓存），返回 { key, value(已解析), isEncrypted, updatedAt } 或 null。 */
  async function getStored(key, { useCache = true } = {}) {
    if (useCache) {
      const cached = cache.get(key);
      if (cached !== undefined) return cached;
    }
    const row = await repository.get(key);
    if (!row) return null;
    const revealed = await repository.reveal(row);
    // 审计：解密后的敏感设置被读取（单用户网关，重点是可追溯）
    if (revealed.is_encrypted) {
      logger.info('sensitive setting read', { key });
    }
    let value = revealed.value;
    let parsed = value;
    if (typeof value === 'string') {
      try {
        parsed = JSON.parse(value);
      } catch {
        parsed = value; // 非 JSON 原样返回
      }
    }
    const result = { key, value: parsed, isEncrypted: Boolean(revealed.is_encrypted), updatedAt: revealed.updated_at };
    cache.set(key, result);
    return result;
  }

  return {
    /** 读取单个设置值（解析后的值）；不存在返回 null。 */
    async getSetting(key, opts) {
      assertValidKey(key);
      const stored = await getStored(key, opts);
      return stored?.value ?? null;
    },

    /** 读取全部设置（含敏感项解密后的值；整表 TTL 缓存，写操作失效）。 */
    async getAllSettings() {
      const cached = cache.get(ALL_KEY);
      if (cached) return cached;
      const rows = await repository.getAll();
      const out = {};
      for (const row of rows) {
        const revealed = await repository.reveal(row);
        if (row.is_encrypted) {
          logger.info('sensitive setting read', { key: row.key });
        }
        let value = revealed.value;
        if (typeof value === 'string') {
          try {
            value = JSON.parse(value);
          } catch {
            /* 保持原串 */
          }
        }
        out[row.key] = { value, isEncrypted: Boolean(row.is_encrypted), updatedAt: row.updated_at };
      }
      cache.set(ALL_KEY, out);
      return out;
    },

    /**
     * 写入设置（写穿透）。
     * value 为对象时序列化为 JSON 存储；敏感 key 自动加密。
     */
    async setSetting(key, value) {
      assertValidKey(key);
      const isEncrypted = ENCRYPTED_SETTING_KEYS.includes(key);
      const raw = typeof value === 'string' ? value : JSON.stringify(value);
      const { updatedAt } = await repository.set(key, raw, { isEncrypted });
      const result = { key, value, isEncrypted, updatedAt };
      cache.set(key, result); // write-through（单 key 立即更新）
      cache.delete(ALL_KEY); // 全量缓存整体失效，避免与单 key 不一致
      logger.info('setting updated', { key, isEncrypted });
      return result;
    },

    /** 公开设置（登录页/首屏语言与主题校准用，无需鉴权）。 */
    async getPublicSettings() {
      const display = await getStored('settings:display');
      const envObj = readEnv(env);
      return {
        locale: display?.value?.locale ?? envObj.DEFAULT_LOCALE ?? 'zh-CN',
        theme: display?.value?.theme ?? 'system',
      };
    },

  };
}
