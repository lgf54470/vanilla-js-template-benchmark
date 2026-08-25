/**
 * tasks 视图 —— 弹层渲染（移植自参考项目 js/modules/tasks/module.js 弹层段）。
 *
 * 新建/编辑抽屉（标题/状态下拉/标签与优先级单选）、单删/多删确认（多删需输入
 * DELETE）、导入弹窗。草稿状态 draft 由 tasks-view.js 持有并注入。
 */

import { iconSvg } from '../../../../shared/icons/index.js';
import {
  buttonClass, dropdownContentClass, dropdownItemClass, escAttr, escHtml,
} from '../../../../shared/utils/ui.js';
import { STATUSES, PRIORITIES, byValue } from './tasks-data.js';

/** 新建/编辑抽屉体。draft 由调用方传入（{title,status,label,priority}）。 */
export function drawerBodyHtml(t, draft, draftError, isUpdate) {
  const statusDd = STATUSES.map((s) => (
    `<button type="button" data-draft-field="status" data-value="${s.value}" class="${dropdownItemClass(draft.status === s.value ? ' bg-accent text-accent-foreground' : '')}">` +
    (s.icon ? `<span class="text-muted-foreground">${iconSvg(s.icon, { class: 'size-4' })}</span>` : '') +
    escHtml(s.label) +
    (draft.status === s.value ? iconSvg('check', { class: 'size-4' }) : '') +
    '</button>'
  )).join('');
  const labelRadio = ['bug', 'feature', 'documentation'].map((value) => {
    const l = byValue([{ value: 'bug', label: 'Bug' }, { value: 'feature', label: 'Feature' }, { value: 'documentation', label: 'Documentation' }], value);
    return (
      '<label class="tk-radio">' +
      `<input type="radio" name="tk-label" data-draft-radio="label" value="${value}"${draft.label === value ? ' checked' : ''} />` +
      '<span class="tk-radio-dot"></span>' +
      `<span class="text-sm">${escHtml(l.label)}</span>` +
      '</label>'
    );
  }).join('');
  const priRadio = PRIORITIES.map((p) => (
    '<label class="tk-radio">' +
    `<input type="radio" name="tk-priority" data-draft-radio="priority" value="${p.value}"${draft.priority === p.value ? ' checked' : ''} />` +
    '<span class="tk-radio-dot"></span>' +
    `<span class="text-sm">${escHtml(p.label)}</span>` +
    '</label>'
  )).join('');
  return (
    '<div class="flex flex-1 flex-col overflow-hidden">' +
    '<div class="px-6 pt-6">' +
    `<h3 class="text-lg font-semibold">${escHtml(isUpdate ? t('tasks.drawer.updateTitle') : t('tasks.drawer.createTitle'))}</h3>` +
    `<p class="mt-1 text-sm text-muted-foreground">${escHtml(isUpdate ? t('tasks.drawer.updateDesc') : t('tasks.drawer.createDesc'))}</p>` +
    '</div>' +
    '<div class="tk-drawer-body">' +
    '<div class="tk-field">' +
    `<label class="tk-label">${escHtml(t('tasks.drawer.title'))}</label>` +
    `<input type="text" data-draft-title value="${escAttr(draft.title)}" placeholder="${escAttr(t('tasks.drawer.titlePlaceholder'))}" class="tk-input" />` +
    (draftError.title ? `<p class="tk-error">${escHtml(draftError.title)}</p>` : '') +
    '</div>' +
    '<div class="tk-field">' +
    `<label class="tk-label">${escHtml(t('tasks.drawer.status'))}</label>` +
    '<div class="relative" data-dropdown>' +
    '<button type="button" data-dropdown-trigger class="tk-input tk-select-trigger">' +
    `<span class="${draft.status ? '' : 'tk-placeholder'}">` +
    (draft.status ? escHtml((byValue(STATUSES, draft.status) || {}).label) : escHtml(t('tasks.drawer.statusPlaceholder'))) +
    '</span>' +
    iconSvg('chevrons-up-down', { class: 'size-3.5 text-muted-foreground' }) +
    '</button>' +
    `<div data-dropdown-menu class="${dropdownContentClass('w-full min-w-40')}">${statusDd}</div>` +
    '</div>' +
    (draftError.status ? `<p class="tk-error">${escHtml(draftError.status)}</p>` : '') +
    '</div>' +
    '<div class="tk-field">' +
    `<label class="tk-label">${escHtml(t('tasks.drawer.label'))}</label>` +
    '<div class="flex flex-col space-y-1">' +
    labelRadio +
    '</div>' +
    (draftError.label ? `<p class="tk-error">${escHtml(draftError.label)}</p>` : '') +
    '</div>' +
    '<div class="tk-field">' +
    `<label class="tk-label">${escHtml(t('tasks.drawer.priority'))}</label>` +
    '<div class="flex flex-col space-y-1">' +
    priRadio +
    '</div>' +
    (draftError.priority ? `<p class="tk-error">${escHtml(draftError.priority)}</p>` : '') +
    '</div>' +
    '</div>' +
    '<div class="tk-drawer-footer">' +
    `<button type="button" data-task-dialog-close class="${buttonClass('outline')}">${escHtml(t('tasks.drawer.close'))}</button>` +
    `<button type="button" data-task-drawer-save class="${buttonClass('default')}">${escHtml(t('tasks.drawer.save'))}</button>` +
    '</div>' +
    '</div>'
  );
}

