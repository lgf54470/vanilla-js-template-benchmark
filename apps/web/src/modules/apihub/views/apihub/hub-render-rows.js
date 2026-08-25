/**
 * hub-render-rows —— apihub 路由行 / 路由列表 / 请求运行器 HTML 构建器。
 *
 * 自 hub-render 拆出（≤500 行）：routeRowHtml（方法徽标/名称/路径/公开·收藏·
 * 置顶·分组·标签·鉴权图标）、routesHtml（筛选后列表）、kvRowsHtml（参数/请求头
 * 行编辑器）、requestHtml / responseHtml（美化 JSON 树/原文/高亮/响应头/耗时）、
 * historyHtml、runHtml。与参考 module.js 渲染节逐行对齐。
 */

import {
  state,
  view,
  t,
  icon,
  esc,
  escAttr,
  methodClass,
  memberships,
  authMode,
  isPublic,
  routeKeyOf,
  groupById,
  jsonValue,
  highlightJson,
  prettyJson,
  fmtSize,
  statusClass,
  filteredRoutes,
  moduleOf,
} from './hub-state.js';
import { chipHtml, routeTagsHtml, tokenBadgeHtml, sideSectionsHtml } from './hub-render.js';
import { ensureJsonTree } from './hub-components.js';
export function routeRowHtml(r) {
  const key = routeKeyOf(r);
  const m = memberships(key, r);
  const pub = isPublic(key, r);
  const mode = authMode(key, r);
  const isCustom = !r.builtIn;
  const title = m.name || '';
  const desc = m.desc || r.desc || '';
  const locked = r.builtIn && r.public;
  let meta = '';
  // 鉴权令牌：图标 + 颜色（公开时显示绿色公开徽章代替）
  if (pub) {
    meta += '<span class="hub-token is-public" data-tip="' + escAttr(t('apihub.publicHint')) + '">' + icon('globe', '') + '</span>';
  } else {
    meta += tokenBadgeHtml(mode);
  }
  // 收藏 / 置顶指示
  if (m.favorite) meta += '<span class="hub-token is-fav" data-tip="' + escAttr(t('apihub.favorite')) + '">' + icon('star', '') + '</span>';
  if (m.pinned) meta += '<span class="hub-token is-pin" data-tip="' + escAttr(t('apihub.pin')) + '">' + icon('circle-dot', '') + '</span>';
  // 分组
  (m.groupIds || []).forEach((gid) => {
    const g = groupById(gid);
    if (g) meta += chipHtml(g.name, '', 'folder');
  });
  // 标签 + 添加标签
  meta += routeTagsHtml(key, m);
  return (
    '<div class="hub-route' +
    (view.selected === key ? ' is-selected' : '') +
    '" data-hub-route="' +
    escAttr(key) +
    '">' +
    '<div class="hub-route-mcol">' +
    '<span class="hub-method ' +
    methodClass(r.method) +
    '">' +
    esc(r.method) +
    '</span>' +
    '<button type="button" class="hub-switch' +
    (pub ? ' is-on' : '') +
    (locked ? ' is-disabled' : '') +
    '" data-hub-toggle="routepub" data-key="' +
    escAttr(key) +
    '" data-tip="' +
    escAttr(t('apihub.publicHint')) +
    '" aria-label="' +
    escAttr(t('apihub.publicHint')) +
    '"><span class="hub-switch-thumb"></span></button>' +
    '</div>' +
    '<div class="hub-route-main">' +
    '<div class="hub-route-title">' +
    '<span class="hub-route-path">' +
    esc(r.path) +
    '</span>' +
    (title ? '<span class="hub-route-badge">' + esc(title) + '</span>' : '') +
    '<span class="hub-route-badge' +
    (isCustom ? ' is-custom' : '') +
    '">' +
    esc(isCustom ? t('apihub.custom') : t('apihub.builtIn')) +
    '</span>' +
    '</div>' +
    (desc ? '<div class="hub-route-desc">' + esc(desc) + '</div>' : '') +
    '<div class="hub-route-meta">' +
    meta +
    '</div>' +
    '</div>' +
    '<div class="hub-route-ctx">' +
    '<button type="button" class="hub-icon-btn hub-route-more" data-hub-act="more" data-key="' +
    escAttr(key) +
    '" data-tip="' +
    escAttr(t('apihub.menuLabel')) +
    '" aria-label="' +
    escAttr(t('apihub.menuLabel')) +
    '">' +
    icon('ellipsis', '') +
    '</button>' +
    '</div>' +
    '</div>'
  );
}

