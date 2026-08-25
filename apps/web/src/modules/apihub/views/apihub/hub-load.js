/**
 * hub-load —— apihub 数据加载 / 历史持久化 / 复制分享链接。
 *
 * 自 hub-ops 拆出（≤500 行）：load（首次拉取 state/config/secrets/history +
 * 深链 #r= 选择）、persistHistory（防抖写历史，沿用参考的静默失败语义）、
 * copyLink/copyText/fallbackCopy（剪贴板 + 兜底 textarea）。
 */

import { state, view, t, toast, api, findRoute, logger } from './hub-state.js';
import { renderFull } from './hub-ops.js';
import { selectRoute } from './hub-run.js';

/* ---------- 数据加载 ---------- */
export function load() {
  api
    .getState()
    .then((data) => {
      state.routes = data.routes || [];
      state.config = data.config || null;
      state.secrets = data.secrets || { apiKeys: {} };
      view.history = (data.history || []).slice(0, 20);
      if (!state.config) {
        state.config = {
          version: 1,
          defaults: { auth: 'session' },
          groups: [],
          tags: [],
          routes: {},
          customRoutes: [],
        };
      }
      if (!state.config.defaults) state.config.defaults = { auth: 'session' };
      if (!state.config.routes) state.config.routes = {};
      if (!state.config.customRoutes) state.config.customRoutes = [];
      if (!state.secrets.apiKeys) state.secrets.apiKeys = {};
      state.loaded = true;
      state.error = null;
      applyHashSelection();
      renderFull();
    })
    .catch((e) => {
      state.error = e && e.message ? e.message : 'failed';
      renderFull();
    });
}

/** 深链：打开 #/apihub?r=<key> 时自动选中对应路由 */
function applyHashSelection() {
  const h = window.location.hash || '';
  const m = /[?&]r=([^&]+)/.exec(h);
  if (!m) {
    view.lastHashSel = null;
    return;
  }
  const key = decodeURIComponent(m[1]);
  if (key === view.lastHashSel) return;
  view.lastHashSel = key;
  const r = findRoute(key);
  if (r) selectRoute(key, r, true);
}

/* ---------- 请求历史持久化（防抖，沿用配置保存的失败提示） ---------- */
let historyTimer = null;
function persistHistory() {
  if (historyTimer) clearTimeout(historyTimer);
  historyTimer = setTimeout(() => {
    historyTimer = null;
    if (!api) return;
    api
      .saveHistory((view.history || []).slice(0, 20))
      .then(() => {})
      .catch((e) => {
        if (e && e.status !== 401) logger.warn('apihub history persist failed', e);
      });
  }, 300);
}
export { persistHistory };

/* ---------- 复制分享链接 ---------- */
export function copyLink(key) {
  copyText(location.origin + location.pathname + '#/apihub?r=' + encodeURIComponent(key));
}
export function copyText(text, hint) {
  const done = () => {
    toast(hint || t('apihub.shareHint'));
  };
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(text).then(done, () => {
      fallbackCopy(text, done);
    });
  } else {
    fallbackCopy(text, done);
  }
}
function fallbackCopy(text, done) {
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    document.body.removeChild(ta);
    done();
  } catch (e) {
    toast(t('apihub.saveFailed'), 'error');
  }
}
