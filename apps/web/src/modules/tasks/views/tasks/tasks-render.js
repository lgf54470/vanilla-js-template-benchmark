/**
 * tasks 视图 —— 渲染（移植自参考项目 js/modules/tasks/module.js 渲染段）。
 *
 * 数据表格（排序/字段显隐/行菜单/选择）、分页（页码省略号）、批量操作浮动条。
 * 工具栏（搜索/过滤/视图/表格设置）见 tasks-toolbar.js（按 AGENTS.md § 12 拆分）。
 * 抽屉/弹窗见 tasks-dialog.js。
 */

import { iconSvg } from '../../../../shared/icons/index.js';
import {
  buttonClass, dropdownContentClass, dropdownItemClass, dropdownSeparator, escAttr, escHtml,
} from '../../../../shared/utils/ui.js';
import { LABELS, STATUSES, PRIORITIES, PAGE_SIZES, byValue } from './tasks-data.js';
import { state, pageCount, pageTasks, selectedCount, pageNumbers } from './tasks-state.js';
import { toolbarHtml, sortBtn, filterOptionsHtml } from './tasks-toolbar.js';

export { filterOptionsHtml };

/* ---------- 表格 ---------- */

function checkboxHtml(checked, indeterminate, attrs) {
  return (
    `<span class="tk-check${checked || indeterminate ? ' is-checked' : ''}${indeterminate ? ' is-indeterminate' : ''}" data-role="check">` +
    (indeterminate
      ? '<span class="tk-indeterminate"></span>'
      : iconSvg('check', { class: 'size-3' })) +
    '</span>' +
    `<input type="checkbox" ${attrs}${checked ? ' checked' : ''} class="tk-check-input" />`
  );
}

function labelBadge(value) {
  const l = byValue(LABELS, value);
  return l ? `<span class="tk-badge" data-variant="outline">${escHtml(l.label)}</span>` : '';
}

function statusCell(row) {
  const s = byValue(STATUSES, row.status);
  if (!s) return '';
  return (
    '<div class="flex w-28 items-center gap-2">' +
    iconSvg(s.icon, { class: 'size-4 text-muted-foreground' }) +
    `<span>${escHtml(s.label)}</span></div>`
  );
}

function priorityCell(row) {
  const p = byValue(PRIORITIES, row.priority);
  if (!p) return '';
  return (
    '<div class="flex items-center gap-2">' +
    iconSvg(p.icon, { class: 'size-4 text-muted-foreground' }) +
    `<span>${escHtml(p.label)}</span></div>`
  );
}

function rowActionsHtml(t, row) {
  const sub = LABELS.map((l) => (
    `<button type="button" data-task-row-label="${row.id}" data-value="${l.value}" class="${dropdownItemClass(row.label === l.value ? ' bg-accent text-accent-foreground' : '')}">` +
    escHtml(l.label) +
    (row.label === l.value ? iconSvg('check', { class: 'size-4' }) : '') +
    '</button>'
  )).join('');
  return (
    '<div class="relative text-right" data-dropdown>' +
    `<button type="button" data-dropdown-trigger data-task-row-menu="${row.id}" aria-label="${escAttr(t('tasks.openMenu'))}" class="${buttonClass('ghost', 'icon', 'size-8')}">` +
    iconSvg('ellipsis', { class: 'size-4' }) +
    '</button>' +
    `<div data-dropdown-menu class="${dropdownContentClass('w-40 right-0!')}">` +
    `<button type="button" data-task-row-edit="${row.id}" class="${dropdownItemClass()}">${escHtml(t('tasks.row.edit'))}</button>` +
    `<button type="button" disabled class="${dropdownItemClass('data-[disabled]:opacity-50')}">${escHtml(t('tasks.row.copy'))}</button>` +
    `<button type="button" disabled class="${dropdownItemClass('data-[disabled]:opacity-50')}">${escHtml(t('tasks.row.favorite'))}</button>` +
    dropdownSeparator() +
    '<div class="relative" data-dropdown>' +
    `<button type="button" data-dropdown-trigger class="${dropdownItemClass('w-full')}">` +
    escHtml(t('tasks.row.labels')) +
    iconSvg('chevron-right', { class: 'ms-auto size-4' }) +
    '</button>' +
    `<div data-dropdown-menu class="${dropdownContentClass('w-36')}">${sub}</div>` +
    '</div>' +
    dropdownSeparator() +
    `<button type="button" data-task-row-delete="${row.id}" class="${dropdownItemClass('text-destructive! focus-visible:text-destructive! data-[highlighted]:text-destructive!')}">` +
    escHtml(t('tasks.row.delete')) +
    iconSvg('trash-2', { class: 'ms-auto size-4' }) +
    '</button>' +
    '</div></div>'
  );
}

