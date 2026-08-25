/**
 * layout/header —— 顶栏渲染（移植自 html-template js/core/shell.js headerHtml）。
 *
 * 从左到右：侧边栏开关 → "One API" 面包屑 → 语言下拉 → 三态主题切换（胶囊 radio group）
 * → 主题设置面板按钮 → 登出。
 * 交互事件由 app-shell 的 document 级事件委托统一处理。
 */

import { iconSvg } from '../shared/icons/index.js';
import { buttonClass, dropdownContentClass, dropdownItemClass, dropdownLabelClass, dropdownSeparator, escHtml } from '../shared/utils/ui.js';

const LANG_ITEMS = [
  { value: 'zh-CN', native: '简体中文', short: '简体' },
  { value: 'zh-TW', native: '繁體中文', short: '繁體' },
  { value: 'en', native: 'English', short: 'EN' },
];

/** 顶栏 HTML（纯字符串）。 */
export function headerHtml(t, settings) {
  const theme = settings.theme;
  const locale = settings.locale;
  const themeButtons = [
    { value: 'system', icon: 'monitor', key: 'header.system' },
    { value: 'light', icon: 'sun', key: 'header.light' },
    { value: 'dark', icon: 'moon', key: 'header.dark' },
  ];
  // mpages 胶囊式 radio group：选中项反白填充，未选中悬停高亮
  const themeGroup =
    '<div class="theme-switch" role="group">' +
    themeButtons
      .map((b) => {
        const checked = theme === b.value;
        return (
          `<button type="button" data-theme-btn="${b.value}" aria-pressed="${checked}" class="${checked ? 'is-checked' : ''}" data-tip="${escHtml(t(b.key))}" aria-label="${escHtml(t(b.key))}">` +
          iconSvg(b.icon) +
          `<span class="sr-only">${escHtml(t(b.key))}</span></button>`
        );
      })
      .join('') +
    '</div>';

  const langMenu =
    '<div class="relative" data-dropdown>' +
    `<button type="button" data-dropdown-trigger class="${buttonClass('ghost', 'icon-sm', 'size-7')}" aria-label="${escHtml(t('header.language'))}" data-tip="${escHtml(t('header.language'))}">` +
    iconSvg('languages', { class: 'size-4' }) +
    `<span class="sr-only">${escHtml(t('header.language'))}</span></button>` +
    `<div data-dropdown-menu class="${dropdownContentClass('min-w-44')}" data-side="bottom" role="menu">` +
    `<div class="${dropdownLabelClass('text-xs text-muted-foreground')}">${escHtml(t('header.language'))}</div>` +
    dropdownSeparator() +
    LANG_ITEMS
      .map((l) => {
        const selected = locale === l.value;
        return (
          `<button type="button" role="menuitem" data-lang="${l.value}" class="${dropdownItemClass('gap-2')}">` +
          '<span class="flex w-4 justify-center">' +
          (selected ? iconSvg('check', { class: 'size-4' }) : '') +
          '</span>' +
          `<span class="min-w-0 flex-1 truncate">${l.native}</span>` +
          `<span class="text-xs text-muted-foreground">${l.short}</span>` +
          '</button>'
        );
      })
      .join('') +
    '</div></div>';

  return (
    '<header class="relative isolate z-10 flex h-14 shrink-0 items-center gap-2 border-b bg-background/95 px-3">' +
    `<button type="button" data-sidebar-trigger data-slot="sidebar-trigger" class="${buttonClass('ghost', 'icon-sm', 'size-7')}" aria-label="Toggle Sidebar" data-tip="Toggle Sidebar">` +
    iconSvg('panel-left', { class: 'size-4' }) +
    '<span class="sr-only">Toggle Sidebar</span></button>' +
    '<div class="flex items-center gap-1.5 text-sm text-muted-foreground">' +
    '<span class="font-medium text-foreground">One API</span></div>' +
    '<div class="ms-auto flex items-center gap-1.5">' +
    langMenu +
    themeGroup +
    `<button type="button" data-sheet-trigger class="${buttonClass('ghost', 'icon-sm', 'size-7')}" aria-label="${escHtml(t('settings.sheetTitle'))}" data-tip="${escHtml(t('settings.sheetTitle'))}">` +
    iconSvg('palette', { class: 'size-4' }) +
    '</button>' +
    `<button type="button" data-signout class="${buttonClass('ghost', 'icon-sm', 'size-7')}" data-tip="${escHtml(t('sidebar.signOut'))}" aria-label="${escHtml(t('sidebar.signOut'))}">` +
    iconSvg('log-out', { class: 'size-4' }) +
    '</button>' +
    '</div></header>'
  );
}
