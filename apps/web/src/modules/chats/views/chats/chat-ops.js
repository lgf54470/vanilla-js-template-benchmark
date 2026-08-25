/**
 * chat-ops —— 数据加载/持久化 + 会话 CRUD + 参数变更 + 分组/标签 CRUD。
 *
 * 移植自参考项目 module.js 的「数据加载 / 持久化」「会话 CRUD 操作」「参数变更」
 * 「分组 / 标签 CRUD」节。所有请求经 chat-api（core/api-client）。
 * 注：参考用浏览器存储持久化上次选中会话；本项目禁止模块直读写浏览器存储
 * （边界检查拦截），改由模块级 state 单例在会话内保留（跨挂载有效），
 * 刷新页面后回到「选中第一会话」的默认行为。
 */

import { state, uid, nowIso, L, api, toast, logger, defaults } from './chat-state.js';
import { rerender, rerenderList, focusComposer } from './chat-render.js';
import { groupTree } from '../../../../shared/components/composed/group-tree.js';

let configTimer = null;
let convTimer = null;
/** 上次选中会话 id（模块级内存态，替代参考的浏览器存储持久化）。 */
let lastSelectedId = '';

/* ---------- 数据加载 / 持久化 ---------- */
export function load() {
  state.error = null;
  api()
    .getState()
    .then((data) => {
      state.config = data.config || null;
      state.secrets = data.secrets || { providerKeys: {}, searchKeys: {} };
      state.conversations = data.conversations || [];
      state.loaded = true;
      state.active = defaults();
      applyHashSelection();
      if (!state.selectedId && state.conversations.length) {
        const first = state.conversations[0];
        state.selectedId = first.id;
        loadConversation(first.id);
      } else if (state.selectedId) {
        loadConversation(state.selectedId);
      } else {
        state.conv = null;
        rerender();
      }
    })
    .catch((e) => {
      state.error = (e && e.message) || '加载失败';
      rerender();
    });
}

function applyHashSelection() {
  const h = window.location.hash || '';
  const m = /[?&]c=([^&]+)/.exec(h);
  if (!m) return;
  const id = decodeURIComponent(m[1]);
  if (id && state.conversations.some((c) => c.id === id)) {
    state.selectedId = id;
  }
}

export function loadConversation(id) {
  api()
    .listConversations(id)
    .then((data) => {
      state.conv = data.conversation || null;
      if (state.conv) {
        state.selectedId = state.conv.id;
        state.active = activeFromConv(state.conv);
      }
      persistSelection();
      rerender();
    })
    .catch(() => {
      state.conv = null;
      rerender();
    });
}

export function activeFromConv(conv) {
  // 三级继承：全局默认 + 该会话供应商的覆盖（defaults(provider)）为底层，会话 params 覆盖最高
  const d = defaults(conv.provider);
  return {
    provider: conv.provider || d.provider,
    model: conv.model || d.model,
    params: Object.assign({}, d.params, conv.params || {}),
    promptId: conv.promptId || d.promptId,
    thinking: d.thinking,
    webSearch: d.webSearch,
    webSearchProvider: d.webSearchProvider,
    mcpEnabled: d.mcpEnabled,
  };
}

export function persistConfig() {
  if (!state.loaded) return;
  if (configTimer) clearTimeout(configTimer);
  configTimer = setTimeout(() => {
    configTimer = null;
    api()
      .saveConfig(state.config, state.secrets)
      .catch((e) => {
        if (e && e.status !== 401) logger()?.warn('chats', '配置保存失败', e);
      });
  }, 400);
}

export function saveConversation(conv) {
  if (!conv) return;
  if (convTimer) clearTimeout(convTimer);
  convTimer = setTimeout(() => {
    convTimer = null;
    api()
      .saveConversation(conv)
      .then(() => refreshConversationMeta())
      .catch((e) => {
        if (e && e.status !== 401) logger()?.warn('chats', '会话保存失败', e);
      });
  }, 300);
}

