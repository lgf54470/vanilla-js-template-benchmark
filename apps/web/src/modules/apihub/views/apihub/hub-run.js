/**
 * hub-run —— apihub 路由选择 + 请求构建与在线运行。
 *
 * 自 hub-ops 拆出（≤500 行）：selectRoute（按生效鉴权方式预填认证头）、
 * buildUrl（query 行 → 编码 URL）、runRequest（rawRequest 跑请求，记录耗时/
 * 响应头/大小/文本，写入历史）、rerunHistory（从历史回放）。
 */

import { view, t, toast, api, getSession, authMode, hasBody, rowsToObj, findRoute } from './hub-state.js';
import { renderFull, apiKeyOf } from './hub-ops.js';
import { persistHistory } from './hub-load.js';

/* ---------- 路由选择 + 运行 ---------- */
export function selectRoute(key, r, silent) {
  r = r || findRoute(key);
  if (!r) return;
  view.selected = key;
  view.req = {
    method: r.method,
    path: r.path,
    params: [{ k: '', v: '' }],
    headers: [{ k: '', v: '' }],
    body: '',
  };
  // 按生效鉴权方式预填认证头（公开/全局密码需要用户自行补充）
  const mode = authMode(key, r);
  const token = getSession() ? getSession().token : null;
  if (mode === 'session' && token) {
    view.req.headers = [{ k: 'x-auth-password', v: token }, { k: '', v: '' }];
  } else if (mode === 'bearer' && token) {
    view.req.headers = [{ k: 'Authorization', v: 'Bearer ' + token }, { k: '', v: '' }];
  } else if (mode === 'global-password') {
    view.req.headers = [{ k: 'x-auth-password', v: '' }, { k: '', v: '' }];
  } else if (mode === 'api-key') {
    view.req.headers = [{ k: 'x-api-key', v: apiKeyOf(key) }, { k: '', v: '' }];
  }
  if (!silent) renderFull();
}

function buildUrl() {
  const qs = rowsToObj(view.req.params);
  const keys = Object.keys(qs);
  if (!keys.length) return view.req.path;
  const parts = keys.map((k) => encodeURIComponent(k) + '=' + encodeURIComponent(qs[k]));
  return view.req.path + (view.req.path.indexOf('?') === -1 ? '?' : '&') + parts.join('&');
}

export function runRequest() {
  const req = view.req;
  if (!req.path || req.path.charAt(0) !== '/') {
    toast(t('apihub.pathRequired'), 'error');
    return;
  }
  const headers = rowsToObj(req.headers);
  const url = buildUrl();
  const started = performance.now();
  view.running = true;
  renderFull();

  const opts = { method: req.method, headers, body: undefined };
  if (hasBody(req.method) && req.body) {
    if (!headers['content-type'] && !headers['Content-Type']) {
      opts.headers['Content-Type'] = 'application/json';
    }
    opts.body = req.body;
  }

  api
    .rawRequest(url, opts)
    .then((res) => {
      return res.text().then((text) => {
        const timeMs = Math.round(performance.now() - started);
        let size = 0;
        try {
          size = new Blob([text]).size;
        } catch (e) {
          size = text.length;
        }
        const hdrs = [];
        if (res.headers && typeof res.headers.forEach === 'function') {
          res.headers.forEach((v, k) => {
            hdrs.push([k, v]);
          });
        }
        view.run = {
          status: res.status,
          statusText: res.statusText || '',
          timeMs,
          size,
          headers: hdrs,
          text,
        };
        view.history.unshift({ method: req.method, path: url, status: res.status, ts: Date.now() });
        view.history = view.history.slice(0, 20);
        persistHistory();
      });
    })
    .catch((e) => {
      view.run = {
        status: 0,
        statusText: 'Error',
        timeMs: Math.round(performance.now() - started),
        size: 0,
        headers: [],
        text: String((e && e.message) || e),
      };
    })
    .then(() => {
      view.running = false;
      renderFull();
    });
}

export function rerunHistory(item) {
  const m = /^(GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS)\s+(\/.*)$/.exec(item.path);
  view.req.method = (m && m[1]) || 'GET';
  const path = (m && m[2]) || item.path;
  const qIdx = path.indexOf('?');
  if (qIdx !== -1) {
    view.req.path = path.slice(0, qIdx);
    const qs = path.slice(qIdx + 1).split('&');
    view.req.params = qs.map((pair) => {
      const kv = pair.split('=');
      return { k: decodeURIComponent(kv[0] || ''), v: decodeURIComponent(kv[1] || '') };
    });
  } else {
    view.req.path = path;
    view.req.params = [{ k: '', v: '' }];
  }
  runRequest();
}
