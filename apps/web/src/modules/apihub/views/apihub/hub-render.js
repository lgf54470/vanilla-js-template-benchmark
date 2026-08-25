/**
 * hub-render —— apihub 页面骨架 / 侧栏 / 顶栏 HTML 构建器。
 *
 * 自 hub-render 拆出（≤500 行）：pageHtml（三栏页面 + 头部，含错误/加载态）、
 * sideSectionsHtml（分组树 + 标签 + 模块筛选 + 筛选开关 chips）、listHtml
 * （搜索 + 路由列表容器）、chipHtml / routeTagsHtml / tokenBadgeHtml（行内小件）、
 * loggingSettingsHtml / authDefaultsCompactHtml（顶栏设置）、filterChipHtml。
 * 路由行/运行器 HTML 在 hub-render-rows.js。
 */

import {
  state,
  view,
  t,
  icon,
  bookmarkIcon,
  AUTH_META,
  authTokenIcon,
  esc,
  escAttr,
  authLabel,
  tagById,
  filterCounts,
  fmtCount,
  resolveColorCss,
} from './hub-state.js';
import { searchInputHtml } from '../../../../shared/components/composed/search-input.js';
import { ensureGroupTree, ensureTagTree } from './hub-components.js';
import { routesHtml, runHtml, sideHtml, moduleFilters } from './hub-render-rows.js';
export function sideSectionsHtml() {
  return (
    '<div class="hub-section">' +
    '<div class="hub-section-head">' +
    '<span class="hub-section-title">' +
    icon('folder', '') +
    esc(t('apihub.groups')) +
    '</span>' +
    '<span class="hub-section-actions">' +
    '<button type="button" class="hub-icon-btn" data-hub-act="gt-collapseall" data-tip="' +
    escAttr(t('apihub.collapseAll')) +
    '" aria-label="' +
    escAttr(t('apihub.collapseAll')) +
    '">' +
    icon('arrow-up', '') +
    '</button>' +
    '<button type="button" class="hub-icon-btn" data-hub-act="gt-expandall" data-tip="' +
    escAttr(t('apihub.expandAll')) +
    '" aria-label="' +
    escAttr(t('apihub.expandAll')) +
    '">' +
    icon('arrow-down', '') +
    '</button>' +
    '<button type="button" class="hub-icon-btn" data-hub-act="newgroup" data-tip="' +
    escAttr(t('apihub.newGroup')) +
    '" aria-label="' +
    escAttr(t('apihub.newGroup')) +
    '">' +
    icon('plus', '') +
    '</button>' +
    '</span>' +
    '</div>' +
    ensureGroupTree().render() +
    '</div>' +
    '<div class="hub-section">' +
    '<div class="hub-section-head">' +
    '<span class="hub-section-title">' +
    icon('layers', '') +
    esc(t('apihub.tags')) +
    '</span>' +
    '<span class="hub-section-actions">' +
    '<button type="button" class="hub-icon-btn" data-hub-act="clrtag" data-tip="' +
    escAttr(t('apihub.clearTagFilter')) +
    '" aria-label="' +
    escAttr(t('apihub.clearTagFilter')) +
    '">' +
    icon('x', '') +
    '</button>' +
    '<button type="button" class="hub-icon-btn" data-hub-act="newtag" data-tip="' +
    escAttr(t('apihub.newTag')) +
    '" aria-label="' +
    escAttr(t('apihub.newTag')) +
    '">' +
    icon('plus', '') +
    '</button>' +
    '</span>' +
    '</div>' +
    ensureTagTree().render() +
    '</div>'
  );
}