function refreshConversationMeta() {
  if (!state.loaded) return;
  api()
    .listConversations()
    .then((data) => {
      state.conversations = data.conversations || [];
      rerenderList();
    })
    .catch(() => {});
}

export function persistSelection() {
  lastSelectedId = state.selectedId || '';
}
export function restoreSelection() {
  return lastSelectedId;
}

/* ---------- 会话 CRUD 操作 ---------- */
export function findMsg(conv, id) {
  for (let i = 0; i < conv.messages.length; i++) if (conv.messages[i].id === id) return { index: i, msg: conv.messages[i] };
  return null;
}

export function newConversation() {
  const c = {
    id: uid('conv'),
    title: '新对话',
    groupId: state.groupFilter || '',
    tagIds: state.tagFilter ? [state.tagFilter] : [],
    favorite: false,
    pinned: false,
    archived: false,
    provider: state.active.provider,
    model: state.active.model,
    promptId: state.active.promptId,
    params: Object.assign({}, state.active.params),
    messages: [],
    createdAt: nowIso(),
    updatedAt: nowIso(),
  };
  state.selectedId = c.id;
  state.conv = c;
  state.active = activeFromConv(c);
  state.conversations.unshift({
    id: c.id, title: c.title, groupId: c.groupId, tagIds: c.tagIds,
    favorite: false, pinned: false, archived: false, preview: '', messageCount: 0,
    provider: c.provider, model: c.model, createdAt: c.createdAt, updatedAt: c.updatedAt,
  });
  persistSelection();
  saveConversation(c);
  rerender();
  focusComposer();
}

export function selectConversation(id) {
  if (state.streaming && state.streamConvId === state.selectedId) return;
  state.selectedId = id;
  loadConversation(id);
}

export function deleteConv(ids) {
  api()
    .deleteConversations(ids)
    .then(() => {
      toast('已删除');
      state.conversations = state.conversations.filter((c) => ids.indexOf(c.id) === -1);
      if (ids.indexOf(state.selectedId) !== -1) {
        state.selectedId = null;
        state.conv = null;
        if (state.conversations.length) selectConversation(state.conversations[0].id);
      }
      persistSelection();
      rerender();
    })
    .catch((e) => {
      toast((e && e.message) || '删除失败', 'error');
    });
}

export function patchConv(id, patch, opts) {
  let meta = null;
  for (let i = 0; i < state.conversations.length; i++) if (state.conversations[i].id === id) { meta = state.conversations[i]; break; }
  if (meta) {
    Object.keys(patch).forEach((k) => { meta[k] = patch[k]; });
  }
  if (state.conv && state.conv.id === id) {
    Object.keys(patch).forEach((k) => { state.conv[k] = patch[k]; });
    saveConversation(state.conv);
  } else if (meta) {
    // 非当前会话:仅推送元数据补丁,后端按已有行合并,保留消息
    saveConversation({
      id: meta.id,
      title: meta.title,
      groupId: meta.groupId,
      tagIds: meta.tagIds,
      favorite: meta.favorite,
      pinned: meta.pinned,
      archived: meta.archived,
    });
  }
  if (!opts || !opts.noRerender) rerender();
}

export function toggleConvFlag(id, flag) {
  let conv = null;
  for (let i = 0; i < state.conversations.length; i++) if (state.conversations[i].id === id) conv = state.conversations[i];
  if (!conv) return;
  const next = !conv[flag];
  const p = {};
  p[flag] = next;
  patchConv(id, p);
}

/* ---------- 参数变更 ---------- */
export function setActiveParam(key, value) {
  if (!state.active) return;
  state.active[key] = value;
  // 会话级字段写入会话,全局字段写入 defaults
  if (key === 'provider' || key === 'model' || key === 'promptId') {
    if (state.conv) {
      state.conv[key] = value;
      saveConversation(state.conv);
    } else {
      state.config.defaults[key] = value;
      persistConfig();
    }
  } else if (key === 'thinking' || key === 'webSearch' || key === 'webSearchProvider' || key === 'mcpEnabled') {
    state.config.defaults[key] = value;
    persistConfig();
  }
}
export function setActiveParamDeep(key, value) {
  state.active.params[key] = value;
  if (state.conv) {
    state.conv.params = Object.assign({}, state.conv.params, state.active.params);
    saveConversation(state.conv);
  } else {
    state.config.defaults.params = Object.assign({}, state.config.defaults.params, state.active.params);
    persistConfig();
  }
}

