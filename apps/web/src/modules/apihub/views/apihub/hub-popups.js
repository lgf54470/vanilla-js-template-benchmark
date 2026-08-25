/**
 * hub-popups —— apihub 弹窗 / 浮层（自研 Dialog：confirmDialog / 鉴权设置 /
 * 自定义路由表单；路由右键菜单 body 级 fixed 浮层；标签 Popover 锚定定位）。
 * 移植自参考 module.js 弹窗节，禁用 window.prompt/confirm。
 */

import {
  state,
  t,
  icon,
  esc,
  escAttr,
  authLabel,
  memberships,
  findRoute,
  customById,
  methodClass,
  resolveColorCss,
  toast,
} from './hub-state.js';

import {
  apiKeyOf,
  setDefaultAuth,
  setRouteAuth,
  setRouteApiKey,
  addCustomRoute,
  updateCustomRoute,
  closeDropdowns,
  renderFull,
} from './hub-ops.js';
import { ensureTagTree } from './hub-components.js';
import { copyText } from './hub-load.js';

/* ---------- 弹窗（自研，类 shadcn Dialog；禁用 window.prompt/confirm） ---------- */
export function openDialog(opts) {
  closeDialog();
  const overlay = document.createElement('div');
  overlay.className = 'hub-overlay';
  overlay.setAttribute('data-hub-overlay', '');
  overlay.innerHTML =
    '<div class="hub-dialog">' +
    '<div class="hub-dialog-head">' +
    '<div><div class="hub-dialog-title">' +
    opts.title +
    '</div>' +
    (opts.desc ? '<div class="hub-dialog-desc">' + opts.desc + '</div>' : '') +
    '</div>' +
    '<button type="button" class="hub-dialog-close" data-hub-dlg-close aria-label="' +
    t('apihub.cancel') +
    '">' +
    icon('x') +
    '</button>' +
    '</div>' +
    '<div class="hub-dialog-body">' +
    opts.body +
    '</div>' +
    '<div class="hub-dialog-foot">' +
    opts.foot +
    '</div>' +
    '</div>';
  document.body.appendChild(overlay);
  overlay.addEventListener('click', (e) => {
    if (e.target === overlay) closeDialog();
  });
  return overlay;
}

export function closeDialog() {
  const ov = document.querySelector('[data-hub-overlay]');
  if (ov) ov.remove();
}

export function confirmDialog(title, msg, okLabel, onOk, danger) {
  const overlay = openDialog({
    title,
    desc: msg,
    body: '',
    foot:
      '<button type="button" class="hub-btn hub-btn-outline" data-hub-dlg-close>' +
      t('apihub.cancel') +
      '</button>' +
      '<button type="button" class="hub-btn ' +
      (danger ? 'hub-btn-danger' : 'hub-btn-primary') +
      '" data-hub-dlg-ok>' +
      (okLabel || t('apihub.confirm')) +
      '</button>',
  });
  overlay.querySelector('[data-hub-dlg-ok]').addEventListener('click', () => {
    closeDialog();
    onOk();
  });
}

/** 鉴权设置弹窗（默认 / 单路由共用） */
export function authDialog(key) {
  const isDefault = key === '__default__';
  const r = isDefault ? null : findRoute(key);
  let cur = isDefault
    ? (state.config.defaults && state.config.defaults.auth) || 'session'
    : memberships(key, r).auth || (state.config.defaults && state.config.defaults.auth) || 'session';
  if (cur === 'none') cur = 'session'; // 公开是开关效果，弹窗展示底层鉴权方式
  const body =
    '<div class="hub-form">' +
    '<div class="hub-field"><label>' +
    t('apihub.auth') +
    '</label>' +
    '<div class="hub-auth-options">' +
    ['none', 'session', 'bearer', 'global-password', 'api-key']
      .map((m) => {
        return (
          '<label class="hub-auth-opt' +
          (cur === m ? ' is-on' : '') +
          '" data-hub-authpick="' +
          m +
          '">' +
          '<span class="hub-radio-dot"></span>' +
          '<span class="hub-auth-opt-main">' +
          '<span class="hub-auth-opt-title">' +
          authLabel(m) +
          '</span>' +
          '</span>' +
          '</label>'
        );
      })
      .join('') +
    '</div></div>' +
    (isDefault
      ? ''
      : '<input type="password" class="hub-input" data-hub-apikey placeholder="' +
        t('apihub.apiKeyPlaceholder') +
        '" value="' +
        escAttr(apiKeyOf(key)) +
        '" style="display:none" />') +
    '</div>';
  const overlay = openDialog({
    title: isDefault ? t('apihub.authDefaults') : esc(r ? r.method + ' ' + r.path : key),
    desc: isDefault ? t('apihub.authDefaultsDesc') : '',
    body,
    foot:
      '<button type="button" class="hub-btn hub-btn-outline" data-hub-dlg-close>' +
      t('apihub.cancel') +
      '</button>' +
      '<button type="button" class="hub-btn hub-btn-primary" data-hub-dlg-ok>' +
      t('apihub.save') +
      '</button>',
  });
  let picked = cur;
  overlay.addEventListener('click', (e) => {
    const opt = e.target.closest ? e.target.closest('[data-hub-authpick]') : null;
    if (!opt) return;
    picked = opt.getAttribute('data-hub-authpick');
    overlay.querySelectorAll('[data-hub-authpick]').forEach((el) => {
      el.classList.toggle('is-on', el === opt);
    });
    const keyInput = overlay.querySelector('[data-hub-apikey]');
    if (keyInput) keyInput.style.display = picked === 'api-key' ? '' : 'none';
  });
  overlay.querySelector('[data-hub-dlg-ok]').addEventListener('click', () => {
    const keyInput = overlay.querySelector('[data-hub-apikey]');
    if (isDefault) {
      setDefaultAuth(picked);
    } else {
      setRouteAuth(key, picked);
      if (keyInput) {
        if (keyInput.value) setRouteApiKey(key, keyInput.value);
        else if (picked === 'api-key') {
          toastMsg(t('apihub.apiKeyPlaceholder'), 'error');
          return;
        } else setRouteApiKey(key, '');
      }
    }
    closeDialog();
    renderFull();
  });
}