export function routesHtml() {
  const list = filteredRoutes();
  if (!list.length) {
    return '<div class="hub-empty">' + icon('route', '') + esc(t('apihub.empty')) + '</div>';
  }
  return list
    .map((r) => {
      return routeRowHtml(r);
    })
    .join('');
}

/** 模块清单（按 /api/<模块> 提取，含数量） */
export function moduleFilters() {
  const map = {};
  (state.routes || []).forEach((r) => {
    const m = moduleOf(r);
    if (!m) return;
    map[m] = (map[m] || 0) + 1;
  });
  return Object.keys(map)
    .sort()
    .map((id) => {
      return { id, count: map[id] };
    });
}

/** 模块下拉筛选（全部模块 + 各模块） */
export function moduleFilterHtml() {
  const cur = view.moduleFilter;
  const mods = moduleFilters();
  return (
    '<span class="hub-dd" data-dropdown>' +
    '<button type="button" data-dropdown-trigger class="hub-filter-chip' +
    (cur ? ' is-on' : '') +
    '">' +
    icon('route', '') +
    '<span>' +
    esc(cur || t('apihub.allModules')) +
    '</span>' +
    icon('chevron-down', '') +
    '</button>' +
    '<div class="hub-dd-menu" data-dropdown-menu style="left:0;right:auto;min-width:10rem">' +
    '<div class="hub-dd-label">' +
    esc(t('apihub.module')) +
    '</div>' +
    '<button type="button" class="hub-dd-item' +
    (!cur ? ' is-on' : '') +
    '" data-hub-module="">' +
    icon('layers', '') +
    esc(t('apihub.allModules')) +
    (!cur ? '<span class="hub-dd-check">' + icon('check', '') + '</span>' : '') +
    '</button>' +
    mods
      .map((m) => {
        const on = cur === m.id;
        return (
          '<button type="button" class="hub-dd-item' +
          (on ? ' is-on' : '') +
          '" data-hub-module="' +
          escAttr(m.id) +
          '">' +
          icon('route', '') +
          esc(m.id) +
          '<span class="hub-dd-count">' +
          fmtCount(m.count) +
          '</span>' +
          (on ? '<span class="hub-dd-check">' + icon('check', '') + '</span>' : '') +
          '</button>'
        );
      })
      .join('') +
    '</div></span>'
  );
}

/** 筛选 chip（带微信式右上角数量角标） */
export function filterChipHtml(act, labelKey, iconName, count, on) {
  return (
    '<button type="button" class="hub-filter-chip' +
    (on ? ' is-on' : '') +
    '" data-hub-act="' +
    act +
    '">' +
    icon(iconName, '') +
    esc(t(labelKey)) +
    (count > 0 ? '<span class="hub-filter-badge">' + fmtCount(count) + '</span>' : '') +
    '</button>'
  );
}

export function listHtml() {
  const counts = filterCounts();
  return (
    '<div class="hub-col hub-list">' +
    '<div class="hub-list-toolbar">' +
    '<div class="hub-search">' +
    searchInputHtml({
      placeholder: t('apihub.search'),
      value: view.search,
      attrs: 'data-hub-search',
      clearLabel: t('apihub.clearSearch'),
    }) +
    '</div>' +
    '<div class="hub-filters">' +
    moduleFilterHtml() +
    filterChipHtml('filall', 'apihub.all', 'circle', counts.all, !view.favOnly && !view.pubOnly && !view.pinOnly && !view.customOnly) +
    filterChipHtml('filpub', 'apihub.pubOnly', 'globe', counts.pub, view.pubOnly) +
    filterChipHtml('filfav', 'apihub.favOnly', 'star', counts.fav, view.favOnly) +
    filterChipHtml('filpin', 'apihub.pinOnly', 'circle-dot', counts.pin, view.pinOnly) +
    filterChipHtml('filcustom', 'apihub.customOnly', 'plus', counts.custom, view.customOnly) +
    '</div>' +
    '</div>' +
    '<div class="hub-list-body" data-hub-list-body>' +
    routesHtml() +
    '</div>' +
    '</div>'
  );
}

