/**
 * hub 模块 config —— 纯数据 + 纯函数的唯一数据模型（无 DB / 无请求上下文依赖）。
 *
 * 从 service.js 拆出（AGENTS.md § 12：单文件 ≤500 行）：所有不依赖 repository /
 * 请求上下文（Hono c）的常量与纯函数集中在本文档，便于单元测试（无需 mock DB）。
 *
 * 定义 Hub 配置的结构、校验 / 规范化、分组公开级联，以及请求历史/日志条目的合法化。
 * 业务编排（load/save/policy/authorize）保留在 service.js。
 */

/** 历史条数上限（前端展示 20，服务端多留余量）。 */
export const HISTORY_CAP = 50;

/** 默认日志配置：条数上限 / 保留天数 / 排除机器人 / 排除项目内部访问。 */
export const DEFAULT_LOGGING = {
  maxLogs: 500,
  retentionDays: 7,
  excludeBots: false,
  excludeInternal: true,
};

/** 常见机器人 / 爬虫 / 监测 UA 特征（排除机器人请求时命中即不记录）。 */
export const BOT_RE =
  /(bot|crawl|spider|slurp|bingpreview|googlebot|baiduspider|yandex|duckduckbot|facebookexternalhit|pingdom|uptimerobot|monitor|headless|curl\/|wget|python-requests|go-http-client|axios\/|node-fetch)/i;

export const METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS'];
export const AUTH_MODES = ['none', 'session', 'bearer', 'global-password', 'api-key'];

/** 项目内部管理接口：apihub 管理 / 设置 / 鉴权（排除项目内部访问时命中即不记录）。 */
export function isInternalPath(pathname) {
  const p = String(pathname || '');
  return p.indexOf('/api/hub/') === 0 || p.indexOf('/api/settings') === 0 || p.indexOf('/api/auth/') === 0;
}

/** 默认配置：无分组/标签/覆盖，默认鉴权 = 会话令牌。 */
export function defaultConfig() {
  return {
    version: 1,
    defaults: { auth: 'session' },
    groups: [],
    tags: [],
    routes: {},
    customRoutes: [],
    logging: Object.assign({}, DEFAULT_LOGGING),
  };
}

export function isPlainObject(v) {
  return v !== null && typeof v === 'object' && !Array.isArray(v);
}

/** 解析 JSON 字符串；失败返回 fallback（绝不抛出）。 */
export function parseJson(text, fallback) {
  if (typeof text !== 'string' || !text) return fallback;
  try {
    return JSON.parse(text);
  } catch (e) {
    return fallback;
  }
}

export function validId(id) {
  return /^[A-Za-z0-9_-]{1,64}$/.test(String(id || ''));
}

/** 校验单条历史：method/path/status/ts 合法才保留。 */
export function normalizeHistoryEntry(e) {
  if (!isPlainObject(e)) return null;
  if (METHODS.indexOf(e.method) === -1) return null;
  if (typeof e.path !== 'string' || !e.path) return null;
  const status = Number(e.status);
  if (!Number.isFinite(status) || status < 0 || status > 599) return null;
  const ts = Number(e.ts);
  if (!Number.isFinite(ts) || ts <= 0) return null;
  return {
    method: String(e.method),
    path: String(e.path).slice(0, 500),
    status: Math.floor(status),
    ts: Math.floor(ts),
  };
}

/** 校验单条日志：method/path/status/ts 合法才保留（ip/ua/ms 可选）。 */
export function normalizeLogEntry(e) {
  if (!isPlainObject(e)) return null;
  if (METHODS.indexOf(e.method) === -1) return null;
  if (typeof e.path !== 'string' || !e.path) return null;
  const status = Number(e.status);
  if (!Number.isFinite(status) || status < 0 || status > 599) return null;
  const ts = Number(e.ts);
  if (!Number.isFinite(ts) || ts <= 0) return null;
  return {
    method: String(e.method),
    path: String(e.path).slice(0, 500),
    status: Math.floor(status),
    ts: Math.floor(ts),
    ip: typeof e.ip === 'string' ? String(e.ip).slice(0, 64) : '',
    ua: typeof e.ua === 'string' ? String(e.ua).slice(0, 200) : '',
    ms: Number.isFinite(Number(e.ms)) ? Math.max(0, Math.floor(Number(e.ms))) : 0,
  };
}

/** 校验自定义路由路径：必须以 / 开头、不含 .. 段、不含查询串。 */
export function isValidPath(p) {
  if (typeof p !== 'string') return false;
  if (p.charAt(0) !== '/') return false;
  if (p.indexOf('?') !== -1 || p.indexOf('#') !== -1) return false;
  return p.split('/').indexOf('..') === -1;
}

export function normalizePath(p) {
  let out = p.replace(/\/{2,}/g, '/').replace(/\/+$/, '');
  return out || '/';
}

/** 分组公开级联：父分组公开 → 全部子孙分组强制公开（存储层保证 UI 与运行一致）。 */
export function cascadeGroupPublic(cfg) {
  const byId = {};
  cfg.groups.forEach(function (g) {
    byId[g.id] = g;
  });
  let changed = true;
  while (changed) {
    changed = false;
    cfg.groups.forEach(function (g) {
      if (!g.public && g.parentId && byId[g.parentId] && byId[g.parentId].public) {
        g.public = true;
        changed = true;
      }
    });
  }
  return cfg;
}

/** 分组（含祖先链）是否公开：任一祖先公开则该组公开。 */
export function groupIsPublic(id, cfg) {
  const byId = {};
  cfg.groups.forEach(function (g) {
    byId[g.id] = g;
  });
  const seen = {};
  let cur = byId[id];
  while (cur && !seen[cur.id]) {
    seen[cur.id] = true;
    if (cur.public) return true;
    cur = cur.parentId ? byId[cur.parentId] : null;
  }
  return false;
}

