/**
 * settings 子页 — 显示（移植自 html-template settings/module.js pageDisplay）。
 *
 * 勾选实时控制侧边栏可见性（hiddenNav），设置菜单与显示页自身锁定不可隐藏。
 * 列表来自模块注册表（不硬编码），新增模块/子模块自动出现；data-nav-toggle
 * 的点击由 app-shell 的 document 委托写入 hiddenNav。
 */
import { iconSvg } from '../../../../shared/icons/index.js';
import { escHtml } from '../../../../shared/utils/ui.js';
import { contentSection } from './page-profile.js';

/** 单行渲染（父级 data-nav-toggle=id，子级 data-nav-toggle=parent:child）。 */
function displayRow(t, navId, label, ic, checked, locked, sub) {
  return (
    `<button type="button" data-nav-toggle="${navId}" class="sp-display-item${sub ? ' is-sub' : ''}${locked ? ' is-locked' : ''}${checked ? '' : ' is-hidden'}">` +
    `<span class="sp-checkbox${checked ? ' is-checked' : ''}">` +
    (checked ? iconSvg('check', { class: 'size-3' }) : '') +
    '</span>' +
    `<span class="sp-item-icon">${iconSvg(ic)}</span>` +
    `<span class="sp-item-title">${escHtml(label)}</span>` +
    (locked ? `<span class="sp-lock">${iconSvg('lock')}${escHtml(t('settings.display.locked'))}</span>` : '') +
    '</button>'
  );
}

/**
 * 显示页：完整侧边栏菜单清单（含隐藏项，便于在此恢复显示）。
 * 直接由 ctx.moduleRegistry 构建（等价参考 App.buildAllNavItems），
 * 子项 id 采用 `parent:child` 命名空间与 hiddenNav 约定一致。
 */
export function pageDisplay(ctx) {
  const { t } = ctx;
  const hidden = ctx.settings.hiddenNav || [];
  const rows = [];
  for (const module of ctx.moduleRegistry ?? []) {
    const children = module.children ?? [];
    const hasSubmenu = children.length > 1 || (children.length === 1 && children[0].id !== module.id);
    const locked = module.id === 'settings';
    rows.push(displayRow(t, module.id, t(module.labelKey), module.icon, hidden.indexOf(module.id) === -1, locked, false));
    if (hasSubmenu) {
      for (const c of children) {
        const navId = `${module.id}:${c.id}`;
        rows.push(displayRow(t, navId, t(c.labelKey), 'chevron-right', hidden.indexOf(navId) === -1, false, true));
      }
    }
  }
  const body =
    '<div class="sp-display-group">' +
    `<h4>${escHtml(t('settings.display.sidebar.label'))}</h4>` +
    '<div class="sp-display-items">' +
    rows.join('') +
    '</div>' +
    '</div>' +
    `<p class="sp-display-hint">${escHtml(t('settings.display.lockHint'))}</p>` +
    `<p class="sp-display-hint">${escHtml(t('display.submenuHint'))}</p>`;
  return contentSection(t, 'settings.display.title', 'settings.display.description', body);
}
