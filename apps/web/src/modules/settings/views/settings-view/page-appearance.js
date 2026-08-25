/**
 * settings 子页 — 外观（移植自 html-template settings/module.js pageAppearance）。
 *
 * 与主题设置面板（settings-sheet）共用同一套 radio 组件与事件委托：
 * - radio 卡片 data-settings-card（theme/sidebar/layout）、色板 data-swatch、
 *   分段控件 data-segmented、重置 data-reset-appearance 均由 app-shell 的
 *   document 级委托处理并写入设置内核；
 * - 设置变化经 updateSettings 广播 app:settingschanged，本页据此重渲染。
 */
import { buttonClass } from '../../../../shared/utils/ui.js';
import {
  radioSectionTitle, radioIconCard, radioSwatchPicker, radioSegmented,
  radioReadonlyRow, rgGridClass,
} from '../../../../shared/utils/ui.js';
import { THEME_ITEMS, SIDEBAR_ITEMS, LAYOUT_ITEMS, BASE_COLORS, CHART_COLORS, STYLES, FONTS, RADII } from '../../../../core/settings/defaults.js';
import { contentSection } from './page-profile.js';

function optSection(t, titleKey, inner) {
  return `<div class="sp-opt-group">${radioSectionTitle(t(titleKey))}${inner}</div>`;
}

/** 外观页：主题/侧边栏样式/布局/基础色/强调色/风格/字体/圆角/菜单样式 + 重置。 */
export function pageAppearance(ctx) {
  const { t } = ctx;
  const s = ctx.settings;
  const ap = s.appearance;

  // 布局卡片显示的是派生值：inset 侧边栏 → 「默认」布局；悬浮/侧边栏按折叠模式推导
  const layout =
    s.sidebarVariant === 'inset' ? 'default' : s.sidebarCollapsible === 'offcanvas' ? 'offcanvas' : 'icon';

  const body =
    '<div class="sp-form">' +
    optSection(
      t,
      'settings.theme',
      `<div class="${rgGridClass(3)}">${THEME_ITEMS.map((it) => radioIconCard(it.icon, t(it.labelKey), s.theme === it.value, true, `theme:${it.value}`)).join('')}</div>`
    ) +
    optSection(
      t,
      'settings.sidebar',
      `<div class="${rgGridClass(3)}">${SIDEBAR_ITEMS.map((it) => radioIconCard(it.icon, t(it.labelKey), s.sidebarVariant === it.value, false, `sidebar:${it.value}`)).join('')}</div>`
    ) +
    optSection(
      t,
      'settings.layout',
      `<div class="${rgGridClass(3)}">${LAYOUT_ITEMS.map((it) => radioIconCard(it.icon, t(it.labelKey), layout === it.value, false, `layout:${it.value}`)).join('')}</div>`
    ) +
    optSection(t, 'settings.baseColor', radioSwatchPicker(ap.baseColor, BASE_COLORS, 7, 'base')) +
    optSection(t, 'settings.chartColor', radioSwatchPicker(ap.chartColor, [ap.baseColor].concat(CHART_COLORS), 6, 'chart')) +
    optSection(
      t,
      'settings.style',
      radioSegmented(STYLES.map((v) => ({ value: v, label: v })), ap.style, 4, 'style')
    ) +
    optSection(
      t,
      'settings.bodyFont',
      radioSegmented(FONTS.map((f) => ({ value: f.value, label: f.label })), ap.bodyFont, 3, 'body-font')
    ) +
    optSection(
      t,
      'settings.headingFont',
      radioSegmented(FONTS.map((f) => ({ value: f.value, label: f.label })), ap.headingFont, 3, 'heading-font')
    ) +
    radioReadonlyRow(t('settings.iconLibrary'), t('settings.lucide')) +
    optSection(
      t,
      'settings.radius',
      radioSegmented(RADII.map((r) => ({ value: r.value, label: t(r.labelKey) })), ap.radius, 3, 'radius')
    ) +
    optSection(
      t,
      'settings.menuColor',
      radioSegmented(
        [
          { value: 'default', label: t('settings.menuColorOptions.default') },
          { value: 'inverted', label: t('settings.menuColorOptions.inverted') },
        ],
        ap.menuColor,
        2,
        'menu-color'
      )
    ) +
    optSection(
      t,
      'settings.menuAppearance',
      radioSegmented(
        [
          { value: 'solid', label: t('settings.menuAppearanceOptions.solid') },
          { value: 'translucent', label: t('settings.menuAppearanceOptions.translucent') },
        ],
        ap.menuAppearance,
        2,
        'menu-appearance'
      )
    ) +
    radioReadonlyRow(t('settings.menuAccent'), t('settings.subtle')) +
    `<button type="button" data-reset-appearance class="${buttonClass('destructive')}">${t('settings.appearance.reset')}</button>` +
    '</div>';
  return contentSection(t, 'settings.appearance.title', 'settings.appearance.description', body);
}
