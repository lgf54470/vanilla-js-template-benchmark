/**
 * layout/settings-sheet —— 主题设置面板（Sheet，移植自 html-template js/core/shell.js）。
 *
 * 右上角调色板按钮打开的侧滑面板：主题/侧边栏/布局/基础色/强调色/风格/字体/圆角/
 * 菜单颜色/菜单外观/只读行/重置全部。与 Settings → 外观页同源（Stage 2 移植外观页时共用）。
 * 打开/关闭由 app-shell 事件委托驱动；设置变更后保留滚动位置重建面板内容。
 */

import { iconSvg } from '../shared/icons/index.js';
import { buttonClass, escHtml, radioIconCard, radioReadonlyRow, radioSectionTitle, radioSegmented, radioSwatchPicker } from '../shared/utils/ui.js';
import {
  BASE_COLORS, FONTS, LAYOUT_ITEMS, RADII, SIDEBAR_ITEMS, STYLES, THEME_ITEMS, WORKSPACE_COLORS,
} from '../core/settings/defaults.js';

/** 设置面板 HTML。 */
export function settingsSheetHtml(s, t) {
  // 布局只反映真实的展开/折叠状态，与「侧边栏样式」(variant) 解耦：
  // 参考模板把 layout 派生为 variant===inset → default，导致选「内嵌」时布局被强制跳回「默认」
  // （已确认为参考模板缺陷，按用户要求修复为独立选项）。
  const layout = !s.sidebarOpen
    ? (s.sidebarCollapsible === 'offcanvas' ? 'offcanvas' : 'icon')
    : 'default';

  return (
    '<div data-settings-sheet role="dialog" aria-modal="true" class="fixed inset-y-0 right-0 z-50 flex h-full w-3/4 flex-col gap-4 border-l bg-popover bg-clip-padding text-sm text-popover-foreground shadow-lg sm:max-w-sm">' +
    '<div class="pb-0 pl-4 pr-4 pt-4 text-start">' +
    '<h2 class="font-heading text-lg font-semibold leading-snug">' +
    escHtml(t('settings.sheetTitle')) +
    '</h2>' +
    `<p class="text-sm text-muted-foreground">${escHtml(t('settings.sheetDescription'))}</p>` +
    `<button type="button" data-sheet-close class="absolute top-3 right-3 ${buttonClass('ghost', 'icon-sm', 'size-7 rounded-lg')}" aria-label="${escHtml(t('settings.close'))}">` +
    iconSvg('x', { class: 'size-4' }) +
    '</button>' +
    '</div>' +
    '<div data-sheet-scroll class="min-h-0 flex-1 overflow-y-auto">' +
    '<div class="space-y-6 p-4">' +
    '<div>' +
    radioSectionTitle(t('settings.theme')) +
    `<div class="rg-grid rg-cols-3">` +
    THEME_ITEMS
      .map((item) => radioIconCard(item.icon, t(item.labelKey), s.theme === item.value, true, `theme:${item.value}`))
      .join('') +
    '</div></div>' +
    '<div class="max-md:hidden">' +
    radioSectionTitle(t('settings.sidebar')) +
    `<div class="rg-grid rg-cols-3">` +
    SIDEBAR_ITEMS
      .map((item) => radioIconCard(item.icon, t(item.labelKey), s.sidebarVariant === item.value, false, `sidebar:${item.value}`))
      .join('') +
    '</div></div>' +
    '<div class="max-md:hidden">' +
    radioSectionTitle(t('settings.layout')) +
    `<div class="rg-grid rg-cols-3">` +
    LAYOUT_ITEMS
      .map((item) => radioIconCard(item.icon, t(item.labelKey), layout === item.value, false, `layout:${item.value}`))
      .join('') +
    '</div></div>' +
    '<div>' +
    radioSectionTitle(t('settings.baseColor')) +
    '<div>' +
    radioSwatchPicker(s.appearance.baseColor, BASE_COLORS, 7, 'base') +
    '</div></div>' +
    '<div>' +
    radioSectionTitle(t('settings.chartColor')) +
    // 强调色色板固定为 zinc + 17 色，与基础色解耦：参考模板把当前基础色塞进色板首位，
    // 导致改基础色后原强调色选中态从色板消失（已确认参考模板缺陷，按用户要求修复）。
    '<div>' +
    radioSwatchPicker(s.appearance.chartColor, WORKSPACE_COLORS, 6, 'chart') +
    '</div></div>' +
    '<div>' +
    radioSectionTitle(t('settings.style')) +
    '<div>' +
    radioSegmented(
      STYLES.map((st) => ({ value: st, label: st })),
      s.appearance.style, 4, 'style',
    ) +
    '</div></div>' +
    '<div>' +
    radioSectionTitle(t('settings.bodyFont')) +
    '<div>' +
    radioSegmented(
      FONTS.map((f) => ({ value: f.value, label: f.label })),
      s.appearance.bodyFont, 3, 'body-font',
    ) +
    '</div></div>' +
    '<div>' +
    radioSectionTitle(t('settings.headingFont')) +
    '<div>' +
    radioSegmented(
      FONTS.map((f) => ({ value: f.value, label: f.label })),
      s.appearance.headingFont, 3, 'heading-font',
    ) +
    '</div></div>' +
    radioReadonlyRow(t('settings.iconLibrary'), t('settings.lucide')) +
    '<div>' +
    radioSectionTitle(t('settings.radius')) +
    '<div>' +
    radioSegmented(
      RADII.map((r) => ({ value: r.value, label: t(r.labelKey) })),
      s.appearance.radius, 3, 'radius',
    ) +
    '</div></div>' +
    '<div>' +
    radioSectionTitle(t('settings.menuColor')) +
    '<div>' +
    radioSegmented(
      [
        { value: 'default', label: t('settings.menuColorOptions.default') },
        { value: 'inverted', label: t('settings.menuColorOptions.inverted') },
      ],
      s.appearance.menuColor, 2, 'menu-color',
    ) +
    '</div></div>' +
    '<div>' +
    radioSectionTitle(t('settings.menuAppearance')) +
    '<div>' +
    radioSegmented(
      [
        { value: 'solid', label: t('settings.menuAppearanceOptions.solid') },
        { value: 'translucent', label: t('settings.menuAppearanceOptions.translucent') },
      ],
      s.appearance.menuAppearance, 2, 'menu-appearance',
    ) +
    '</div></div>' +
    radioReadonlyRow(t('settings.menuAccent'), t('settings.subtle')) +
    '</div></div>' +
    '<div class="border-t p-4">' +
    `<button type="button" data-reset-settings class="w-full ${buttonClass('destructive')}">` +
    iconSvg('rotate-ccw', { class: 'size-4' }) +
    escHtml(t('settings.resetAll')) +
    '</button></div></div>'
  );
}

