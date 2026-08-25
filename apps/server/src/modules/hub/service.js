/**
 * hub 模块 service —— API Hub 核心编排（配置存取 + 公开/鉴权策略 + 请求日志/历史）。
 *
 * 移植自参考项目 server/hub/index.js（createHub），按本项目架构适配：
 *   - DB 访问全部下沉到 repository（AGENTS.md § 5 红线：module 内唯一可调用 db adapter 的文件）；
 *   - 会话校验注入本项目的 verifyToken（JWT + 撤销黑名单），替换参考项目的 findSession；
 *   - 全局密码校验注入（verifyPassword(password) → Promise<boolean>），常量时间比较；
 *   - 客户端 IP 注入 core 的 clientIp（黄金法则 12：仅 TRUST_PROXY=true 才解析 X-Forwarded-For）；
 *   - 自定义路由执行（echo/static）与 shouldLogRequest 适配 Hono 的 c 上下文。
 *
 * 纯数据模型 / 规范化 / 分组级联等无副作用逻辑已拆至 ./config.js（AGENTS.md § 12：单文件 ≤500 行）。
 *
 * 职责：
 *   1. 存取 Hub 配置与密钥（apihub_* 独立表，按当前工作空间隔离；secrets 整块加密落库）；
 *   2. 解析每个路由的生效策略：公开开关（含分组级联）/ 鉴权方式；
 *   3. 按鉴权方式校验请求：none / session / bearer / global-password / api-key；
 *   4. 请求运行历史与访问日志（条数上限 / 保留天数 / 排除规则驱动）。
 */

import { DEFAULT_WORKSPACE_ID } from './repository.js';
import {
  defaultConfig,
  dedupe,
  isPlainObject,
  normalizeHistoryEntry,
  normalizeLogEntry,
  normalizeConfig,
  parseJson,
  isBotUa,
  isInternalPath,
  groupIsPublic,
  HISTORY_CAP,
  DEFAULT_LOGGING,
  AUTH_MODES,
  METHODS,
} from './config.js';

/**
 * @param {object} deps 依赖注入
 * @param {object} deps.repo repository（createHubRepository(db)）
 * @param {function} deps.encrypt 敏感值加密（async）
 * @param {function} deps.decrypt 敏感值解密（async）
 * @param {function} deps.verifyToken 会话令牌校验（JWT + 撤销）→ Promise<object|null>
 * @param {function} deps.verifyPassword 全局密码校验（async，密码 → Promise<boolean>）
 * @param {function} deps.constantTimeEqual 常量时间字符串比较
 * @param {function} deps.clientIp (c) => string 客户端 IP（core 注入，黄金法则 12）
 * @param {function} [deps.logger]
 * @param {object} [deps.staticRoutes] buildStaticRoutes() 的结果（发现 + 冲突检测）
 */