function tableHtml(t) {
  const rows = pageTasks();
  const allPageSelected = rows.length > 0 && rows.every((r) => state.selection[r.id]);
  const somePageSelected = rows.some((r) => state.selection[r.id]);
  const vis = state.visibility;
  const showTitle = vis.title;
  const showStatus = vis.status;
  const showPriority = vis.priority;
  const tbl = state.table;
  const alignCls = tbl.align === 'center' ? 'is-align-center' : tbl.align === 'right' ? 'is-align-right' : 'is-align-left';
  const tblCls = 'tk-table' +
    (tbl.header ? '' : ' is-hide-header') +
    (tbl.headerBold ? '' : ' is-header-light') +
    ` ${alignCls}` +
    (tbl.zebra ? ' is-zebra' : '');

  let bodyHtml;
  if (rows.length === 0) {
    bodyHtml =
      `<tr><td colspan="${4 + (showTitle ? 1 : 0) + (showStatus ? 1 : 0) + (showPriority ? 1 : 0)}" class="h-24 text-center text-muted-foreground">No results.</td></tr>`;
  } else {
    bodyHtml = rows.map((r) => {
      const isSel = !!state.selection[r.id];
      return (
        `<tr class="tk-row${isSel ? ' is-selected' : ''}" data-task-row="${r.id}">` +
        `<td class="tk-td w-12"><label class="tk-checkbox" data-task-check="${r.id}">` +
        checkboxHtml(isSel, false, `data-task-check="${r.id}"`) +
        '</label></td>' +
        `<td class="tk-td w-20 text-muted-foreground">${escHtml(r.id)}</td>` +
        (showTitle
          ? `<td class="tk-td ps-4"><div class="flex items-center space-x-2">` +
            labelBadge(r.label) +
            `<span class="truncate font-medium">${escHtml(r.title)}</span></div></td>`
          : '') +
        (showStatus ? `<td class="tk-td ps-4">${statusCell(r)}</td>` : '') +
        (showPriority ? `<td class="tk-td ps-3">${priorityCell(r)}</td>` : '') +
        `<td class="tk-td">${rowActionsHtml(t, r)}</td>` +
        '</tr>'
      );
    }).join('');
  }

  const thead = tbl.header
    ? '<thead><tr class="border-b">' +
      '<th class="tk-th w-12"><label class="tk-checkbox" data-task-check-all>' +
      checkboxHtml(allPageSelected, !allPageSelected && somePageSelected, 'data-task-check-all') +
      '</label></th>' +
      `<th class="tk-th w-20">${escHtml(t('tasks.col.task'))}</th>` +
      (showTitle ? `<th class="tk-th ps-1">${sortBtn(t, 'title', t('tasks.col.title'))}</th>` : '') +
      (showStatus ? `<th class="tk-th ps-1">${sortBtn(t, 'status', t('tasks.col.status'))}</th>` : '') +
      (showPriority ? `<th class="tk-th ps-1">${sortBtn(t, 'priority', t('tasks.col.priority'))}</th>` : '') +
      '<th class="tk-th"></th>' +
      '</tr></thead>'
    : '';
  return (
    '<div class="overflow-hidden rounded-md border">' +
    `<table class="${tblCls}">` +
    thead +
    `<tbody>${bodyHtml}</tbody>` +
    '</table></div>'
  );
}

/* ---------- 分页 ---------- */

function paginationHtml(t) {
  const current = state.page;
  const total = pageCount();
  const nums = pageNumbers(current, total);
  const btnBase = 'inline-flex h-8 min-w-8 items-center justify-center rounded-md border px-2 text-sm font-medium transition-colors disabled:pointer-events-none disabled:opacity-50';
  return (
    '<div class="tk-pagination">' +
    '<div class="flex items-center gap-2">' +
    '<div class="relative" data-dropdown>' +
    `<button type="button" data-dropdown-trigger class="${buttonClass('outline', 'sm', 'h-8 w-20')}">` +
    `<span>${state.pageSize}</span>` +
    iconSvg('chevrons-up-down', { class: 'size-3.5' }) +
    '</button>' +
    `<div data-dropdown-menu class="${dropdownContentClass('min-w-16')}">` +
    PAGE_SIZES.map((n) => (
      `<button type="button" data-task-page-size="${n}" class="${dropdownItemClass()}">${n}</button>`
    )).join('') +
    '</div></div>' +
    `<p class="hidden text-sm font-medium sm:block">${escHtml(t('tasks.rowsPerPage'))}</p>` +
    '</div>' +
    '<div class="flex items-center gap-1 sm:space-x-1">' +
    `<span class="hidden w-28 text-center text-sm font-medium sm:block">${escHtml(t('tasks.pageOf', { current, total }))}</span>` +
    `<button type="button" data-task-page="first" class="${btnBase}" ${current === 1 ? 'disabled' : ''} aria-label="${escAttr(t('tasks.firstPage'))}">` +
    iconSvg('chevrons-left', { class: 'size-4' }) +
    '</button>' +
    `<button type="button" data-task-page="prev" class="${btnBase}" ${current === 1 ? 'disabled' : ''} aria-label="${escAttr(t('tasks.prevPage'))}">` +
    iconSvg('chevron-left', { class: 'size-4' }) +
    '</button>' +
    nums.map((n) => {
      if (n === '...') return '<span class="px-1 text-sm text-muted-foreground">...</span>';
      return (
        `<button type="button" data-task-page="${n}" class="${btnBase} ${current === n ? 'border-transparent bg-primary text-primary-foreground hover:bg-primary/80' : 'bg-background hover:bg-muted'}" aria-label="${escAttr(t('tasks.goToPage', { n }))}">` +
        n +
        '</button>'
      );
    }).join('') +
    `<button type="button" data-task-page="next" class="${btnBase}" ${current >= total ? 'disabled' : ''} aria-label="${escAttr(t('tasks.nextPage'))}">` +
    iconSvg('chevron-right', { class: 'size-4' }) +
    '</button>' +
    `<button type="button" data-task-page="last" class="${btnBase}" ${current >= total ? 'disabled' : ''} aria-label="${escAttr(t('tasks.lastPage'))}">` +
    iconSvg('chevrons-right', { class: 'size-4' }) +
    '</button>' +
    '</div></div>'
  );
}