/** 打开设置面板（唯一挂载：body 级浮层）。 */
export function openSettingsSheet({ settingsService, i18n, getSettings }) {
  if (document.querySelector('[data-settings-sheet]')) return;
  const overlay = document.createElement('div');
  overlay.dataset.sheetOverlay = '';
  overlay.className = 'fixed inset-0 z-40 bg-black/50';
  const holder = document.createElement('div');
  holder.innerHTML = settingsSheetHtml(getSettings(), i18n.t.bind(i18n));
  const sheetEl = holder.firstElementChild;
  document.body.append(overlay, sheetEl);
}

/** 关闭设置面板。 */
export function closeSettingsSheet() {
  const overlay = document.querySelector('[data-sheet-overlay]');
  if (overlay) overlay.remove();
  const sheet = document.querySelector('[data-settings-sheet]');
  if (sheet) sheet.remove();
}

/** 设置变更后重建面板（保留滚动位置）。 */
export function rerenderSettingsSheet({ i18n, getSettings }) {
  const sheet = document.querySelector('[data-settings-sheet]');
  if (!sheet) return;
  const scrollEl = sheet.querySelector('[data-sheet-scroll]');
  const scrollTop = scrollEl ? scrollEl.scrollTop : 0;
  const shell = document.createElement('div');
  shell.innerHTML = settingsSheetHtml(getSettings(), i18n.t.bind(i18n));
  const fresh = shell.firstElementChild;
  sheet.replaceWith(fresh);
  const newScroll = document.querySelector('[data-settings-sheet] [data-sheet-scroll]');
  if (newScroll) newScroll.scrollTop = scrollTop;
}

export function isSettingsSheetOpen() {
  return Boolean(document.querySelector('[data-settings-sheet]'));
}