export function createHubService(deps) {
  const { encrypt, decrypt, verifyToken, verifyPassword, constantTimeEqual } = deps;
  const staticRoutes = deps.staticRoutes || [];
  const staticRouteKeys = staticRoutes.map((r) => r.method + ' ' + r.path);
  const log = deps.logger || { info() {}, warn() {}, error() {} };
  let migrated = false;

  // ---------- 惰性迁移：旧版 settings:hub:* → apihub_* 独立表（幂等） ----------

  async function ensureMigrated() {
    if (migrated) return;
    migrated = true;
    try {
      const legacy = await deps.repo.loadLegacyHubKeys();
      if (!legacy.config) return; // 无旧数据
      const ws = await deps.repo.resolveWorkspaceId();
      await deps.repo.upsertConfig(ws, legacy.config, legacy.secrets || '{}', new Date().toISOString());
      const historyList = Array.isArray(parseJson(legacy.history, [])) ? parseJson(legacy.history, []) : [];
      const logList = Array.isArray(parseJson(legacy.logs, [])) ? parseJson(legacy.logs, []) : [];
      const hist = historyList.map(normalizeHistoryEntry).filter(Boolean).slice(0, HISTORY_CAP);
      const lg = logList.map(normalizeLogEntry).filter(Boolean);
      await deps.repo.replaceHistory(ws, hist);
      for (const e of lg) await deps.repo.appendLog(ws, e);
      await deps.repo.deleteLegacyHubKeys();
    } catch (e) {
      migrated = false; // 失败下次重试
      throw e;
    }
  }

  // ---------- 请求运行历史 ----------

  async function loadHistory() {
    await ensureMigrated();
    const ws = await deps.repo.resolveWorkspaceId();
    const rows = await deps.repo.loadHistory(ws, HISTORY_CAP);
    return (rows || []).map(normalizeHistoryEntry).filter(Boolean).slice(0, HISTORY_CAP);
  }

  async function saveHistory(history) {
    await ensureMigrated();
    if (!Array.isArray(history)) throw new Error('需要 history 数组');
    const ws = await deps.repo.resolveWorkspaceId();
    const list = dedupe(history.map(normalizeHistoryEntry).filter(Boolean)).slice(0, HISTORY_CAP);
    await deps.repo.replaceHistory(ws, list);
    return list;
  }

  // ---------- 请求访问日志 ----------

  async function loadLogs(cfg) {
    await ensureMigrated();
    const logging = (cfg && cfg.logging) || DEFAULT_LOGGING;
    const ws = await deps.repo.resolveWorkspaceId();
    const cutoff = Date.now() - (Number(logging.retentionDays) || 7) * 86400000;
    const rows = await deps.repo.loadLogs(ws, cutoff, Number(logging.maxLogs) || 500);
    return (rows || []).map(normalizeLogEntry).filter(Boolean);
  }

  async function appendLog(entry, cfg) {
    await ensureMigrated();
    const clean = normalizeLogEntry(entry);
    if (!clean) return;
    const logging = (cfg && cfg.logging) || DEFAULT_LOGGING;
    const ws = await deps.repo.resolveWorkspaceId();
    await deps.repo.appendLog(ws, clean);
    const cutoff = Date.now() - (Number(logging.retentionDays) || 7) * 86400000;
    await deps.repo.pruneLogs(ws, cutoff, Number(logging.maxLogs) || 500);
    return loadLogs(cfg);
  }

  async function clearLogs() {
    await ensureMigrated();
    const ws = await deps.repo.resolveWorkspaceId();
    await deps.repo.clearLogs(ws);
    return [];
  }

  /** 判断某请求是否应记录日志（依据配置）。 */
  function shouldLogRequest(c, pathname, cfg) {
    const logging = (cfg && cfg.logging) || DEFAULT_LOGGING;
    if (logging.excludeInternal && isInternalPath(pathname)) return false;
    if (logging.excludeBots) {
      const ua = c.req.header('user-agent');
      if (isBotUa(ua)) return false;
    }
    return true;
  }

  // ---------- 配置存取 ----------

  async function loadAll() {
    await ensureMigrated();
    const ws = await deps.repo.resolveWorkspaceId();
    const row = await deps.repo.loadConfig(ws);
    let config = parseJson(row && row.config, null);
    if (!config || !isPlainObject(config)) config = defaultConfig();
    config = normalizeConfig(config);
    let secrets = {};
    if (row && row.secrets) {
      try {
        secrets = parseJson(await decrypt(row.secrets), {});
      } catch (e) {
        log.warn('hub secrets decrypt failed, falling back to empty', { error: String((e && e.message) || e) });
        secrets = {};
      }
    }
    if (!isPlainObject(secrets)) return { config, secrets: {} };
    if (!isPlainObject(secrets.apiKeys)) secrets.apiKeys = {};
    return { config, secrets };
  }

  /**
   * 计算路由生效策略。
   * @param {string} key "METHOD path"（内置路由）或自定义路由 id
   * @param {object|null} customRoute 自定义路由对象
   * @param {object} cfg 规范化后的配置
   * @returns {{ public: boolean, auth: string, isHubMgmt: boolean }}
   */
  function policyFor(key, customRoute, cfg) {
    const isHubMgmt = key.indexOf('/api/hub/') !== -1;
    if (isHubMgmt) return { public: false, auth: 'session', isHubMgmt: true };

    if (customRoute) {
      const pub =
        customRoute.public ||
        (customRoute.groupIds || []).some(function (gid) {
          return groupIsPublic(gid, cfg);
        });
      return {
        public: pub,
        auth: pub ? 'none' : customRoute.auth || cfg.defaults.auth || 'session',
        isHubMgmt: false,
      };
    }

    const ov = cfg.routes[key];
    const pub =
      !!(ov && ov.public) ||
      ((ov && ov.groupIds) || []).some(function (gid) {
        return groupIsPublic(gid, cfg);
      });
    return {
      public: pub,
      auth: pub ? 'none' : (ov && ov.auth) || cfg.defaults.auth || 'session',
      isHubMgmt: false,
    };
  }

  /** 取某路由的 API Key（自定义路由优先 'cr:<id>'，回退到路由键）。 */
  function apiKeyFor(routeKey, customId, secrets) {
    const keys = secrets && isPlainObject(secrets.apiKeys) ? secrets.apiKeys : {};
    if (customId && typeof keys['cr:' + customId] === 'string') return keys['cr:' + customId];
    return typeof keys[routeKey] === 'string' ? keys[routeKey] : '';
  }

  /**
   * 按策略校验请求。成功返回 { ok: true, session }，失败返回 { ok:false, status, error, message }。
   * @param {object} c Hono context
   * @param {string} routeKey "METHOD path"
   * @param {{ auth: string, customId?: string }} opts
   * @param {{ config: object, secrets: object }} state loadAll() 的结果
   */
  async function authorize(c, routeKey, opts, state) {
    const mode = opts.auth || 'session';
    const cfg = state.config;
    const secrets = state.secrets;

    if (mode === 'none') return { ok: true, session: null };

    if (mode === 'global-password') {
      const pwd = c.req.header('x-auth-password');
      if (typeof pwd !== 'string' || !pwd) {
        return {
          ok: false,
          status: 401,
          error: 'unauthorized',
          message: '该路由使用全局密码鉴权，需要请求头 x-auth-password',
        };
      }
      try {
        const okPwd = await verifyPassword(pwd);
        if (!okPwd) return { ok: false, status: 401, error: 'unauthorized', message: '全局密码错误' };
      } catch (e) {
        return {
          ok: false,
          status: 500,
          error: 'no_auth_password',
          message: String((e && e.message) || e),
        };
      }
      return { ok: true, session: null };
    }

    if (mode === 'api-key') {
      const key = c.req.header('x-api-key');
      const expected = apiKeyFor(routeKey, opts.customId, secrets);
      if (typeof key !== 'string' || !key || !expected) {
        return {
          ok: false,
          status: 401,
          error: 'unauthorized',
          message: '该路由使用 API Key 鉴权，需要请求头 x-api-key（请在 API Hub 中配置密钥）',
        };
      }
      if (!constantTimeEqual(key, expected)) {
        return { ok: false, status: 401, error: 'unauthorized', message: 'API Key 无效' };
      }
      return { ok: true, session: null };
    }

    // session / bearer：均解析为会话令牌（本项目为 JWT，注入 verifyToken 校验 + 撤销检查）。
    // 本项目前端统一把 JWT 放在 x-auth-password（core/api-client），故 session 模式
    // 优先读该头；同时兼容外部客户端的 x-auth-token / Bearer 别名。
    const bearer = /^Bearer\s+\S+$/i.test((c.req.header('authorization') || '').trim())
      ? c.req.header('authorization').trim().split(/\s+/)[1]
      : '';
    let token;
    if (mode === 'bearer') {
      token = bearer;
    } else {
      token = c.req.header('x-auth-password') || c.req.header('x-auth-token') || bearer || '';
    }
    const session = token ? await verifyToken(token) : null;
    if (!session) {
      return {
        ok: false,
        status: 401,
        error: 'unauthorized',
        message: '登录已失效，请重新登录',
      };
    }
    return { ok: true, session };
  }

  /** 保存配置与密钥（校验 + 公开级联 + 自定义路由冲突检测 + 密钥加密落库）。 */
  async function saveAll(payload) {
    if (!isPlainObject(payload)) throw new Error('需要 { config, secrets }');
    const cfg = normalizeConfig(payload.config);
    // 自定义路由不得与内置路由重名（避免覆盖管理接口 / 歧义）。
    for (const c of cfg.customRoutes) {
      const key = c.method + ' ' + c.path;
      if (staticRouteKeys.indexOf(key) !== -1) {
        throw new Error('自定义路由 ' + key + ' 与内置路由冲突');
      }
    }
    const secrets = isPlainObject(payload.secrets) ? payload.secrets : {};
    const apiKeys = isPlainObject(secrets.apiKeys) ? secrets.apiKeys : {};
    const cleanKeys = {};
    Object.keys(apiKeys).forEach(function (k) {
      if (typeof apiKeys[k] === 'string' && apiKeys[k]) cleanKeys[k] = apiKeys[k].slice(0, 256);
    });
    const cleanSecrets = { apiKeys: cleanKeys };

    await ensureMigrated();
    const ws = await deps.repo.resolveWorkspaceId();
    await deps.repo.upsertConfig(ws, JSON.stringify(cfg), await encrypt(JSON.stringify(cleanSecrets)), new Date().toISOString());
    return { config: cfg, secrets: cleanSecrets };
  }

  /**
   * 自定义路由执行：echo（回显请求）/ static（固定响应），返回 Hono 可序列化的
   * { status, data }。echo 的 body 已在中间件层读取后传入，避免 Hono 消费冲突。
   * @param {object} customRoute
   * @param {object} c Hono context
   * @param {string} [rawBody] 已读取的请求体原文（echo 用）
   */
  async function handleCustom(customRoute, c, rawBody) {
    if (customRoute.responseType === 'static') {
      return { status: customRoute.staticStatus || 200, json: customRoute.staticBody || { ok: true } };
    }
    let parsedBody = null;
    if (rawBody) {
      try {
        parsedBody = JSON.parse(rawBody);
      } catch (e) {
        parsedBody = rawBody;
      }
    }
    const url = new URL(c.req.url);
    const query = {};
    url.searchParams.forEach(function (v, k) {
      query[k] = v;
    });
    const headers = {};
    for (const [k, v] of c.req.raw.headers.entries()) headers[k] = v;
    // 不原样回显敏感请求头。
    ['authorization', 'x-auth-token', 'x-auth-password', 'x-api-key', 'cookie'].forEach(function (h) {
      delete headers[h];
    });
    const result = {
      method: customRoute.method,
      path: customRoute.path,
      query,
      headers,
      body: parsedBody === null ? undefined : parsedBody,
      timestamp: new Date().toISOString(),
    };
    return { status: 200, json: result };
  }

  // 供 core/api/hub-auth.js 与 routes.js 使用
  return {
    DEFAULT_WORKSPACE_ID,
    HISTORY_CAP,
    METHODS,
    AUTH_MODES,
    defaultConfig,
    normalizeConfig,
    groupIsPublic,
    policyFor,
    authorize,
    loadAll,
    saveAll,
    loadHistory,
    saveHistory,
    loadLogs,
    appendLog,
    clearLogs,
    shouldLogRequest,
    isBotUa,
    handleCustom,
    clientIp: (c) => deps.clientIp(c),
    get staticRoutes() {
      return staticRoutes;
    },
    get staticRouteKeys() {
      return staticRouteKeys;
    },
  };
}