/** 确认弹窗（单删/多删）与导入弹窗。bulkDeleteInput 由调用方注入。 */
export function confirmDialogHtml(t, dialog, currentRow, bulkDeleteInput, selectedCount) {
  if (dialog === 'delete') {
    const row = currentRow;
    return (
      '<div class="tk-dialog">' +
      '<div class="tk-dialog-head">' +
      '<span class="flex size-8 items-center justify-center rounded-full bg-destructive/10 text-destructive">' +
      iconSvg('triangle-alert', { class: 'size-4' }) +
      '</span>' +
      `<h3 class="text-base font-semibold text-destructive">${escHtml(t('tasks.deleteTitle'))}</h3>` +
      '</div>' +
      `<p class="text-sm text-muted-foreground">${escHtml(t('tasks.deleteDescBefore'))} <strong>${escHtml(row.id)}</strong>. ${escHtml(t('tasks.deleteDescAfter'))}</p>` +
      '<div class="tk-dialog-foot">' +
      `<button type="button" data-task-dialog-close class="${buttonClass('outline')}">${escHtml(t('tasks.deleteCancel'))}</button>` +
      `<button type="button" data-task-confirm-delete class="${buttonClass('destructive')}">${escHtml(t('tasks.deleteConfirm'))}</button>` +
      '</div></div>'
    );
  }
  if (dialog === 'bulk-delete') {
    const n = selectedCount();
    return (
      '<div class="tk-dialog">' +
      '<div class="tk-dialog-head">' +
      '<span class="flex size-8 items-center justify-center rounded-full bg-destructive/10 text-destructive">' +
      iconSvg('triangle-alert', { class: 'size-4' }) +
      '</span>' +
      `<h3 class="text-base font-semibold text-destructive">${escHtml(t(n > 1 ? 'tasks.bulkDeleteTitlePlural' : 'tasks.bulkDeleteTitle', { n }))}</h3>` +
      '</div>' +
      `<p class="mb-4 text-sm text-muted-foreground">${escHtml(t('tasks.bulkDeleteDesc', { count: n }))}</p>` +
      '<label class="tk-field">' +
      `<span class="tk-label">${escHtml(t('tasks.bulkDeleteType', { n: 'DELETE' }))}</span>` +
      `<input type="text" data-task-bulk-delete-input value="${escAttr(bulkDeleteInput)}" placeholder="${escAttr(t('tasks.bulkDeletePlaceholder'))}" class="tk-input" />` +
      '</label>' +
      '<div class="tk-alert">' +
      `<strong>${escHtml(t('tasks.warningTitle'))}</strong>` +
      `<p class="text-sm">${escHtml(t('tasks.warningDesc'))}</p>` +
      '</div>' +
      '<div class="tk-dialog-foot">' +
      `<button type="button" data-task-dialog-close class="${buttonClass('outline')}">${escHtml(t('tasks.deleteCancel'))}</button>` +
      `<button type="button" data-task-confirm-bulk-delete class="${buttonClass('destructive')}"${bulkDeleteInput !== 'DELETE' ? ' disabled' : ''}>${escHtml(t('tasks.deleteConfirm'))}</button>` +
      '</div></div>'
    );
  }
  if (dialog === 'import') {
    return (
      '<div class="tk-dialog">' +
      '<div class="tk-dialog-head">' +
      `<h3 class="text-base font-semibold">${escHtml(t('tasks.importTitle'))}</h3>` +
      '</div>' +
      '<div class="tk-dialog-body">' +
      `<p class="text-sm text-muted-foreground">${escHtml(t('tasks.importDesc'))}</p>` +
      '<div class="tk-field">' +
      `<label class="tk-label">${escHtml(t('tasks.importFile'))}</label>` +
      // 上传控件：标签 + 隐藏原生 file input，点击触发选择文件（参考项目原生 file 不可控/无样式）
      '<label class="tk-file">' +
      iconSvg('upload', { class: 'size-4' }) +
      `<span>${escHtml(t('tasks.importChoose'))}</span>` +
      '<input type="file" data-task-import-file accept=".csv,text/csv" />' +
      '</label>' +
      `<p class="tk-file-hint">${escHtml(t('tasks.importHint'))}</p>` +
      '</div>' +
      '</div>' +
      '<div class="tk-dialog-foot">' +
      `<button type="button" data-task-dialog-close class="${buttonClass('outline')}">${escHtml(t('tasks.importClose'))}</button>` +
      `<button type="button" data-task-confirm-import class="${buttonClass('default')}">${escHtml(t('tasks.importConfirm'))}</button>` +
      '</div></div>'
    );
  }
  return '';
}

/** 依据弹层类型渲染到 [data-tasks-dialog-root]。 */
export function renderDialogInto(root, t, dialog, draft, draftError, currentRow, bulkDeleteInput, selectedCountFn) {
  if (!root) return;
  if (!dialog) {
    root.innerHTML = '';
    return;
  }
  const isDrawer = dialog === 'create' || dialog === 'update';
  if (isDrawer) {
    root.innerHTML =
      '<div class="tk-overlay tk-overlay-drawer" data-task-overlay>' +
      `<div class="tk-drawer" role="dialog" aria-modal="true">${drawerBodyHtml(t, draft, draftError, dialog === 'update')}</div>` +
      '</div>';
    return;
  }
  root.innerHTML = `<div class="tk-overlay" data-task-overlay>${confirmDialogHtml(t, dialog, currentRow, bulkDeleteInput, selectedCountFn)}</div>`;
}
