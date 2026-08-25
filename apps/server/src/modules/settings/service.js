/**
 * settings 模块 service —— 业务逻辑（不直接碰 db）。
 *
 * 工作空间隔离（移植自参考项目 server/db/scope.js）：
 * - 'global' 作用域只存 settings:workspaces / settings:activeWorkspace（跨空间共享注册表）；
 * - 其余 settings:* 键按 workspace_id 分片，切换工作空间加载不同数据；
 * - 保留键 settings:auth:* 禁止通过通用接口读写。
 *
 * 缓存（ARCHITECTURE.md § 6.5）：
 * - 进程级 TTL 缓存按 `${workspace}:${key}` 分片，写操作写穿透（write-through）；
 * - 全量读取缓存 `${workspace}:__all__`，写后整体失效。
 */

import { ENCRYPTED_SETTING_KEYS } from '../../../../../packages/contracts/error-codes.js';
import { AppError } from '../../core/http/errors.js';
import { readEnv } from '../../core/adapters/platform/index.js';

/** 全局作用域 id：工作空间注册表与当前指针专用。 */
const GLOBAL_WORKSPACE_ID = 'global';
/** 全局键：跨工作空间共享，不随工作空间切换而隔离。 */
const GLOBAL_SETTINGS_KEYS = ['settings:workspaces', 'settings:activeWorkspace'];
/** 默认工作空间（本地/服务端数据落库的兜底 id，与前端默认工作空间一致）。 */
const DEFAULT_WORKSPACE_ID = 'ws-default';
/** 保留键前缀：鉴权相关，禁止通过通用 KV 接口读写。 */
const RESERVED_SETTINGS_PREFIX = 'settings:auth:';

/** 设置 key 格式白名单（docs/security/audit-2026-08-25.md S-05）：<domain>:<name>。
 * 注意：参考项目使用驼峰键（settings:activeWorkspace / settings:activeProfile），
 * name 段允许大写；domain 段必须小写开头（防路径式嵌套注入）。 */
const SETTING_KEY_RE = /^[a-z][a-zA-Z0-9-]*:[a-zA-Z0-9._-]+$/;
/** 工作空间 id 白名单：小写字母/数字/连字符，1~100 字符。 */
const WORKSPACE_RE = /^[a-z0-9][a-z0-9-]{0,99}$/;

/** 校验 key 格式；不合法抛 400 VALIDATION_ERROR。 */
function assertValidKey(key) {
  if (typeof key !== 'string' || key.length === 0 || key.length > 200 || !SETTING_KEY_RE.test(key)) {
    throw new AppError('VALIDATION_ERROR', {
      status: 400,
      details: { key: 'must match <domain>:<name> (letters/digits/._-), max 200 chars' },
    });
  }
}

/** 校验工作空间 id；不合法抛 400 VALIDATION_ERROR。 */
function assertValidWorkspace(ws) {
  if (typeof ws !== 'string' || ws.length === 0 || !WORKSPACE_RE.test(ws)) {
    throw new AppError('VALIDATION_ERROR', {
      status: 400,
      details: { workspace: 'must match [a-z0-9][a-z0-9-]{0,99}' },
    });
  }
}

/** 键是否为全局键（写入/读取时落到 global 作用域）。
 * 与参考项目 scope.js 一致：llm:* 前缀（大模型全局设置，供应商目录 / MCP / 默认参数 / API Key）
 * 固定 global 作用域，聊天模块与设置页共享同一份数据。 */
function isGlobalSettingsKey(key) {
  return GLOBAL_SETTINGS_KEYS.includes(key) || String(key || '').indexOf('llm:') === 0;
}

/** 依据键名决定归属作用域：全局键 → global；其余 → 指定工作空间（缺省回落 global）。 */
function workspaceIdForKey(key, activeWorkspace) {
  return isGlobalSettingsKey(key) ? GLOBAL_WORKSPACE_ID : activeWorkspace || GLOBAL_WORKSPACE_ID;
}

/** 是否为保留键（settings:auth:*，禁止通用接口读写）。 */
function isReservedKey(key) {
  return String(key || '').startsWith(RESERVED_SETTINGS_PREFIX);
}

