/**
 * apps 视图 —— 组件与交互（移植自参考项目 js/modules/apps/module.js）。
 *
 * - App Integrations：品牌 logo 卡片网格 + 筛选输入 + 连接状态下拉 + 排序下拉；
 * - 纯前端静态数据（15 个品牌应用，各国 icon 名称见 shared/icons lucide-data）；
 * - 事件委托挂在视图根节点（卸载自动清理），重渲染仅替换 [data-app-region]；
 * - 下拉复用 shell 全局委托：`div[data-dropdown]` 触发器 + `[data-dropdown-trigger]` +
 *   `[data-dropdown-menu]`（与 sidebar/header/tasks 一致，open/定位由 app-shell 统一处理）。
 */

import { BaseComponent, defineComponent } from '../../../../core/component/index.js';
import { iconSvg } from '../../../../shared/icons/index.js';
import { searchInputHtml } from '../../../../shared/components/composed/search-input.js';
import {
  dropdownContentClass, dropdownItemClass, escAttr, escHtml,
} from '../../../../shared/utils/ui.js';
import { state, filteredApps, toggleConnected } from './apps-data.js';

/**
 * 渲染（返回 HTML 字符串）。状态经 apps-data 的 APPS/state/filteredApps 驱动，
 * 连接切换打 toggleConnected（就地更新单例）。
 */

function render(t) {
  const list = filteredApps();
  const typeLabel = t(`apps.type.${state.type}`);
  const checkItem = (sel) => (sel ? iconSvg('check', { class: 'size-4 me-2' }) : '<span class="size-4 me-2"></span>');

  return (
    '<div class="ap-page" data-app-region>' +
    '<div class="ap-head">' +
    `<h1>${escHtml(t('apps.title'))}</h1>` +
    `<p>${escHtml(t('apps.desc'))}</p>` +
    '</div>' +
    '<div class="ap-toolbar">' +
    '<div class="ap-toolbar-left">' +
    '<div class="ap-search-wrap">' +
    searchInputHtml({
      placeholder: t('apps.filterPlaceholder'),
      value: state.term,
      attrs: 'data-app-filter',
      clearLabel: t('apps.filterPlaceholder'),
    }) +
    '</div>' +
    '<div class="relative" data-dropdown>' +
    `<button type="button" data-dropdown-trigger class="ap-select ap-select-type" aria-label="${escAttr(typeLabel)}">` +
    `<span data-app-type-label>${escHtml(typeLabel)}</span>` +
    iconSvg('chevron-down', { class: 'ap-chevron' }) +
    '</button>' +
    `<div data-dropdown-menu class="${dropdownContentClass('')}" role="menu">` +
    `<button type="button" role="menuitem" class="${dropdownItemClass()}" data-app-type="all">${checkItem(state.type === 'all')}${escHtml(t('apps.type.all'))}</button>` +
    `<button type="button" role="menuitem" class="${dropdownItemClass()}" data-app-type="connected">${checkItem(state.type === 'connected')}${escHtml(t('apps.type.connected'))}</button>` +
    `<button type="button" role="menuitem" class="${dropdownItemClass()}" data-app-type="notConnected">${checkItem(state.type === 'notConnected')}${escHtml(t('apps.type.notConnected'))}</button>` +
    '</div>' +
    '</div>' +
    '</div>' +
    '<div class="relative" data-dropdown>' +
    `<button type="button" data-dropdown-trigger class="ap-select ap-select-sort" aria-label="${escAttr(t(`apps.sort.${state.sort}`))}">` +
    iconSvg('sliders-horizontal', { class: 'size-4' }) +
    '</button>' +
    `<div data-dropdown-menu class="${dropdownContentClass('')}" role="menu">` +
    `<button type="button" role="menuitem" class="${dropdownItemClass()}" data-app-sort="asc">` +
    iconSvg('arrow-up-a-z', { class: 'size-4 me-2' }) +
    `<span>${escHtml(t('apps.sort.asc'))}</span>` +
    (state.sort === 'asc' ? iconSvg('check', { class: 'size-4 ms-auto' }) : '') +
    '</button>' +
    `<button type="button" role="menuitem" class="${dropdownItemClass()}" data-app-sort="desc">` +
    iconSvg('arrow-down-a-z', { class: 'size-4 me-2' }) +
    `<span>${escHtml(t('apps.sort.desc'))}</span>` +
    (state.sort === 'desc' ? iconSvg('check', { class: 'size-4 ms-auto' }) : '') +
    '</button>' +
    '</div>' +
    '</div>' +
    '</div>' +
    '<div class="ap-separator"></div>' +
    '<div class="ap-grid">' +
    (list.length === 0
      ? `<div class="ap-empty">${escHtml(t('apps.empty'))}</div>`
      : list.map((a) => (
        '<div class="ap-card">' +
        '<div class="ap-card-top">' +
        '<div class="ap-logo">' + iconSvg(a.logo, { class: 'ap-logo-svg' }) + '</div>' +
        `<button type="button" class="ap-connect${a.connected ? ' ap-connect-on' : ''}" data-app-toggle="${escAttr(a.name)}">` +
        (a.connected ? escHtml(t('apps.connected')) : escHtml(t('apps.connect'))) +
        '</button>' +
        '</div>' +
        `<h2>${escHtml(a.name)}</h2>` +
        `<p>${escHtml(a.desc)}</p>` +
        '</div>'
      )).join('')) +
    '</div></div>'
  );
}

class AppsView extends BaseComponent {
  connectedCallback() {
    super.connectedCallback();
    this.on(this, 'click', (e) => this.onClick(e));
    this.on(this, 'input', (e) => this.onInput(e));
  }

  rerender() {
    const region = this.querySelector('[data-app-region]');
    if (!region) return;
    const active = document.activeElement;
    let focusAttr = null;
    let caret = 0;
    if (active && active.getAttribute && active.hasAttribute('data-app-filter')) {
      focusAttr = 'data-app-filter';
      caret = active.selectionStart ?? 0;
    }
    region.outerHTML = render(this.t);
    if (focusAttr) {
      const el = this.querySelector(`[${focusAttr}]`);
      if (el) {
        el.focus();
        if (typeof el.setSelectionRange === 'function') el.setSelectionRange(caret, caret);
      }
    }
  }

  onClick(e) {
    const target = e.target;
    if (!target || !target.closest) return;
    const typeBtn = target.closest('[data-app-type]');
    if (typeBtn) {
      state.type = typeBtn.getAttribute('data-app-type');
      this.rerender();
      return;
    }
    const sortBtn = target.closest('[data-app-sort]');
    if (sortBtn) {
      state.sort = sortBtn.getAttribute('data-app-sort');
      this.rerender();
      return;
    }
    const toggle = target.closest('[data-app-toggle]');
    if (toggle) {
      toggleConnected(toggle.getAttribute('data-app-toggle'));
      this.rerender();
    }
  }

  onInput(e) {
    const target = e.target;
    if (!target || !target.closest) return;
    if (target.closest('[data-app-filter]')) {
      state.term = target.value;
      this.rerender();
    }
  }

  render() {
    const holder = document.createElement('div');
    holder.innerHTML = render(this.t);
    this.replaceChildren(holder);
  }
}

defineComponent('apps-view', AppsView);