export function kvRowsHtml(list, kind) {
  return (
    '<div class="hub-kv">' +
    (list || [])
      .map((row, i) => {
        return (
          '<div class="hub-kv-row">' +
          '<input type="text" data-hub-kv="' +
          kind +
          ':' +
          i +
          ':k" placeholder="key" value="' +
          escAttr(row.k) +
          '" />' +
          '<input type="text" data-hub-kv="' +
          kind +
          ':' +
          i +
          ':v" placeholder="' +
          escAttr(t('apihub.key')) +
          '" value="' +
          escAttr(row.v) +
          '" />' +
          '<button type="button" class="hub-kv-del" data-hub-kvdel="' +
          kind +
          ':' +
          i +
          '" aria-label="' +
          escAttr(t('apihub.delete')) +
          '">' +
          icon('x', '') +
          '</button>' +
          '</div>'
        );
      })
      .join('') +
    '</div>' +
    '<button type="button" class="hub-add-row" data-hub-kvadd="' +
    kind +
    '">' +
    icon('plus', '') +
    esc(t('apihub.addRow')) +
    '</button>'
  );
}

export function requestHtml() {
  const req = view.req;
  return (
    '<div class="hub-req">' +
    '<div class="hub-req-line">' +
    '<div class="hub-method-select" data-dropdown>' +
    '<button type="button" data-dropdown-trigger><span>' +
    esc(req.method) +
    '</span>' +
    icon('chevron-down', '') +
    '</button>' +
    '<div class="hub-dd-menu" data-dropdown-menu style="left:0;right:auto;min-width:6.5rem">' +
    ['GET', 'POST', 'PUT', 'PATCH', 'DELETE']
      .map((mm) => {
        return (
          '<button type="button" class="hub-dd-item" data-hub-reqmethod="' +
          mm +
          '">' +
          '<span class="hub-method ' +
          methodClass(mm) +
          '" style="min-width:2.75rem;height:1.125rem;font-size:0.5625rem;margin:0">' +
          mm +
          '</span>' +
          '</button>'
        );
      })
      .join('') +
    '</div></div>' +
    '<input type="text" class="hub-req-path" data-hub-reqpath placeholder="/api/..." value="' +
    escAttr(req.path) +
    '" />' +
    '<button type="button" class="hub-send-btn" data-hub-act="send"' +
    (view.running ? ' disabled' : '') +
    '>' +
    icon('send', '') +
    esc(t('apihub.send')) +
    '</button>' +
    '</div>' +
    '<div class="hub-tabs">' +
    '<button type="button" class="hub-tab' +
    (view.runTab === 'params' ? ' is-on' : '') +
    '" data-hub-tab="params">' +
    icon('sliders-horizontal', '') +
    esc(t('apihub.params')) +
    '</button>' +
    '<button type="button" class="hub-tab' +
    (view.runTab === 'headers' ? ' is-on' : '') +
    '" data-hub-tab="headers">' +
    icon('list-filter', '') +
    esc(t('apihub.headers')) +
    '</button>' +
    '<button type="button" class="hub-tab' +
    (view.runTab === 'body' ? ' is-on' : '') +
    '" data-hub-tab="body">' +
    icon('scroll-text', '') +
    esc(t('apihub.body')) +
    '</button>' +
    '</div>' +
    (view.runTab === 'params' ? kvRowsHtml(req.params, 'params') : '') +
    (view.runTab === 'headers' ? kvRowsHtml(req.headers, 'headers') : '') +
    (view.runTab === 'body'
      ? '<textarea class="hub-body-input" data-hub-reqbody placeholder="{ }">' +
        esc(req.body || '') +
        '</textarea>'
      : '') +
    '</div>'
  );
}