/* ---------- 分组 / 标签 CRUD ---------- */
export function addGroup(name, parentId) {
  state.config.groups = (state.config.groups || []).concat([
    { id: uid('g'), name, parentId: parentId || '', sort: 0, color: '', icon: '' },
  ]);
  persistConfig();
  rerenderList();
}
export function renameGroup(id, name) {
  state.config.groups = (state.config.groups || []).map((g) => (g.id === id ? Object.assign({}, g, { name }) : g));
  persistConfig();
  rerenderList();
}
export function moveGroup(id, targetId, zone) {
  const next = groupTree.moveNode(state.config.groups || [], id, targetId, zone);
  if (!next) return;
  state.config.groups = next;
  persistConfig();
  rerenderList();
}
export function setGroupIcon(id, iconName) {
  state.config.groups = (state.config.groups || []).map((g) => (g.id === id ? Object.assign({}, g, { icon: iconName || '' }) : g));
  persistConfig();
  rerenderList();
}
export function setGroupColor(id, color) {
  state.config.groups = (state.config.groups || []).map((g) => (g.id === id ? Object.assign({}, g, { color: color || '' }) : g));
  persistConfig();
  rerenderList();
}
export function deleteGroup(id) {
  // 收集自身 + 全部子孙分组
  const ids = [id];
  let changed = true;
  while (changed) {
    changed = false;
    (state.config.groups || []).forEach((g) => {
      if (ids.indexOf(g.id) === -1 && ids.indexOf(g.parentId) !== -1) {
        ids.push(g.id);
        changed = true;
      }
    });
  }
  state.config.groups = (state.config.groups || []).filter((g) => ids.indexOf(g.id) === -1);
  // 解除会话引用并持久化
  state.conversations.forEach((c) => {
    if (ids.indexOf(c.groupId) !== -1) persistConvMeta(c);
  });
  if (state.groupFilter && ids.indexOf(state.groupFilter) !== -1) state.groupFilter = null;
  persistConfig();
  rerenderList();
}
export function addTag(name, color) {
  state.config.tags = (state.config.tags || []).concat([
    { id: uid('t'), name, color: color || '', sort: 0 },
  ]);
  persistConfig();
  rerenderList();
}
export function renameTag(id, name, color) {
  state.config.tags = (state.config.tags || []).map((t) =>
    t.id === id ? Object.assign({}, t, { name, color: color != null ? color : t.color }) : t
  );
  persistConfig();
  rerenderList();
}
export function setTagColor(id, color) {
  state.config.tags = (state.config.tags || []).map((t) => (t.id === id ? Object.assign({}, t, { color: color || '' }) : t));
  persistConfig();
  rerenderList();
}
export function deleteTag(id) {
  state.config.tags = (state.config.tags || []).filter((t) => t.id !== id);
  // 从所有会话移除并持久化
  state.conversations.forEach((c) => {
    if ((c.tagIds || []).indexOf(id) !== -1) {
      const ids = (c.tagIds || []).filter((x) => x !== id);
      c.tagIds = ids;
      persistConvMeta(c);
    }
  });
  if (state.tagFilter === id) state.tagFilter = null;
  persistConfig();
  rerenderList();
}
/** 会话元数据直接落库(绕过防抖,批量场景避免只保存最后一条) */
export function persistConvMeta(c) {
  api()
    .saveConversation({
      id: c.id,
      title: c.title,
      groupId: c.groupId,
      tagIds: c.tagIds,
      favorite: c.favorite,
      pinned: c.pinned,
      archived: c.archived,
    })
    .catch((e) => {
      if (e && e.status !== 401) logger()?.warn('chats', '会话元数据保存失败', e);
    });
}