let dialogMethod = 'GET';

/** 自定义路由表单（新建/编辑） */
export function routeFormDialog(editKey) {
  const edit = editKey ? findRoute(editKey) : null;
  const c = edit ? customById(edit.id) : null;
  dialogMethod = c ? c.method : 'GET';
  let ftype = c ? c.responseType || 'echo' : 'echo';
  const body =
    '<div class="hub-form">' +
    '<div class="hub-field"><label>' +
    t('apihub.routeName') +
    '</label><input type="text" class="hub-input" data-hub-f-name placeholder="' +
    t('apihub.routeNamePlaceholder') +
    '" value="' +
    escAttr(c ? c.name : '') +
    '" /></div>' +
    '<div class="hub-field"><label>' +
    t('apihub.description') +
    '</label><input type="text" class="hub-input" data-hub-f-desc placeholder="' +
    t('apihub.routeDescPlaceholder') +
    '" value="' +
    escAttr(c ? c.desc : '') +
    '" /></div>' +
    '<div class="hub-field"><label>' +
    t('apihub.method') +
    '</label>' +
    '<div class="hub-method-select" data-dropdown>' +
    '<button type="button" data-dropdown-trigger style="width:100%;color:var(--foreground)">' +
    '<span data-hub-f-method-label>' +
    dialogMethod +
    '</span>' +
    icon('chevron-down', 'size-3') +
    '</button>' +
    '<div class="hub-dd-menu" data-dropdown-menu style="left:0;right:auto;min-width:6.5rem">' +
    ['GET', 'POST', 'PUT', 'PATCH', 'DELETE']
      .map((m) => {
        return (
          '<button type="button" class="hub-dd-item" data-hub-f-method="' +
          m +
          '">' +
          '<span class="hub-method ' +
          methodClass(m) +
          '" style="min-width:2.75rem;height:1.125rem;font-size:0.5625rem;margin:0">' +
          m +
          '</span>' +
          '</button>'
        );
      })
      .join('') +
    '</div></div></div>' +
    '<div class="hub-field"><label>' +
    t('apihub.path') +
    '</label><input type="text" class="hub-input" data-hub-f-path placeholder="/api/..." value="' +
    escAttr(c ? c.path : '') +
    '" /></div>' +
    '<div class="hub-field"><label>' +
    t('apihub.responseType') +
    '</label>' +
    '<div class="hub-auth-options">' +
    '<label class="hub-auth-opt' +
    (ftype === 'echo' ? ' is-on' : '') +
    '" data-hub-ftype="echo"><span class="hub-radio-dot"></span>' +
    '<span class="hub-auth-opt-main"><span class="hub-auth-opt-title">' +
    t('apihub.echo') +
    '</span><span class="hub-auth-opt-desc">method / query / headers / body</span></span></label>' +
    '<label class="hub-auth-opt' +
    (ftype === 'static' ? ' is-on' : '') +
    '" data-hub-ftype="static"><span class="hub-radio-dot"></span>' +
    '<span class="hub-auth-opt-main"><span class="hub-auth-opt-title">' +
    t('apihub.static') +
    '</span></span></label>' +
    '</div></div>' +
    '<div class="hub-field"><label>' +
    t('apihub.statusCode') +
    '</label><input type="number" class="hub-input" data-hub-f-status min="100" max="599" value="' +
    (c ? c.staticStatus || 200 : 200) +
    '" /></div>' +
    '<div class="hub-field"><label>' +
    t('apihub.response') +
    '</label><textarea class="hub-input" data-hub-f-static placeholder="{ }">' +
    esc(c && c.staticBody ? JSON.stringify(c.staticBody, null, 2) : '') +
    '</textarea></div>' +
    '</div>';
  const overlay = openDialog({
    title: edit ? t('apihub.edit') : t('apihub.addRoute'),
    desc: '',
    body,
    foot:
      '<button type="button" class="hub-btn hub-btn-outline" data-hub-dlg-close>' +
      t('apihub.cancel') +
      '</button>' +
      '<button type="button" class="hub-btn hub-btn-primary" data-hub-dlg-ok>' +
      t('apihub.save') +
      '</button>',
  });
  overlay.addEventListener('click', (e) => {
    const fm = e.target.closest ? e.target.closest('[data-hub-f-method]') : null;
    if (fm) {
      dialogMethod = fm.getAttribute('data-hub-f-method');
      const lbl = overlay.querySelector('[data-hub-f-method-label]');
      if (lbl) lbl.textContent = dialogMethod;
      return;
    }
    const ft = e.target.closest ? e.target.closest('[data-hub-ftype]') : null;
    if (ft) {
      ftype = ft.getAttribute('data-hub-ftype');
      overlay.querySelectorAll('[data-hub-ftype]').forEach((el) => {
        el.classList.toggle('is-on', el === ft);
      });
    }
  });
  overlay.querySelector('[data-hub-dlg-ok]').addEventListener('click', () => {
    const name = overlay.querySelector('[data-hub-f-name]').value.trim();
    const path = overlay.querySelector('[data-hub-f-path]').value.trim();
    if (!name) {
      toastMsg(t('apihub.nameRequired'), 'error');
      return;
    }
    if (!path || path.charAt(0) !== '/') {
      toastMsg(t('apihub.pathRequired'), 'error');
      return;
    }
    let status = parseInt(overlay.querySelector('[data-hub-f-status]').value, 10);
    if (isNaN(status) || status < 100 || status > 599) status = 200;
    let staticBody = null;
    if (ftype === 'static') {
      try {
        staticBody = JSON.parse(overlay.querySelector('[data-hub-f-static]').value || '{}');
      } catch (e2) {
        toastMsg('JSON 格式错误', 'error');
        return;
      }
    }
    const data = {
      method: dialogMethod,
      path: path.replace(/\/{2,}/g, '/').replace(/\/+$/, '') || '/',
      name,
      desc: overlay.querySelector('[data-hub-f-desc]').value.trim(),
      responseType: ftype,
      staticStatus: status,
      staticBody,
    };
    if (edit) updateCustomRoute(edit.id, data);
    else addCustomRoute(data);
    closeDialog();
  });
}

