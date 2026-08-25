/**
 * hub-ops —— apihub 状态变更操作（公开/收藏/置顶/分组/标签/自定义路由/鉴权）。
 *
 * 与参考逐行对齐：toggle 系列、分组与标签 CRUD、自定义路由 CRUD、默认鉴权。
 * 渲染刷新经 renderFull / rerenderList / rerenderSideFilters（render 目标元素由
 * 视图 bindRoot 注入）。数据加载/历史持久化在 hub-load.js，路由选择/在线运行在
 * hub-run.js，公共组件装配在 hub-components.js。
 */

import {
  state,
  view,
  t,
  toast,
  api,
  uid,
  findRoute,
  overrideOf,
  customById,
  memberships,
  groupById,
  tagById,
  descendants,
} from './hub-state.js';
import { groupTree } from '../../../../shared/components/composed/group-tree.js';
import { pageHtml, sideSectionsHtml } from './hub-render.js';
import { routesHtml } from './hub-render-rows.js';
import { ensureTagTree } from './hub-components.js';

/* ---------- 渲染目标（视图挂载时注入） ---------- */
let rootEl = null;
export function bindRoot(el) {
  rootEl = el;
}

/** 全量重渲染（状态变更后） */
export function renderFull() {
  if (!rootEl) return;
  rootEl.innerHTML = pageHtml();
}

/** 仅刷新中间列表（搜索输入时避免抢焦点） */
export function rerenderList() {
  const body = document.querySelector('[data-hub-list-body]');
  if (body) body.innerHTML = routesHtml();
}

/** 仅刷新左侧筛选区（分组/标签激活态） */
export function rerenderSideFilters() {
  const side = document.querySelector('[data-hub-side]');
  if (side) side.innerHTML = sideSectionsHtml();
}

/* ---------- 持久化（防抖） ---------- */
let saveTimer = null;
export function persist() {
  if (!state.loaded) return;
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    saveTimer = null;
    api
      .saveConfig(state.config, state.secrets)
      .then(() => {
        toast(t('apihub.saved'));
      })
      .catch((e) => {
        toast((e && e.data && e.data.message) || t('apihub.saveFailed'), 'error');
      });
  }, 300);
}

/* ---------- 配置变更操作 ---------- */
function patchRoute(key, patch) {
  overrideOf(key);
  Object.keys(patch).forEach((k) => {
    state.config.routes[key][k] = patch[k];
  });
  persist();
}
function patchCustom(id, patch) {
  const c = customById(id);
  if (!c) return;
  Object.keys(patch).forEach((k) => {
    c[k] = patch[k];
  });
  persist();
}
export function toggleRoutePublic(key) {
  const r = findRoute(key);
  if (r && r.builtIn && r.public) return; // 内置强制公开路由（登录）不可关闭
  const next = !memberships(key, r).public;
  if (r && !r.builtIn) patchCustom(r.id, { public: next });
  else patchRoute(key, { public: next });
  renderFull();
}
export function toggleFav(key) {
  const r = findRoute(key);
  if (r && !r.builtIn) patchCustom(r.id, { favorite: !customById(r.id).favorite });
  else patchRoute(key, { favorite: !memberships(key, r).favorite });
  renderFull();
}
export function togglePin(key) {
  const r = findRoute(key);
  if (r && !r.builtIn) patchCustom(r.id, { pinned: !customById(r.id).pinned });
  else patchRoute(key, { pinned: !memberships(key, r).pinned });
  renderFull();
}
export function toggleRouteGroup(key, gid) {
  const r = findRoute(key);
  const m = memberships(key, r);
  const next = m.groupIds.slice();
  const idx = next.indexOf(gid);
  if (idx === -1) next.push(gid);
  else next.splice(idx, 1);
  if (r && !r.builtIn) patchCustom(r.id, { groupIds: next });
  else patchRoute(key, { groupIds: next });
  closeDropdowns();
  renderFull();
}
export function toggleRouteTag(key, tid) {
  const r = findRoute(key);
  const m = memberships(key, r);
  const next = m.tagIds.slice();
  const idx = next.indexOf(tid);
  if (idx === -1) next.push(tid);
  else next.splice(idx, 1);
  if (r && !r.builtIn) patchCustom(r.id, { tagIds: next });
  else patchRoute(key, { tagIds: next });
  closeDropdowns();
  renderFull();
}

export function addGroup(name, parentId) {
  const g = state.config.groups;
  g.push({ id: uid('g'), name, parentId: parentId || '', public: false, sort: g.length });
  persist();
  renderFull();
}
export function renameGroup(id, name) {
  const g = groupById(id);
  if (g) {
    g.name = name;
    persist();
    renderFull();
  }
}
export function deleteGroup(id) {
  const g = state.config.groups;
  const removeIds = descendants(g, id);
  state.config.groups = g.filter((x) => removeIds.indexOf(x.id) === -1);
  [state.config.routes, state.config.customRoutes].forEach((coll) => {
    if (!coll) return;
    if (Array.isArray(coll)) {
      coll.forEach((c) => {
        c.groupIds = (c.groupIds || []).filter((gid) => removeIds.indexOf(gid) === -1);
      });
    } else {
      Object.keys(coll).forEach((key) => {
        coll[key].groupIds = (coll[key].groupIds || []).filter((gid) => removeIds.indexOf(gid) === -1);
      });
    }
  });
  if (view.groupFilter && removeIds.indexOf(view.groupFilter) !== -1) view.groupFilter = null;
  persist();
  renderFull();
}
export function toggleGroupPublic(id) {
  const g = groupById(id);
  if (!g) return;
  const on = !g.public;
  g.public = on;
  if (on) {
    // 父级公开 → 全部子孙组强制公开（与 server 端级联一致）
    descendants(state.config.groups, id).forEach((did) => {
      const d = groupById(did);
      if (d) d.public = true;
    });
  }
  persist();
  renderFull();
}
/** 拖拽/移动到目标分组（zone: before/after/inside；targetId 空 → 根） */
export function moveGroup(id, targetId, zone) {
  const list = state.config.groups || [];
  const g = groupById(id);
  if (!g) return;
  const t = targetId ? groupById(targetId) : null;
  if (t && descendants(list, id).indexOf(t.id) !== -1) {
    toast(t('apihub.noDrop'), 'error');
    return;
  }
  const next = groupTree.moveNode(list, id, targetId, zone);
  if (!next) return; // 无效目标
  state.config.groups = next;
  persist();
  renderFull();
}
export function setGroupIcon(id, iconName) {
  const g = groupById(id);
  if (!g) return;
  g.icon = iconName || '';
  persist();
  renderFull();
}
export function setGroupColor(id, colorVal) {
  const g = groupById(id);
  if (!g) return;
  g.color = colorVal || '';
  persist();
  renderFull();
}