/** 校验并规范化配置（补默认值 / 清洗非法字段 / 分组公开级联）。 */
export function normalizeConfig(input) {
  const cfg = defaultConfig();
  if (isPlainObject(input)) {
    if (isPlainObject(input.defaults)) {
      const auth = input.defaults.auth;
      if (AUTH_MODES.indexOf(auth) !== -1) cfg.defaults.auth = auth;
    }
    if (Array.isArray(input.groups)) {
      cfg.groups = input.groups
        .filter(function (g) {
          return isPlainObject(g) && validId(g.id) && typeof g.name === 'string' && g.name.trim();
        })
        .map(function (g) {
          return {
            id: String(g.id),
            name: String(g.name).trim().slice(0, 50),
            parentId: validId(g.parentId) ? String(g.parentId) : '',
            public: !!g.public,
            sort: Number(g.sort) || 0,
            icon: typeof g.icon === 'string' ? String(g.icon).slice(0, 16) : '',
            color:
              typeof g.color === 'string' && /^(#[0-9a-fA-F]{3,8}|[a-z][a-z0-9-]{0,20})$/.test(g.color)
                ? String(g.color).slice(0, 24)
                : '',
          };
        });
    }
    if (Array.isArray(input.tags)) {
      cfg.tags = input.tags
        .filter(function (t) {
          return isPlainObject(t) && validId(t.id) && typeof t.name === 'string' && t.name.trim();
        })
        .map(function (t) {
          return {
            id: String(t.id),
            name: String(t.name).trim().slice(0, 40),
            parentId: validId(t.parentId) ? String(t.parentId) : '',
            sort: Number(t.sort) || 0,
            icon: typeof t.icon === 'string' ? String(t.icon).slice(0, 16) : '',
            color:
              typeof t.color === 'string' && /^(#[0-9a-fA-F]{3,8}|[a-z][a-z0-9-]{0,20})$/.test(t.color)
                ? String(t.color).slice(0, 24)
                : '',
          };
        });
    }
    if (isPlainObject(input.routes)) {
      Object.keys(input.routes).forEach(function (key) {
        const ov = input.routes[key];
        if (!isPlainObject(ov)) return;
        const clean = {};
        if (typeof ov.name === 'string' && ov.name.trim()) clean.name = ov.name.trim().slice(0, 60);
        if (typeof ov.desc === 'string' && ov.desc.trim()) clean.desc = ov.desc.trim().slice(0, 200);
        if (AUTH_MODES.indexOf(ov.auth) !== -1) clean.auth = ov.auth;
        clean.public = !!ov.public;
        clean.favorite = !!ov.favorite;
        clean.pinned = !!ov.pinned;
        clean.groupIds = Array.isArray(ov.groupIds) ? ov.groupIds.filter(validId).map(String).slice(0, 20) : [];
        clean.tagIds = Array.isArray(ov.tagIds) ? ov.tagIds.filter(validId).map(String).slice(0, 20) : [];
        cfg.routes[key] = clean;
      });
    }
    if (Array.isArray(input.customRoutes)) {
      cfg.customRoutes = input.customRoutes
        .filter(function (c) {
          return (
            isPlainObject(c) &&
            validId(c.id) &&
            METHODS.indexOf(c.method) !== -1 &&
            typeof c.path === 'string' &&
            isValidPath(c.path)
          );
        })
        .map(function (c) {
          return {
            id: String(c.id),
            method: String(c.method),
            path: normalizePath(c.path),
            name: typeof c.name === 'string' ? c.name.trim().slice(0, 60) : '',
            desc: typeof c.desc === 'string' ? c.desc.trim().slice(0, 200) : '',
            responseType: c.responseType === 'static' ? 'static' : 'echo',
            staticStatus: Number(c.staticStatus) >= 100 && Number(c.staticStatus) <= 599 ? Number(c.staticStatus) : 200,
            staticBody: c.responseType === 'static' ? c.staticBody : null,
            auth: AUTH_MODES.indexOf(c.auth) !== -1 ? c.auth : '',
            public: !!c.public,
            favorite: !!c.favorite,
            pinned: !!c.pinned,
            groupIds: Array.isArray(c.groupIds) ? c.groupIds.filter(validId).map(String).slice(0, 20) : [],
            tagIds: Array.isArray(c.tagIds) ? c.tagIds.filter(validId).map(String).slice(0, 20) : [],
          };
        });
    }
    if (isPlainObject(input.logging)) {
      const lg = Object.assign({}, DEFAULT_LOGGING);
      const maxLogs = Number(input.logging.maxLogs);
      lg.maxLogs = Number.isFinite(maxLogs) ? Math.max(10, Math.min(10000, Math.floor(maxLogs))) : DEFAULT_LOGGING.maxLogs;
      const retentionDays = Number(input.logging.retentionDays);
      lg.retentionDays = Number.isFinite(retentionDays)
        ? Math.max(1, Math.min(365, Math.floor(retentionDays)))
        : DEFAULT_LOGGING.retentionDays;
      lg.excludeBots = !!input.logging.excludeBots;
      lg.excludeInternal = !!input.logging.excludeInternal;
      cfg.logging = lg;
    }
  }
  return cascadeGroupPublic(cfg);
}

/** 判断 UA 是否命中机器人特征（排除机器人请求时使用）。 */
export function isBotUa(ua) {
  return typeof ua === 'string' && BOT_RE.test(ua);
}

/** 按 ts 去重（保留首次出现的条目），返回新数组（历史写库“整表替换”前去重）。 */
export function dedupe(list) {
  const seen = {};
  return (list || []).filter((e) => {
    if (seen[e.ts]) return false;
    seen[e.ts] = true;
    return true;
  });
}