function toastMsg(msg, isError) {
  try {
    toast(msg, isError ? 'error' : '');
  } catch (e) {
    /* noop */
  }
}

/* ---------- 路由右键菜单（⋯ 按钮 + 右键共用，body 级固定浮层） ---------- */
let routeCtxPop = null;

export function routeCtxItemsHtml(key, r) {
  const m = memberships(key, r);
  const isCustom = !r.builtIn;
  function item(act, label, iconName, extra, danger) {
    return (
      '<button type="button" class="hub-ctxitem' +
      (extra || '') +
      (danger ? ' is-danger' : '') +
      '" data-hub-ctx="' +
      act +
      '" data-key="' +
      escAttr(key) +
      '">' +
      icon(iconName, '') +
      esc(label) +
      '</button>'
    );
  }
  function check(on) {
    return on ? '<span class="hub-ctx-check">' + icon('check', '') + '</span>' : '';
  }
  let html =
    item('run', t('apihub.run'), 'send') +
    item('fav', m.favorite ? t('apihub.unfavorite') : t('apihub.favorite'), 'star', m.favorite ? ' is-on' : '') +
    item('pin', m.pinned ? t('apihub.unpin') : t('apihub.pin'), 'circle-dot', m.pinned ? ' is-on' : '') +
    '<div class="hub-ctxsep"></div>';
  // 分组子菜单
  const groups = state.config.groups || [];
  html +=
    '<div class="hub-ctxwrap">' +
    '<button type="button" class="hub-ctxitem hub-ctxparent">' +
    icon('folder', '') +
    esc(t('apihub.assignGroup')) +
    icon('chevron-right', 'hub-ctx-caret') +
    '</button>' +
    '<div class="hub-ctxsubmenu">' +
    (groups.length
      ? groups
          .map((g) => {
            const on = (m.groupIds || []).indexOf(g.id) !== -1;
            return (
              '<button type="button" class="hub-ctxitem" data-hub-ctx="setgroup" data-key="' +
              escAttr(key) +
              '" data-id="' +
              escAttr(g.id) +
              '">' +
              icon('folder', '') +
              esc(g.name) +
              check(on) +
              '</button>'
            );
          })
          .join('')
      : '<div class="hub-ctxempty">' + esc(t('apihub.noGroups')) + '</div>') +
    '</div>' +
    '</div>';
  // 标签子菜单
  const tags = state.config.tags || [];
  html +=
    '<div class="hub-ctxwrap">' +
    '<button type="button" class="hub-ctxitem hub-ctxparent">' +
    icon('layers', '') +
    esc(t('apihub.assignTags')) +
    icon('chevron-right', 'hub-ctx-caret') +
    '</button>' +
    '<div class="hub-ctxsubmenu">' +
    (tags.length
      ? tags
          .map((tg) => {
            const on = (m.tagIds || []).indexOf(tg.id) !== -1;
            const col = resolveColorCss(tg.color);
            return (
              '<button type="button" class="hub-ctxitem" data-hub-ctx="settag" data-key="' +
              escAttr(key) +
              '" data-id="' +
              escAttr(tg.id) +
              '">' +
              '<span class="hub-ctx-hash" style="' +
              (col ? 'color:' + col + ';' : '') +
              '">#</span>' +
              esc(tg.name) +
              check(on) +
              '</button>'
            );
          })
          .join('')
      : '<div class="hub-ctxempty">' + esc(t('apihub.noTags')) + '</div>') +
    '</div>' +
    '</div>';
  html +=
    '<div class="hub-ctxsep"></div>' +
    item('auth', t('apihub.auth'), 'key-round') +
    item('copylink', t('apihub.copyLink'), 'link') +
    item('copypath', t('apihub.copyPath'), 'route');
  if (isCustom) {
    html += item('editroute', t('apihub.edit'), 'pencil') + item('delroute', t('apihub.delete'), 'trash-2', '', true);
  }
  return html;
}

