/**
 * tasks 视图 —— 工具栏渲染（从 tasks-render.js 按 AGENTS.md § 12 拆分）。
 *
 * 搜索框、分面过滤（状态/优先级）、排序下拉（Reset/Asc/Desc/Hide）、
 * 视图列开关、「过滤」逐项开关、「表格设置」（表头/对齐/加粗/斑马纹）。
 * 样式全部复用 App.ui 等价工具（buttonClass/dropdown* 等）与模块私有 .tk-* 类。
 */

import { iconSvg } from '../../../../shared/icons/index.js';
import { searchInputHtml } from '../../../../shared/components/composed/search-input.js';
import {
  buttonClass, dropdownContentClass, dropdownItemClass, dropdownLabelClass,
  dropdownSeparator, escAttr, escHtml,
} from '../../../../shared/utils/ui.js';
import { STATUSES, PRIORITIES, byValue } from './tasks-data.js';
import { state, filteredTasks } from './tasks-state.js';

/* ---------- 表头排序下拉 ---------- */

export function sortBtn(t, key, label) {
  const s = state.sort;
  const arrow = s.key === key ? (s.dir === 'asc' ? 'arrow-up' : 'arrow-down') : 'chevrons-up-down';
  return (
    '<div class="relative" data-dropdown>' +
    `<button type="button" data-dropdown-trigger data-task-sort="${key}" class="${buttonClass('ghost', 'sm', 'h-8 px-2 font-semibold!')}">` +
    `<span>${label}</span>` +
    iconSvg(arrow, { class: 'size-3.5' }) +
    '</button>' +
    `<div data-dropdown-menu class="${dropdownContentClass('min-w-40')}">` +
    // Reset：恢复种子数组原始排序（参考项目缺陷——排序后无法回到默认序，见状态层注释）
    `<button type="button" data-task-sort-reset data-key="${key}" class="${dropdownItemClass()}">` +
    iconSvg('rotate-ccw', { class: 'size-3.5 text-muted-foreground/70' }) +
    'Reset</button>' +
    dropdownSeparator() +
    `<button type="button" data-task-sort-opt="asc" data-key="${key}" class="${dropdownItemClass()}">` +
    iconSvg('arrow-up', { class: 'size-3.5 text-muted-foreground/70' }) +
    'Asc</button>' +
    `<button type="button" data-task-sort-opt="desc" data-key="${key}" class="${dropdownItemClass()}">` +
    iconSvg('arrow-down', { class: 'size-3.5 text-muted-foreground/70' }) +
    'Desc</button>' +
    dropdownSeparator() +
    `<button type="button" data-task-hide-col data-key="${key}" class="${dropdownItemClass()}">` +
    iconSvg('eye-off', { class: 'size-3.5 text-muted-foreground/70' }) +
    'Hide</button>' +
    '</div></div>'
  );
}

/** 分面过滤器选项列表（filterBtn 与过滤器弹层内搜索共用，保证就地更新与初次渲染一致）。 */
export function filterOptionsHtml(kind) {
  const options = kind === 'status' ? STATUSES : PRIORITIES;
  const sel = kind === 'status' ? state.filterStatus : state.filterPriority;
  const q = (kind === 'status' ? state.filterSearch.status : state.filterSearch.priority).toLowerCase();
  const visible = options.filter((o) => o.label.toLowerCase().indexOf(q) !== -1);
  const list = visible.map((o) => {
    const isSel = sel.indexOf(o.value) !== -1;
    return (
      `<button type="button" data-task-filter-opt="${kind}" data-value="${o.value}" class="${dropdownItemClass('')}">` +
      `<span class="tk-check${isSel ? ' is-checked' : ''}">` +
      iconSvg('check', { class: 'size-3' }) +
      '</span>' +
      (o.icon ? `<span class="text-muted-foreground">${iconSvg(o.icon, { class: 'size-4' })}</span>` : '') +
      `<span>${escHtml(o.label)}</span>` +
      `<span class="ms-auto font-mono text-xs">${filteredTasks().filter((x) => x[kind] === o.value).length}</span>` +
      '</button>'
    );
  }).join('');
  return list || '<div class="px-2 py-6 text-center text-sm text-muted-foreground">No results found.</div>';
}