export function responseHtml() {
  const res = view.run;
  const isJson = res ? prettyJson(res.text || '') !== null : false;
  let html =
    '<div class="hub-res-head">' +
    '<span class="hub-res-title">' +
    icon('circle-dot', '') +
    esc(t('apihub.response')) +
    '</span>';
  if (res) {
    html +=
      '<div class="hub-res-meta">' +
      '<span class="hub-res-status ' +
      statusClass(res.status) +
      '">' +
      (res.status ? String(res.status) : 'ERR') +
      (res.statusText ? ' ' + esc(res.statusText) : '') +
      '</span>' +
      '<span class="hub-res-stat">' +
      res.timeMs +
      ' ms</span>' +
      '<span class="hub-res-stat">' +
      fmtSize(res.size) +
      '</span>' +
      '</div>';
  }
  html +=
    '<div class="hub-res-actions">' +
    '<button type="button" class="hub-res-toggle' +
    (view.resView === 'pretty' ? ' is-on' : '') +
    '" data-hub-resview="pretty">' +
    esc(t('apihub.pretty')) +
    '</button>' +
    '<button type="button" class="hub-res-toggle' +
    (view.resView === 'raw' ? ' is-on' : '') +
    '" data-hub-resview="raw">' +
    esc(t('apihub.raw')) +
    '</button>' +
    (res && isJson && view.resView === 'pretty'
      ? '<button type="button" class="hub-res-toggle" data-jexpall="all" data-tip="' +
        escAttr(t('apihub.expandAll')) +
        '" aria-label="' +
        escAttr(t('apihub.expandAll')) +
        '">' +
        icon('arrow-down', '') +
        esc(t('apihub.expandAll')) +
        '</button>' +
        '<button type="button" class="hub-res-toggle" data-jexpall="none" data-tip="' +
        escAttr(t('apihub.collapseAll')) +
        '" aria-label="' +
        escAttr(t('apihub.collapseAll')) +
        '">' +
        icon('arrow-up', '') +
        esc(t('apihub.collapseAll')) +
        '</button>'
      : '') +
    '<button type="button" class="hub-res-toggle" data-hub-act="copyres">' +
    icon('copy', '') +
    esc(t('apihub.copy')) +
    '</button>' +
    '</div>' +
    '</div>' +
    '<div class="hub-res-body">';
  if (view.running) {
    html += '<div class="hub-res-empty">' + icon('circle-dot', '') + esc(t('apihub.sending')) + '</div>';
  } else if (!res) {
    html += '<div class="hub-res-empty">' + icon('route', '') + esc(t('apihub.emptyRun')) + '</div>';
  } else {
    const body = res.text || '';
    if (view.resView === 'pretty' && isJson) {
      html += '<div class="hub-json" data-hub-jsonbox>' + ensureJsonTree(jsonValue(body)).render() + '</div>';
    } else if (view.resView === 'pretty') {
      html += '<pre class="hub-pre">' + highlightJson(body) + '</pre>';
    } else {
      html += '<pre class="hub-pre">' + esc(body) + '</pre>';
    }
    if (res.headers && res.headers.length) {
      html +=
        '<div class="hub-headers-list">' +
        res.headers
          .map((h) => {
            return '<div><span>' + esc(h[0]) + '</span><span>' + esc(h[1]) + '</span></div>';
          })
          .join('') +
        '</div>';
    }
  }
  html += '</div>';
  return html;
}

export function historyHtml() {
  const h = view.history || [];
  let html =
    '<div class="hub-history">' +
    '<div class="hub-history-head">' +
    icon('timer', '') +
    esc(t('apihub.history')) +
    '</div>' +
    '<div class="hub-history-list">';
  if (!h.length) {
    html += '<div class="hub-history-empty">' + esc(t('apihub.noRecent')) + '</div>';
  } else {
    html += h
      .map((item) => {
        return (
          '<div class="hub-history-item" data-hub-replay="' +
          item.ts +
          '">' +
          '<span class="hub-method ' +
          methodClass(item.method) +
          '">' +
          esc(item.method) +
          '</span>' +
          '<span class="hub-history-path">' +
          esc(item.path) +
          '</span>' +
          '<span class="hub-history-status">' +
          item.status +
          '</span>' +
          '</div>'
        );
      })
      .join('');
  }
  html += '</div></div>';
  return html;
}

export function runHtml() {
  return (
    '<div class="hub-col hub-run">' +
    '<div class="hub-run-scroll">' +
    requestHtml() +
    responseHtml() +
    '</div>' +
    historyHtml() +
    '</div>'
  );
}

export function sideHtml() {
  return '<div class="hub-side-scroll" data-hub-side>' + sideSectionsHtml() + '</div>';
}