export function routeCtxPopup(key, anchorEl, x, y) {
  closeRouteCtxPopup();
  const r = findRoute(key);
  if (!r) return;
  routeCtxPop = document.createElement('div');
  routeCtxPop.className = 'hub-ctxpop';
  routeCtxPop.setAttribute('data-hub-ctxpop', key);
  routeCtxPop.innerHTML = routeCtxItemsHtml(key, r);
  document.body.appendChild(routeCtxPop);
  const w = routeCtxPop.offsetWidth || 200;
  const h = routeCtxPop.offsetHeight || 260;
  let left, top;
  if (anchorEl && anchorEl.getBoundingClientRect) {
    const rect = anchorEl.getBoundingClientRect();
    left = rect.right - w;
    top = rect.bottom + 4;
    if (left < 8) left = 8;
    if (top + h > window.innerHeight - 8) top = Math.max(8, rect.top - h - 4);
  } else {
    left = Math.max(4, x || 0);
    top = Math.max(4, y || 0);
  }
  routeCtxPop.style.left = left + 'px';
  routeCtxPop.style.top = top + 'px';
}
export function closeRouteCtxPopup() {
  if (routeCtxPop && routeCtxPop.parentNode) routeCtxPop.parentNode.removeChild(routeCtxPop);
  routeCtxPop = null;
}

/* ---------- 标签 Popover（书签图标触发，Chrome 添加联系人风格） ---------- */
export function openTagPopover(key, anchorEl) {
  closeTagPopover();
  const r = findRoute(key);
  if (!r) return;
  const m = memberships(key, r);
  const pop = document.createElement('div');
  pop.className = 'hub-tagpop';
  pop.setAttribute('data-hub-tagpop', key);
  pop.innerHTML = ensureTagTree().pickerHtml(m.tagIds || []);
  document.body.appendChild(pop);
  const w = pop.offsetWidth || 256;
  const h = pop.offsetHeight || 320;
  let left, top;
  if (anchorEl && anchorEl.getBoundingClientRect) {
    const rect = anchorEl.getBoundingClientRect();
    left = rect.right - w;
    top = rect.bottom + 4;
    if (left < 8) left = 8;
    if (top + h > window.innerHeight - 8) top = Math.max(8, rect.top - h - 4);
  } else {
    left = Math.max(8, (window.innerWidth - w) / 2);
    top = Math.max(8, (window.innerHeight - h) / 2);
  }
  pop.style.left = left + 'px';
  pop.style.top = top + 'px';
}
export function closeTagPopover() {
  const pop = document.querySelector('[data-hub-tagpop]');
  if (pop && pop.parentNode) pop.parentNode.removeChild(pop);
}