/* ---------- 批量操作浮动条 ---------- */

function bulkActionsHtml(t) {
  const count = selectedCount();
  if (!count) return '';
  const dd = (label, iconName, items, action) => (
    '<div class="relative" data-dropdown>' +
    `<button type="button" data-dropdown-trigger data-tip="${escAttr(label)}" aria-label="${escAttr(label)}" class="${buttonClass('outline', 'icon', 'size-8 rounded-md!')}">` +
    iconSvg(iconName, { class: 'size-4' }) +
    '</button>' +
    `<div data-dropdown-menu class="${dropdownContentClass('min-w-40')}">` +
    items.map((it) => (
      `<button type="button" data-task-bulk="${action}" data-value="${it.value}" class="${dropdownItemClass()}">` +
      (it.icon ? `<span class="text-muted-foreground">${iconSvg(it.icon, { class: 'size-4' })}</span>` : '') +
      escHtml(it.label) +
      '</button>'
    )).join('') +
    '</div></div>'
  );
  return (
    '<div role="toolbar" class="tk-bulk-bar">' +
    `<button type="button" data-task-clear-selection class="${buttonClass('outline', 'icon', 'size-6 rounded-full!')}" aria-label="${escAttr(t('tasks.clearSelection'))}" data-tip="${escAttr(t('tasks.clearSelection'))}">` +
    iconSvg('x', { class: 'size-4' }) +
    '</button>' +
    '<span class="mx-1 h-5 w-px bg-border"></span>' +
    '<div class="flex items-center gap-1 text-sm">' +
    '<span class="rounded-lg bg-primary px-2 py-0.5 text-xs font-semibold text-primary-foreground">' +
    count +
    '</span>' +
    `<span class="hidden sm:inline">${escHtml(t(count > 1 ? 'tasks.tasksSelected' : 'tasks.taskSelected'))}</span>` +
    '</div>' +
    '<span class="mx-1 h-5 w-px bg-border"></span>' +
    dd(t('tasks.bulkStatus'), 'circle-arrow-up', STATUSES, 'status') +
    dd(t('tasks.bulkPriority'), 'arrow-up-down', PRIORITIES, 'priority') +
    `<button type="button" data-task-bulk-export class="${buttonClass('outline', 'icon', 'size-8 rounded-md!')}" data-tip="${escAttr(t('tasks.bulkExport'))}" aria-label="${escAttr(t('tasks.bulkExport'))}">` +
    iconSvg('download', { class: 'size-4' }) +
    '</button>' +
    `<button type="button" data-task-bulk-delete class="${buttonClass('destructive', 'icon', 'size-8 rounded-md!')}" data-tip="${escAttr(t('tasks.bulkDelete'))}" aria-label="${escAttr(t('tasks.bulkDelete'))}">` +
    iconSvg('trash-2', { class: 'size-4' }) +
    '</button>' +
    '</div>'
  );
}

/* ---------- 主区域 ---------- */

export function tableRegionHtml(t) {
  return (
    '<div data-task-region class="flex flex-1 flex-col gap-4">' +
    toolbarHtml(t) +
    tableHtml(t) +
    paginationHtml(t) +
    bulkActionsHtml(t) +
    '</div>'
  );
}

export function renderMainHtml(t) {
  return (
    '<div class="mx-auto flex max-w-6xl flex-1 flex-col gap-4 sm:gap-6">' +
    '<div class="flex flex-wrap items-end justify-between gap-2">' +
    '<div>' +
    `<h2 class="text-2xl font-bold tracking-tight">${escHtml(t('tasks.title'))}</h2>` +
    `<p class="text-muted-foreground">${escHtml(t('tasks.desc'))}</p>` +
    '</div>' +
    '<div class="flex gap-2">' +
    `<button type="button" data-task-open="import" class="${buttonClass('outline')}">` +
    `<span>${escHtml(t('tasks.import'))}</span> ` +
    iconSvg('download', { class: 'size-4' }) +
    '</button>' +
    `<button type="button" data-task-open="create" class="${buttonClass('default')}">` +
    `<span>${escHtml(t('tasks.create'))}</span> ` +
    iconSvg('plus', { class: 'size-4' }) +
    '</button>' +
    '</div></div>' +
    tableRegionHtml(t) +
    '<div data-tasks-dialog-root></div>' +
    '</div>'
  );
}
