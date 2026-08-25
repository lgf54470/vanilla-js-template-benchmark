/**
 * hub-state —— apihub 模块共享状态 + 纯函数（移植自参考 module.js 状态/工具节）。
 *
 * 与参考一致：`state`（服务端数据）与 `view`（UI 状态）为模块级单例，
 * 由 hub-ops / hub-render / hub-popups / hub-view 共享。`t` / `toast` / `api` /
 * `session` 由视图挂载时经 bindHub() 注入（等价参考的 App.i18n / App.ui.toast /
 * App.api / App.auth）。
 *
 * 纯函数集中于此（可单测）：路由键、成员关系、公开/鉴权裁决、筛选匹配、
 * JSON 美化/高亮、大小/状态格式化等，均与参考逐行对齐。
 */

import { iconSvg } from '../../../../shared/icons/index.js';
import { color } from '../../../../shared/components/composed/color-picker.js';

/* ---------- 服务端数据状态 ---------- */
export const state = {
  routes: [],
  config: null,
  secrets: { apiKeys: {} },
  loaded: false,
  error: null,
};

/* ---------- UI 状态 ---------- */
export const view = {
  search: '',
  groupFilter: null,
  tagFilter: null,
  favOnly: false,
  pubOnly: false,
  pinOnly: false,
  customOnly: false,
  moduleFilter: '',
  selected: null,
  runTab: 'params',
  resView: 'pretty',
  req: { method: 'GET', path: '', params: [{ k: '', v: '' }], headers: [{ k: '', v: '' }], body: '' },
  running: false,
  run: null,
  history: [],
  lastHashSel: null,
};

/* ---------- 挂载时注入（bindHub） ---------- */
export let t = (k) => k;
export let toast = () => {};
export let api = null;
export let getSession = () => null;
export let logger = { warn: () => {}, error: () => {} };

/** 视图挂载时注入依赖（等价参考的 App 门面）。 */
export function bindHub(deps) {
  if (deps.t) t = deps.t;
  if (deps.toast) toast = deps.toast;
  if (deps.api) api = deps.api;
  if (deps.getSession) getSession = deps.getSession;
  if (deps.logger) logger = deps.logger;
}

/* ---------- 工具 ---------- */
export function icon(name, cls) {
  return iconSvg(name, { class: cls || 'size-4' });
}

/** 书签（添加标签）图标 — lucide 数据未内置 bookmark，内联 SVG 保持风格一致 */
export function bookmarkIcon(cls) {
  return (
    '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="' +
    (cls || '') +
    '"><path d="m19 21-7-4-7 4V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16z"></path>' +
    '<line x1="12" y1="7" x2="12" y2="13"></line>' +
    '<line x1="15" y1="10" x2="9" y2="10"></line></svg>'
  );
}

/** 内联 SVG（补充 lucide 数据未内置的图标：shield / key 等） */
export function inlineSvg(inner, cls) {
  return (
    '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="' +
    (cls || '') +
    '">' +
    inner +
    '</svg>'
  );
}

/** 鉴权令牌元数据：每种令牌独立图标 + 颜色（路由行图标化展示，悬停提示） */
export const AUTH_META = {
  none: { icon: 'globe', color: '#16a34a' },
  session: { icon: 'key-round', color: '#2563eb' },
  bearer: { icon: 'shield', color: '#9333ea' },
  'global-password': { icon: 'lock', color: '#d97706' },
  'api-key': { icon: 'key', color: '#0891b2' },
};

/** 鉴权令牌图标（lucide 有则用，无则内联） */
export function authTokenIcon(mode) {
  const m = AUTH_META[mode] || AUTH_META.session;
  if (m.icon === 'shield') {
    return inlineSvg('<path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"/><path d="m9 12 2 2 4-4"/>', '');
  }
  if (m.icon === 'key') {
    return inlineSvg('<path d="M21 2l-2 2m-7.61 7.61a5.5 5.5 0 1 1-7.778 7.778 5.5 5.5 0 0 1 7.777-7.777zm0 0L15.5 7.5m0 0 3 3L22 7l-3-3m-3.5 3.5L19 4"/>', '');
  }
  return icon(m.icon, '');
}