/* ---------- 标签：扁平彩色标签（id/name/color） ---------- */

/** 重绘打开的标签 Popover（创建/重命名/删除/改色后保持勾选与列表最新） */
function refreshTagPopover() {
  const pop = document.querySelector('[data-hub-tagpop]');
  if (!pop) return;
  const key = pop.getAttribute('data-hub-tagpop');
  const r = findRoute(key);
  if (!r) return;
  ensureTagTree().setPickerSearch('');
  pop.innerHTML = ensureTagTree().pickerHtml(memberships(key, r).tagIds || []);
}
export function addTag(name, colorVal) {
  const tags = state.config.tags;
  tags.push({ id: uid('t'), name, color: colorVal || '', sort: tags.length });
  persist();
  renderFull();
  refreshTagPopover();
}
export function renameTag(id, name, colorVal) {
  const tg = tagById(id);
  if (tg) {
    tg.name = name;
    if (arguments.length > 2) tg.color = colorVal || '';
    persist();
    renderFull();
    refreshTagPopover();
  }
}
export function deleteTag(id) {
  const tags = state.config.tags;
  state.config.tags = tags.filter((x) => x.id !== id);
  [state.config.routes, state.config.customRoutes].forEach((coll) => {
    if (!coll) return;
    if (Array.isArray(coll)) {
      coll.forEach((c) => {
        c.tagIds = (c.tagIds || []).filter((tid) => tid !== id);
      });
    } else {
      Object.keys(coll).forEach((key) => {
        coll[key].tagIds = (coll[key].tagIds || []).filter((tid) => tid !== id);
      });
    }
  });
  if (view.tagFilter === id) view.tagFilter = null;
  persist();
  renderFull();
  refreshTagPopover();
}
export function setTagColor(id, colorVal) {
  const tg = tagById(id);
  if (tg) {
    tg.color = colorVal || '';
    persist();
    renderFull();
    refreshTagPopover();
  }
}

export function setRouteAuth(key, mode) {
  const r = findRoute(key);
  if (r && !r.builtIn) patchCustom(r.id, { auth: mode });
  else patchRoute(key, { auth: mode });
  persist();
}
export function setRouteApiKey(key, value) {
  const r = findRoute(key);
  const secretKey = r && !r.builtIn ? 'cr:' + r.id : key;
  if (value) state.secrets.apiKeys[secretKey] = value;
  else delete state.secrets.apiKeys[secretKey];
  persist();
}
export function apiKeyOf(key) {
  const r = findRoute(key);
  const secretKey = r && !r.builtIn ? 'cr:' + r.id : key;
  return state.secrets.apiKeys[secretKey] || state.secrets.defaultApiKey || '';
}

export function setDefaultAuth(mode) {
  state.config.defaults = state.config.defaults || {};
  state.config.defaults.auth = mode;
  persist();
  renderFull();
}
export function setDefaultApiKey(value) {
  if (value) state.secrets.defaultApiKey = value;
  else delete state.secrets.defaultApiKey;
  persist();
}

export function addCustomRoute(data) {
  state.config.customRoutes.push({
    id: uid('cr'),
    method: data.method,
    path: data.path,
    name: data.name || '',
    desc: data.desc || '',
    responseType: data.responseType || 'echo',
    staticStatus: data.staticStatus || 200,
    staticBody: data.staticBody,
    auth: '',
    public: false,
    favorite: false,
    pinned: false,
    groupIds: [],
    tagIds: [],
  });
  persist();
  renderFull();
}
export function updateCustomRoute(id, data) {
  const c = customById(id);
  if (!c) return;
  c.method = data.method;
  c.path = data.path;
  c.name = data.name || '';
  c.desc = data.desc || '';
  c.responseType = data.responseType || 'echo';
  c.staticStatus = data.staticStatus || 200;
  c.staticBody = data.staticBody;
  persist();
  renderFull();
}
export function deleteCustomRoute(id) {
  state.config.customRoutes = state.config.customRoutes.filter((c) => c.id !== id);
  if (view.selected === 'cr:' + id) {
    view.selected = null;
    view.run = null;
  }
  persist();
  renderFull();
}

/* ---------- 关闭下拉 ---------- */
export function closeDropdowns() {
  document.querySelectorAll('[data-dropdown-menu]').forEach((m) => {
    m.classList.remove('open');
  });
  document.querySelectorAll('[data-dropdown-trigger]').forEach((tr) => {
    tr.removeAttribute('aria-expanded');
  });
}