export function createSettingsService({ repository, cache, logger, env }) {
  /** 解析当前活跃工作空间：优先查询参数（切换场景），否则读全局指针，再回退默认工作空间。 */
  async function resolveActiveWorkspace(queryWorkspace) {
    if (queryWorkspace) {
      assertValidWorkspace(queryWorkspace);
      return queryWorkspace;
    }
    const stored = await repository.getActiveWorkspace();
    return stored || DEFAULT_WORKSPACE_ID;
  }

  /** 读取并解析一个 key（走缓存，按工作空间分片），返回 { key, value(已解析), isEncrypted, updatedAt } 或 null。 */
  async function getStored(workspace, key, { useCache = true } = {}) {
    const cacheKey = `${workspace}:${key}`;
    if (useCache) {
      const cached = cache.get(cacheKey);
      if (cached !== undefined) return cached;
    }
    const row = await repository.get(workspace, key);
    if (!row) return null;
    const revealed = await repository.reveal(row);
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
    cache.set(cacheKey, result);
    return result;
  }

  /** 写后失效相关全量缓存（单 key 写穿透已更新自身）。 */
  function invalidateAllCaches(...workspaces) {
    for (const ws of new Set(workspaces)) cache.delete(`${ws}:__all__`);
  }

  return {
    /** 读取单个设置值（解析后的值）；不存在返回 null。workspace 缺省解析当前活跃工作空间。 */
    async getSetting(key, { workspace } = {}) {
      if (isReservedKey(key)) throw new AppError('SETTINGS_RESERVED_KEY', { status: 403 });
      assertValidKey(key);
      const ws = workspace ?? (await resolveActiveWorkspace());
      const scoped = workspaceIdForKey(key, ws);
      const stored = await getStored(scoped, key);
      return stored?.value ?? null;
    },

    /** 读取全部设置（全局键 + 指定/当前工作空间键，返回原始字符串值，敏感键解密；跳过保留键）。 */
    async getAllSettings({ workspace } = {}) {
      const ws = await resolveActiveWorkspace(workspace);
      const cacheKey = `${ws}:__all__`;
      const cached = cache.get(cacheKey);
      if (cached) return cached;
      const rows = [...(await repository.getGlobal()), ...(await repository.getAll(ws))];
      const out = {};
      for (const row of rows) {
        if (isReservedKey(row.key)) continue;
        const revealed = await repository.reveal(row);
        if (row.is_encrypted) {
          logger.info('sensitive setting read', { key: row.key });
        }
        out[row.key] = revealed.value;
      }
      cache.set(cacheKey, out);
      return out;
    },

    /** 批量写入（settings: { key: value } 的键值对；按键归属作用域落库）。返回写入数量。 */
    async setSettingsMany(entries, { workspace } = {}) {
      const declared = typeof entries['settings:activeWorkspace'] === 'string' && entries['settings:activeWorkspace']
        ? entries['settings:activeWorkspace']
        : undefined;
      const activeWs = await resolveActiveWorkspace(declared ?? workspace);
      const keys = Object.keys(entries);
      let written = 0;
      for (const key of keys) {
        if (isReservedKey(key)) throw new AppError('SETTINGS_RESERVED_KEY', { status: 403 });
        assertValidKey(key);
        const scoped = workspaceIdForKey(key, activeWs);
        const isEncrypted = ENCRYPTED_SETTING_KEYS.includes(key);
        const raw = typeof entries[key] === 'string' ? entries[key] : JSON.stringify(entries[key]);
        await repository.set(scoped, key, raw, { isEncrypted });
        cache.set(`${scoped}:${key}`, { key, value: entries[key], isEncrypted, updatedAt: Date.now() });
        written += 1;
      }
      invalidateAllCaches(GLOBAL_WORKSPACE_ID, activeWs);
      logger.info('settings batch updated', { count: written, workspace: activeWs });
      return written;
    },

    /** 单 key 写入（写穿透；敏感 key 自动加密）。 */
    async setSetting(key, value, { workspace } = {}) {
      if (isReservedKey(key)) throw new AppError('SETTINGS_RESERVED_KEY', { status: 403 });
      assertValidKey(key);
      const ws = workspace ?? (await resolveActiveWorkspace());
      const scoped = workspaceIdForKey(key, ws);
      const isEncrypted = ENCRYPTED_SETTING_KEYS.includes(key);
      const raw = typeof value === 'string' ? value : JSON.stringify(value);
      await repository.set(scoped, key, raw, { isEncrypted });
      cache.set(`${scoped}:${key}`, { key, value, isEncrypted, updatedAt: Date.now() });
      invalidateAllCaches(scoped, ws);
      logger.info('setting updated', { key, isEncrypted });
      return { key, value, isEncrypted, updatedAt: Date.now() };
    },

    /** 批量删除指定 key（按键归属作用域；?workspace= 用于删除非当前工作空间时精确定位）。返回删除数量。 */
    async deleteSettings(keys, { workspace } = {}) {
      const ws = await resolveActiveWorkspace(workspace);
      const byScope = { [GLOBAL_WORKSPACE_ID]: [], [ws]: [] };
      for (const key of keys) {
        if (isReservedKey(key)) throw new AppError('SETTINGS_RESERVED_KEY', { status: 403 });
        assertValidKey(key);
        const scoped = workspaceIdForKey(key, ws);
        byScope[scoped].push(key);
        cache.delete(`${scoped}:${key}`);
      }
      let removed = 0;
      for (const [scoped, list] of Object.entries(byScope)) {
        if (!list.length) continue;
        removed += await repository.deleteMany(scoped, list);
      }
      invalidateAllCaches(GLOBAL_WORKSPACE_ID, ws);
      logger.info('settings batch deleted', { count: keys.length, workspace: ws });
      return removed;
    },

    /** 公开设置（登录页/首屏语言与主题校准用，无需鉴权；读取当前活跃工作空间的 settings:display）。 */
    async getPublicSettings() {
      const ws = await resolveActiveWorkspace();
      const display = await getStored(ws, 'settings:display');
      const envObj = readEnv(env);
      return {
        locale: display?.value?.locale ?? envObj.DEFAULT_LOCALE ?? 'zh-CN',
        theme: display?.value?.theme ?? 'system',
      };
    },
  };
}