/** 日志设置按钮（顶栏，位于默认鉴权下拉左侧）：条数上限 / 保留天数 / 排除机器人 / 排除内部 */
export function loggingSettingsHtml() {
  const lg = (state.config && state.config.logging) || {};
  return (
    '<span class="hub-dd" data-dropdown>' +
    '<button type="button" data-dropdown-trigger class="hub-action-btn" data-tip="' +
    escAttr(t('apihub.logSettings')) +
    '">' +
    icon('settings', '') +
    '</button>' +
    '<div class="hub-dd-menu hub-logmenu" data-dropdown-menu style="right:0;left:auto;min-width:17rem">' +
    '<div class="hub-dd-label">' +
    esc(t('apihub.logSettings')) +
    '</div>' +
    '<div class="hub-log-row">' +
    '<span class="hub-log-label">' +
    esc(t('apihub.maxLogs')) +
    '</span>' +
    '<input type="number" class="hub-input hub-log-num" data-hub-logset="maxLogs" min="10" max="10000" step="10" value="' +
    escAttr(lg.maxLogs || 500) +
    '" />' +
    '</div>' +
    '<div class="hub-log-row">' +
    '<span class="hub-log-label">' +
    esc(t('apihub.retentionDays')) +
    '</span>' +
    '<input type="number" class="hub-input hub-log-num" data-hub-logset="retentionDays" min="1" max="365" step="1" value="' +
    escAttr(lg.retentionDays || 7) +
    '" />' +
    '</div>' +
    '<label class="hub-log-row">' +
    '<input type="checkbox" class="hub-log-check-input" data-hub-logset="excludeBots"' +
    (lg.excludeBots ? ' checked' : '') +
    ' />' +
    '<span class="hub-log-check">' +
    icon('check', '') +
    '</span>' +
    '<span class="hub-log-label">' +
    esc(t('apihub.excludeBots')) +
    '</span>' +
    '</label>' +
    '<label class="hub-log-row">' +
    '<input type="checkbox" class="hub-log-check-input" data-hub-logset="excludeInternal"' +
    (lg.excludeInternal !== false ? ' checked' : '') +
    ' />' +
    '<span class="hub-log-check">' +
    icon('check', '') +
    '</span>' +
    '<span class="hub-log-label">' +
    esc(t('apihub.excludeInternal')) +
    '</span>' +
    '</label>' +
    '</div></span>'
  );
}

/** 默认鉴权下拉（顶栏紧凑版，置于刷新按钮之前） */
export function authDefaultsCompactHtml() {
  const mode = (state.config && state.config.defaults && state.config.defaults.auth) || 'session';
  const showKey = mode === 'api-key';
  return (
    '<span class="hub-dd" data-dropdown>' +
    '<button type="button" data-dropdown-trigger class="hub-action-btn" data-tip="' +
    escAttr(t('apihub.authDefaults')) +
    '">' +
    icon('key-round', '') +
    '<span>' +
    esc(authLabel(mode)) +
    '</span>' +
    icon('chevron-down', '') +
    '</button>' +
    '<div class="hub-dd-menu" data-dropdown-menu style="right:0;left:auto;min-width:12rem">' +
    '<div class="hub-dd-label">' +
    esc(t('apihub.authDefaults')) +
    '</div>' +
    ['none', 'session', 'bearer', 'global-password', 'api-key']
      .map((m) => {
        return (
          '<button type="button" class="hub-dd-item' +
          (mode === m ? ' is-on' : '') +
          '" data-hub-authopt data-mode="' +
          m +
          '">' +
          esc(authLabel(m)) +
          (mode === m ? '<span class="hub-dd-check">' + icon('check', '') + '</span>' : '') +
          '</button>'
        );
      })
      .join('') +
    (showKey
      ? '<div class="hub-dd-label" style="padding-top:0.375rem">' +
        esc(t('apihub.defaultApiKey')) +
        '</div>' +
        '<input type="password" class="hub-input" data-hub-default-apikey placeholder="' +
        escAttr(t('apihub.defaultApiKey')) +
        '" value="' +
        escAttr(state.secrets.defaultApiKey || '') +
        '" style="width:calc(100% - 0.5rem);margin:0 0.25rem 0.25rem" />'
      : '') +
    '</div></span>'
  );
}