export function esc(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
export function escAttr(s) {
  return esc(s);
}
export function uid(prefix) {
  return prefix + '-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 7);
}
export function routeKeyOf(r) {
  return r.builtIn ? r.method + ' ' + r.path : 'cr:' + r.id;
}
export function findRoute(key) {
  for (let i = 0; i < state.routes.length; i++) {
    if (routeKeyOf(state.routes[i]) === key) return state.routes[i];
  }
  return null;
}
export function overrideOf(key) {
  if (!state.config.routes[key]) state.config.routes[key] = {};
  return state.config.routes[key];
}
export function customById(id) {
  const list = state.config.customRoutes || [];
  for (let i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
  return null;
}
export function memberships(key, r) {
  if (r && !r.builtIn) {
    const c = customById(r.id);
    return {
      groupIds: (c && c.groupIds) || [],
      tagIds: (c && c.tagIds) || [],
      favorite: !!(c && c.favorite),
      pinned: !!(c && c.pinned),
      auth: (c && c.auth) || '',
      name: (c && c.name) || '',
      desc: (c && c.desc) || '',
      public: !!(c && c.public),
    };
  }
  const ov = state.config.routes[key] || {};
  return {
    groupIds: ov.groupIds || [],
    tagIds: ov.tagIds || [],
    favorite: !!ov.favorite,
    pinned: !!ov.pinned,
    auth: ov.auth || '',
    name: ov.name || '',
    desc: ov.desc || '',
    public: !!ov.public,
  };
}
export function groupById(id) {
  const g = state.config.groups || [];
  for (let i = 0; i < g.length; i++) if (g[i].id === id) return g[i];
  return null;
}
export function tagById(id) {
  const t = state.config.tags || [];
  for (let i = 0; i < t.length; i++) if (t[i].id === id) return t[i];
  return null;
}
/** 分组（含祖先）是否公开：任一祖先公开则该组公开（与 server/hub 一致） */
export function groupPublic(id) {
  const seen = {};
  let cur = groupById(id);
  while (cur && !seen[cur.id]) {
    seen[cur.id] = true;
    if (cur.public) return true;
    cur = cur.parentId ? groupById(cur.parentId) : null;
  }
  return false;
}
/** 路由是否公开：内置强制公开（登录）/ 自身开关 / 所在分组（含祖先）公开 */
export function isPublic(key, r) {
  if (r && r.builtIn && r.public) return true;
  const m = memberships(key, r);
  if (m.public) return true;
  if (m.groupIds.some((gid) => groupPublic(gid))) return true;
  return false;
}
/** 路由生效鉴权方式：公开 → none；否则 自身设置 或 默认 */
export function authMode(key, r) {
  if (isPublic(key, r)) return 'none';
  const m = memberships(key, r);
  if (m.auth) return m.auth;
  return (state.config.defaults && state.config.defaults.auth) || 'session';
}
export function authLabel(mode) {
  return t('apihub.authMode.' + mode);
}
export function hasBody(method) {
  return method === 'POST' || method === 'PUT' || method === 'PATCH' || method === 'DELETE';
}
export function descendants(nodes, id) {
  const out = [id];
  let changed = true;
  while (changed) {
    changed = false;
    nodes.forEach((n) => {
      if (out.indexOf(n.id) === -1 && out.indexOf(n.parentId) !== -1) {
        out.push(n.id);
        changed = true;
      }
    });
  }
  return out;
}
export function treeChildren(nodes, parentId) {
  return nodes
    .filter((n) => (n.parentId || '') === (parentId || ''))
    .sort((a, b) => (a.sort || 0) - (b.sort || 0) || (a.name || '').localeCompare(b.name || ''));
}
export function rowsToObj(rows) {
  const out = {};
  (rows || []).forEach((row) => {
    const k = String(row.k || '').trim();
    if (k) out[k] = String(row.v == null ? '' : row.v);
  });
  return out;
}

export function tpl(k, sub) {
  let s = t(k);
  Object.keys(sub || {}).forEach((key) => {
    s = s.split('{' + key + '}').join(sub[key]);
  });
  return s;
}

/* ---------- 渲染辅助 ---------- */

export const METHOD_ORDER = { GET: 0, POST: 1, PUT: 2, PATCH: 3, DELETE: 4, HEAD: 5, OPTIONS: 6 };

export function methodClass(m) {
  return 'hub-method-' + String(m || 'GET').toLowerCase();
}

/** 尝试把文本美化为缩进 JSON；不是 JSON 返回 null（调用方回退原文） */
export function prettyJson(text) {
  if (typeof text !== 'string' || !text) return null;
  try {
    return JSON.stringify(JSON.parse(text), null, 2);
  } catch (e) {
    return null;
  }
}

/** JSON 语法高亮（仅转义 & < >，保留引号以便正则匹配字符串） */
export function highlightJson(text) {
  let src = viewPretty(text);
  const isJson = prettyJson(text) !== null;
  if (!isJson) src = String(text || '');
  src = src.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  if (!isJson) return src;
  return src.replace(
    /("(?:[^"\\]|\\.)*")(\s*:)?|\b(true|false)\b|\bnull\b|(-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)/g,
    (m, str, colon, boolv, nullv, num) => {
      if (str) return '<span class="hub-hl-str">' + str + '</span>' + (colon || '');
      if (boolv) return '<span class="hub-hl-bool">' + boolv + '</span>';
      if (nullv) return '<span class="hub-hl-null">' + nullv + '</span>';
      if (num) return '<span class="hub-hl-num">' + num + '</span>';
      return m;
    }
  );
}

/** 路由所属模块：/api/<模块>/... 取 api 后第一段，其余取路径第一段 */
export function moduleOf(r) {
  const segs = String(r.path || '/').split('/').filter(Boolean);
  if (!segs.length) return '';
  if (segs[0].toLowerCase() === 'api') return (segs[1] || '').toLowerCase();
  return segs[0].toLowerCase();
}

/** 基础筛选（模块/分组/标签/搜索）：与开关 chips 无关，列表与计数共用 */
export function matchesBase(r) {
  const key = routeKeyOf(r);
  const m = memberships(key, r);
  if (view.moduleFilter && moduleOf(r) !== view.moduleFilter) return false;
  if (view.groupFilter) {
    const gids = descendants(state.config.groups || [], view.groupFilter);
    if (!(m.groupIds || []).some((gid) => gids.indexOf(gid) !== -1)) return false;
  }
  if (view.tagFilter && view.tagFilter !== '__none__') {
    const tids = descendants(state.config.tags || [], view.tagFilter);
    if (!(m.tagIds || []).some((tid) => tids.indexOf(tid) !== -1)) return false;
  } else if (view.tagFilter === '__none__') {
    if ((m.tagIds || []).length) return false;
  }
  const q = (view.search || '').trim().toLowerCase();
  if (q) {
    const hay = (r.method + ' ' + r.path + ' ' + (m.name || '') + ' ' + (m.desc || r.desc || '')).toLowerCase();
    if (hay.indexOf(q) === -1) return false;
  }
  return true;
}

/** 各筛选开关命中数量（基础筛选之上各自独立，供角标显示） */
export function filterCounts() {
  const c = { all: 0, pub: 0, fav: 0, pin: 0, custom: 0 };
  (state.routes || []).forEach((r) => {
    if (!matchesBase(r)) return;
    c.all++;
    const key = routeKeyOf(r);
    const m = memberships(key, r);
    if (isPublic(key, r)) c.pub++;
    if (m.favorite) c.fav++;
    if (m.pinned) c.pin++;
    if (!r.builtIn) c.custom++;
  });
  return c;
}

/** 当前筛选条件下的路由列表（置顶优先，再按方法/路径排序） */
export function filteredRoutes() {
  return (state.routes || [])
    .filter((r) => {
      const key = routeKeyOf(r);
      const m = memberships(key, r);
      if (!matchesBase(r)) return false;
      if (view.favOnly && !m.favorite) return false;
      if (view.pubOnly && !isPublic(key, r)) return false;
      if (view.pinOnly && !m.pinned) return false;
      if (view.customOnly && r.builtIn) return false;
      return true;
    })
    .sort((a, b) => {
      const ma = memberships(routeKeyOf(a), a);
      const mb = memberships(routeKeyOf(b), b);
      if (!!ma.pinned !== !!mb.pinned) return ma.pinned ? -1 : 1;
      const oa = METHOD_ORDER[a.method] == null ? 9 : METHOD_ORDER[a.method];
      const ob = METHOD_ORDER[b.method] == null ? 9 : METHOD_ORDER[b.method];
      if (oa !== ob) return oa - ob;
      return (a.path || '').localeCompare(b.path || '');
    });
}

/** 分组/标签节点（含子孙）内的路由数量 */
export function treeCount(kind, id) {
  const nodes = kind === 'group' ? state.config.groups || [] : state.config.tags || [];
  const ids = descendants(nodes, id);
  let n = 0;
  (state.routes || []).forEach((r) => {
    const key = routeKeyOf(r);
    const m = memberships(key, r);
    const list = kind === 'group' ? m.groupIds : m.tagIds;
    if ((list || []).some((x) => ids.indexOf(x) !== -1)) n++;
  });
  return n;
}

/** 递归解码 JSON 字符串值（美化视图用：settings 等 KV 值以 JSON 字符串落库） */
export function decodeNested(value) {
  if (typeof value === 'string') {
    const t = value.trim();
    if (t && (t.charAt(0) === '{' || t.charAt(0) === '[')) {
      try {
        return decodeNested(JSON.parse(value));
      } catch (e) {
        return value;
      }
    }
    return value;
  }
  if (Array.isArray(value)) return value.map(decodeNested);
  if (value && typeof value === 'object') {
    const out = {};
    Object.keys(value).forEach((k) => {
      out[k] = decodeNested(value[k]);
    });
    return out;
  }
  return value;
}

/** 美化视图文本：解析 JSON → 递归解码嵌套字符串 → 缩进序列化 */
export function viewPretty(text) {
  try {
    return JSON.stringify(decodeNested(JSON.parse(text)), null, 2);
  } catch (e) {
    return prettyJson(text) || text;
  }
}

/** 解析响应文本为解码后的 JSON 值；非 JSON 返回 null */
export function jsonValue(text) {
  try {
    return decodeNested(JSON.parse(text));
  } catch (e) {
    return null;
  }
}

export function fmtCount(n) {
  return n > 99 ? '99+' : String(n);
}

export function statusClass(s) {
  if (s >= 200 && s < 300) return 'is-2xx';
  if (s >= 400 && s < 500) return 'is-4xx';
  if (s >= 500) return 'is-5xx';
  return 'is-err';
}

export function fmtSize(n) {
  if (!n && n !== 0) return '';
  if (n < 1024) return n + ' B';
  if (n < 1048576) return (n / 1024).toFixed(1) + ' KB';
  return (n / 1048576).toFixed(1) + ' MB';
}

export function resolveColorCss(name) {
  try {
    return color.resolveColor(name);
  } catch (e) {
    return '';
  }
}