function filterBtn(t, kind, title, options) {
  const sel = kind === 'status' ? state.filterStatus : state.filterPriority;
  const optSearch = kind === 'status' ? state.filterSearch.status : state.filterSearch.priority;
  let badges = '';
  if (sel.length) {
    badges =
      '<span class="mx-2 h-4 w-px bg-border"></span>' +
      sel.map((v) => {
        const o = byValue(options, v);
        return o
          ? `<span class="hidden rounded-sm bg-secondary px-1.5 text-xs font-normal text-secondary-foreground lg:inline-block">${escHtml(o.label)}</span>`
          : '';
      }).join('') +
      (sel.length > 2
        ? `<span class="rounded-sm bg-secondary px-1.5 text-xs font-normal text-secondary-foreground">${sel.length} selected</span>`
        : '');
  }
  return (
    '<div class="relative" data-dropdown>' +
    `<button type="button" data-dropdown-trigger data-task-filter="${kind}" class="${buttonClass('outline', 'sm', 'h-8 border-dashed')}">` +
    iconSvg('circle-plus', { class: 'size-4' }) +
    escHtml(title) +
    badges +
    '</button>' +
    `<div data-dropdown-menu class="${dropdownContentClass('w-56')}">` +
    searchInputHtml({
      placeholder: title,
      value: optSearch,
      attrs: `data-task-filter-search="${kind}"`,
      class: 'tk-filter-search-wrap',
    }) +
    `<div class="tk-filter-list">${filterOptionsHtml(kind)}</div>` +
    (sel.length
      ? dropdownSeparator() +
        `<button type="button" data-task-filter-clear="${kind}" class="${dropdownItemClass('justify-center! text-center')}">Clear filters</button>`
      : '') +
    '</div></div>'
  );
}

/** 「视图」下拉：逐项勾选列显隐（移植自参考项目）。 */
function viewBtn(t) {
  const cols = [
    { key: 'title', label: t('tasks.col.title') },
    { key: 'status', label: t('tasks.col.status') },
    { key: 'priority', label: t('tasks.col.priority') },
  ];
  return (
    '<div class="relative" data-dropdown>' +
    `<button type="button" data-dropdown-trigger data-task-view class="${buttonClass('outline', 'sm', 'ms-auto hidden h-8 lg:inline-flex')}">` +
    iconSvg('sliders-horizontal', { class: 'size-4' }) +
    escHtml(t('tasks.view')) +
    '</button>' +
    `<div data-dropdown-menu class="${dropdownContentClass('w-48')}">` +
    `<div class="${dropdownLabelClass('')}">${escHtml(t('tasks.toggleCols'))}</div>` +
    dropdownSeparator() +
    cols.map((c) => {
      const vis = state.visibility[c.key];
      return (
        `<button type="button" data-task-view-col="${c.key}" class="${dropdownItemClass('')}">` +
        `<span class="tk-check${vis ? ' is-checked' : ''}">` +
        iconSvg('check', { class: 'size-3' }) +
        '</span>' +
        `<span class="capitalize">${escHtml(c.label)}</span>` +
        '</button>'
      );
    }).join('') +
    '</div></div>'
  );
}

/** 「过滤」下拉：逐项勾选控制左侧各过滤按钮显隐（新增，参考项目无此控件）。 */
function filterMenuBtn(t) {
  const kinds = [
    { key: 'status', label: t('tasks.filter.status') },
    { key: 'priority', label: t('tasks.filter.priority') },
  ];
  const anyOn = kinds.some((k) => state.filterVisibility[k.key]);
  return (
    '<div class="relative" data-dropdown>' +
    `<button type="button" data-dropdown-trigger data-task-filter-menu class="${buttonClass(anyOn ? 'default' : 'outline', 'sm', 'h-8')}">` +
    iconSvg('list-filter', { class: 'size-4' }) +
    escHtml(t('tasks.filter.toggle')) +
    '</button>' +
    `<div data-dropdown-menu class="${dropdownContentClass('w-48')}">` +
    `<div class="${dropdownLabelClass('')}">${escHtml(t('tasks.filter.toggleCols'))}</div>` +
    dropdownSeparator() +
    kinds.map((k) => {
      const vis = state.filterVisibility[k.key];
      return (
        `<button type="button" data-task-filter-toggle-col="${k.key}" class="${dropdownItemClass('')}">` +
        `<span class="tk-check${vis ? ' is-checked' : ''}">` +
        iconSvg('check', { class: 'size-3' }) +
        '</span>' +
        `<span class="capitalize">${escHtml(k.label)}</span>` +
        '</button>'
      );
    }).join('') +
    '</div></div>'
  );
}