export function chipHtml(text, cls, iconName) {
  return (
    '<span class="hub-chip' +
    (cls ? ' ' + cls : '') +
    '">' +
    (iconName ? icon(iconName, '') : '') +
    esc(text) +
    '</span>'
  );
}

/** 路由行标签区：已选彩色 # 胶囊（显示在路由信息下方）+ 书签（add tag）图标 */
export function routeTagsHtml(key, m) {
  const picked = m.tagIds || [];
  let pills = '';
  picked.forEach((tid) => {
    const tg = tagById(tid);
    if (!tg) return;
    const col = resolveColorCss(tg.color);
    pills +=
      '<span class="hub-tagpill" style="' +
      (col ? '--tagc:' + col + ';' : '') +
      '" data-tip="' +
      escAttr(t('apihub.removeTag')) +
      '">' +
      '<span class="hub-tagpill-hash">#</span>' +
      esc(tg.name) +
      '<button type="button" class="hub-tagpill-x" data-hub-tagpill="' +
      escAttr(key) +
      '" data-id="' +
      escAttr(tg.id) +
      '" aria-label="' +
      escAttr(t('apihub.removeTag')) +
      '" data-tip="' +
      escAttr(t('apihub.removeTag')) +
      '">' +
      icon('x', 'size-3') +
      '</button>' +
      '</span>';
  });
  return (
    '<span class="hub-route-tags">' +
    '<span class="hub-tagpills">' +
    pills +
    '</span>' +
    '<button type="button" class="hub-icon-btn hub-tagbtn" data-hub-act="addtag" data-key="' +
    escAttr(key) +
    '" data-tip="' +
    escAttr(t('apihub.addTag')) +
    '" aria-label="' +
    escAttr(t('apihub.addTag')) +
    '">' +
    bookmarkIcon('') +
    (picked.length ? '<span class="hub-tagbtn-count">' + (picked.length > 99 ? '99+' : picked.length) + '</span>' : '') +
    '</button>' +
    '</span>'
  );
}

/** 鉴权令牌徽章：图标 + 颜色，悬停提示详情 */
export function tokenBadgeHtml(mode) {
  const m = AUTH_META[mode] || AUTH_META.session;
  return (
    '<span class="hub-token" style="--tokc:' +
    m.color +
    '" data-tip="' +
    escAttr(authLabel(mode)) +
    '">' +
    authTokenIcon(mode) +
    '</span>'
  );
}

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

export function pageHtml() {
  const head =
    '<div class="hub-head">' +
    '<div>' +
    '<h1>' +
    esc(t('apihub.title')) +
    '</h1>' +
    '<p>' +
    esc(t('apihub.desc')) +
    '</p>' +
    '</div>' +
    '<div class="hub-head-actions">' +
    loggingSettingsHtml() +
    authDefaultsCompactHtml() +
    '<button type="button" class="hub-action-btn" data-hub-act="refresh">' +
    icon('rotate-ccw', '') +
    esc(t('apihub.refresh')) +
    '</button>' +
    '<button type="button" class="hub-action-btn is-primary" data-hub-act="newroute">' +
    icon('plus', '') +
    esc(t('apihub.addRoute')) +
    '</button>' +
    '</div>' +
    '</div>';
  if (state.error) {
    return (
      '<div class="hub-page">' +
      head +
      '<div class="hub-grid"><div class="hub-col hub-list"><div class="hub-list-body">' +
      '<div class="hub-empty">' +
      icon('circle-alert', '') +
      esc(state.error) +
      '</div></div></div></div></div>'
    );
  }
  if (!state.loaded) {
    return (
      '<div class="hub-page">' +
      head +
      '<div class="hub-grid"><div class="hub-col hub-list"><div class="hub-list-body">' +
      '<div class="hub-empty">' +
      icon('route', '') +
      esc(t('apihub.loading')) +
      '</div></div></div></div></div>'
    );
  }
  return (
    '<div class="hub-page">' +
    head +
    '<div class="hub-grid">' +
    sideHtml() +
    listHtml() +
    runHtml() +
    '</div>' +
    '</div>'
  );
}