/** 「表格设置」下拉：表头显隐/加粗、单元格对齐、斑马纹（新增，参考项目无此控件）。 */
function tableSettingsBtn(t) {
  const tbl = state.table;
  const alignOpts = [
    { value: 'left', label: t('tasks.table.alignLeft') },
    { value: 'center', label: t('tasks.table.alignCenter') },
    { value: 'right', label: t('tasks.table.alignRight') },
  ];
  const toggleItem = (attr, label, on) => (
    `<button type="button" data-${attr} class="${dropdownItemClass('')}">` +
    `<span class="tk-check${on ? ' is-checked' : ''}">` +
    iconSvg('check', { class: 'size-3' }) +
    '</span>' +
    `<span>${escHtml(label)}</span>` +
    '</button>'
  );
  return (
    '<div class="relative" data-dropdown>' +
    `<button type="button" data-dropdown-trigger data-task-table-settings class="${buttonClass('outline', 'sm', 'h-8')}" aria-label="${escAttr(t('tasks.table.title'))}">` +
    iconSvg('settings', { class: 'size-4' }) +
    '</button>' +
    `<div data-dropdown-menu class="${dropdownContentClass('w-52')}">` +
    `<div class="${dropdownLabelClass('')}">${escHtml(t('tasks.table.title'))}</div>` +
    dropdownSeparator() +
    toggleItem('task-tbl-header', t('tasks.table.header'), tbl.header) +
    toggleItem('task-tbl-header-bold', t('tasks.table.headerBold'), tbl.headerBold) +
    dropdownSeparator() +
    `<div class="${dropdownLabelClass('')}">${escHtml(t('tasks.table.align'))}</div>` +
    alignOpts.map((o) => (
      `<button type="button" data-task-tbl-align="${o.value}" class="${dropdownItemClass('')}">` +
      `<span class="tk-check${tbl.align === o.value ? ' is-checked' : ''}">` +
      iconSvg('check', { class: 'size-3' }) +
      '</span>' +
      `<span>${escHtml(o.label)}</span>` +
      '</button>'
    )).join('') +
    dropdownSeparator() +
    toggleItem('task-tbl-zebra', t('tasks.table.zebra'), tbl.zebra) +
    '</div></div>'
  );
}

/* ---------- 工具栏 ---------- */

export function toolbarHtml(t) {
  const isFiltered = state.search !== '' || state.filterStatus.length || state.filterPriority.length;
  return (
    '<div class="flex items-center justify-between">' +
    '<div class="flex flex-1 flex-col-reverse items-start gap-y-2 sm:flex-row sm:items-center sm:space-x-2">' +
    '<div class="tk-search-input-wrap">' +
    searchInputHtml({
      placeholder: t('tasks.searchPlaceholder'),
      value: state.search,
      attrs: 'data-task-search',
      clearLabel: t('tasks.searchPlaceholder'),
    }) +
    '</div>' +
    '<div class="flex gap-x-2">' +
    (state.filterVisibility.status ? filterBtn(t, 'status', t('tasks.filter.status'), STATUSES) : '') +
    (state.filterVisibility.priority ? filterBtn(t, 'priority', t('tasks.filter.priority'), PRIORITIES) : '') +
    '</div>' +
    (isFiltered
      ? `<button type="button" data-task-reset class="${buttonClass('ghost', 'sm', 'h-8 px-2 lg:px-3')}">` +
        escHtml(t('tasks.reset')) +
        iconSvg('x', { class: 'ms-2 size-4' }) +
        '</button>'
      : '') +
    '</div>' +
    '<div class="flex items-center gap-x-2">' +
    viewBtn(t) +
    filterMenuBtn(t) +
    tableSettingsBtn(t) +
    '</div>' +
    '</div>'
  );
}
