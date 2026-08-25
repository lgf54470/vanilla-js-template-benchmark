/**
 * layout/workspace —— 工作空间交互（移植自 html-template js/core/workspace.js）。
 *
 * 工作空间状态由 core/settings 统一管理并持久化；本文件只负责交互：
 *  - 侧边栏切换工作空间
 *  - 新增 / 编辑 / 删除工作空间（悬停显示编辑、删除按钮 + 弹窗）
 * 弹窗样式见 shell.css（.ws-*）。
 */

import { iconSvg } from '../shared/icons/index.js';
import { buttonClass, escHtml } from '../shared/utils/ui.js';
import { WORKSPACE_COLORS, WORKSPACE_ICONS } from '../core/settings/defaults.js';

let settingsService = null;
let sync = null;
let i18n = null;
let onFullRender = null;

/** 弹窗草稿状态（新增/编辑共用）。 */
let draft = { mode: 'create', id: '', icon: 'house', color: 'zinc' };
let dialogOpen = false;
let deleteTarget = null;

function t(key) {
  return i18n.t(key);
}

function closeDropdowns() {
  document.querySelectorAll('[data-dropdown-menu]').forEach((m) => m.classList.remove('open'));
  document.querySelectorAll('[data-dropdown-trigger]').forEach((tr) => tr.removeAttribute('aria-expanded'));
}

function iconButtons() {
  return WORKSPACE_ICONS.map((name) => {
    const active = draft.icon === name;
    return (
      `<button type="button" data-ws-icon="${name}" aria-pressed="${active}" class="ws-pick${active ? ' is-active' : ''}" data-tip="${name}">` +
      iconSvg(name, { class: 'size-4' }) +
      '</button>'
    );
  }).join('');
}

function colorButtons() {
  return WORKSPACE_COLORS.map((c) => {
    const active = draft.color === c;
    return (
      `<button type="button" data-ws-color="${c}" aria-pressed="${active}" class="ws-pick${active ? ' is-active' : ''}" data-tip="${c}">` +
      `<span class="ws-dot swatch-${c}"></span>` +
      '</button>'
    );
  }).join('');
}

function errorNode(key) {
  return `<p data-ws-error="${key}" class="ws-error"></p>`;
}

function renderDialog() {
  const isEdit = draft.mode === 'edit';
  return (
    '<div data-workspace-dialog class="ws-dialog-mask">' +
    '<div data-workspace-overlay class="absolute inset-0 bg-black/50"></div>' +
    '<div class="ws-dialog-panel">' +
    `<h2 class="font-heading text-lg font-semibold">${escHtml(t(isEdit ? 'workspace.editTitle' : 'workspace.title'))}</h2>` +
    '<div class="mt-4 space-y-4">' +
    '<div>' +
    `<label class="ws-field-label" for="ws-zhcn">${escHtml(t('workspace.zhCNLabel'))} <span class="text-destructive">*</span></label>` +
    `<input id="ws-zhcn" data-ws-zhcn type="text" class="ws-input" maxlength="40" placeholder="${escHtml(t('workspace.zhCNPlaceholder'))}" />` +
    errorNode('zhcn') +
    '</div>' +
    '<div>' +
    `<label class="ws-field-label" for="ws-en">${escHtml(t('workspace.enLabel'))} <span class="text-destructive">*</span></label>` +
    `<input id="ws-en" data-ws-en type="text" class="ws-input" maxlength="40" placeholder="${escHtml(t('workspace.enPlaceholder'))}"${isEdit ? ' disabled' : ''} />` +
    `<span class="ws-hint">${escHtml(t('workspace.enHint'))}</span>` +
    errorNode('en') +
    '</div>' +
    '<div>' +
    `<label class="ws-field-label" for="ws-zhtw">${escHtml(t('workspace.zhTWLabel'))}</label>` +
    `<input id="ws-zhtw" data-ws-zhtw type="text" class="ws-input" maxlength="40" placeholder="${escHtml(t('workspace.zhTWPlaceholder'))}" />` +
    '</div>' +
    '<div>' +
    `<label class="ws-field-label" for="ws-note">${escHtml(t('workspace.noteLabel'))}</label>` +
    `<textarea id="ws-note" data-ws-note class="ws-textarea" maxlength="200" placeholder="${escHtml(t('workspace.notePlaceholder'))}"></textarea>` +
    '</div>' +
    '<div>' +
    `<span class="ws-field-label">${escHtml(t('workspace.iconLabel'))}</span>` +
    `<div class="ws-grid">${iconButtons()}</div>` +
    '</div>' +
    '<div>' +
    `<span class="ws-field-label">${escHtml(t('workspace.colorLabel'))}</span>` +
    `<div class="ws-grid">${colorButtons()}</div>` +
    '</div>' +
    '</div>' +
    `<div class="mt-6 flex justify-end gap-2">` +
    `<button type="button" data-ws-cancel class="${buttonClass('outline')}">${escHtml(t('workspace.cancel'))}</button>` +
    `<button type="button" data-ws-submit class="${buttonClass('default')}">${escHtml(t(isEdit ? 'workspace.save' : 'workspace.create'))}</button>` +
    '</div></div></div>'
  );
}

function renderDeleteDialog() {
  return (
    '<div data-workspace-delete-dialog class="ws-dialog-mask">' +
    '<div data-ws-delete-overlay class="absolute inset-0 bg-black/50"></div>' +
    '<div class="ws-dialog-panel">' +
    `<h2 class="font-heading text-lg font-semibold">${escHtml(t('workspace.deleteTitle'))}</h2>` +
    `<p class="mt-3 text-sm text-muted-foreground">${escHtml(t('workspace.deleteDesc'))}</p>` +
    '<div class="mt-6 flex justify-end gap-2">' +
    `<button type="button" data-ws-cancel-delete class="${buttonClass('outline')}">${escHtml(t('workspace.cancel'))}</button>` +
    `<button type="button" data-ws-confirm-delete class="${buttonClass('destructive')}">${escHtml(t('workspace.deleteConfirm'))}</button>` +
    '</div></div></div>'
  );
}

function mount(html) {
  const holder = document.createElement('div');
  holder.innerHTML = html;
  while (holder.firstChild) document.body.appendChild(holder.firstChild);
}

function setValue(selector, value) {
  const el = document.querySelector(selector);
  if (el) el.value = value == null ? '' : value;
}

function openDialog(mode, ws) {
  if (dialogOpen) return;
  ws = ws || {};
  draft = {
    mode: mode === 'edit' ? 'edit' : 'create',
    id: mode === 'edit' ? String(ws.id || '') : '',
    icon: WORKSPACE_ICONS.includes(ws.icon) ? ws.icon : 'house',
    color: WORKSPACE_COLORS.includes(ws.color) ? ws.color : 'zinc',
  };
  mount(renderDialog());
  dialogOpen = true;
  setValue('[data-ws-zhcn]', mode === 'edit' ? (ws.names && ws.names['zh-CN']) || ws.name || '' : '');
  setValue('[data-ws-en]', mode === 'edit' ? (ws.names && ws.names.en) || '' : '');
  setValue('[data-ws-zhtw]', mode === 'edit' ? (ws.names && ws.names['zh-TW']) || '' : '');
  setValue('[data-ws-note]', mode === 'edit' ? ws.note || '' : '');
  const first = document.querySelector('[data-ws-zhcn]');
  if (first) first.focus();
}

function openDeleteDialog(id) {
  if (dialogOpen) return;
  if (!settingsService.getSettings().workspaces.some((w) => w.id === id)) return;
  deleteTarget = id;
  mount(renderDeleteDialog());
  dialogOpen = true;
}

function closeDialog() {
  if (!dialogOpen) return;
  const el = document.querySelector('[data-workspace-dialog]');
  if (el) el.remove();
  const del = document.querySelector('[data-workspace-delete-dialog]');
  if (del) del.remove();
  dialogOpen = false;
  deleteTarget = null;
}

function selectIcon(name) {
  draft.icon = name;
  const dialog = document.querySelector('[data-workspace-dialog]');
  if (!dialog) return;
  dialog.querySelectorAll('[data-ws-icon]').forEach((b) => {
    const on = b.getAttribute('data-ws-icon') === name;
    b.classList.toggle('is-active', on);
    b.setAttribute('aria-pressed', String(on));
  });
}

function selectColor(color) {
  draft.color = color;
  const dialog = document.querySelector('[data-workspace-dialog]');
  if (!dialog) return;
  dialog.querySelectorAll('[data-ws-color]').forEach((b) => {
    const on = b.getAttribute('data-ws-color') === color;
    b.classList.toggle('is-active', on);
    b.setAttribute('aria-pressed', String(on));
  });
}

function fieldValue(selector) {
  const el = document.querySelector(selector);
  return el ? el.value.trim() : '';
}

function showError(key, message) {
  const el = document.querySelector(`[data-ws-error="${key}"]`);
  if (el) {
    el.textContent = message;
    el.classList.add('is-visible');
  }
  const input = key === 'zhcn' ? document.querySelector('[data-ws-zhcn]') : document.querySelector('[data-ws-en]');
  if (input) {
    input.classList.add('ws-name-invalid');
    input.focus();
  }
}

function clearError(key) {
  const el = document.querySelector(`[data-ws-error="${key}"]`);
  if (el) {
    el.textContent = '';
    el.classList.remove('is-visible');
  }
}

function submit() {
  const zhCN = fieldValue('[data-ws-zhcn]');
  const en = fieldValue('[data-ws-en]');
  const zhTW = fieldValue('[data-ws-zhtw]');
  const note = fieldValue('[data-ws-note]');
  if (!zhCN) {
    showError('zhcn', t('workspace.requiredZhCN'));
    return;
  }
  if (!en || !settingsService.slugify(en)) {
    showError('en', t('workspace.requiredEn'));
    return;
  }
  const ws = {
    id: draft.mode === 'edit' ? draft.id : '',
    name: zhCN,
    names: { 'zh-CN': zhCN, 'zh-TW': zhTW, en },
    icon: draft.icon,
    color: draft.color,
    note,
  };
  sync.saveWorkspace(ws, draft.mode === 'edit', onFullRender);
  closeDialog();
}

function confirmDelete() {
  const id = deleteTarget;
  closeDialog();
  if (id) sync.deleteWorkspace(id, onFullRender);
}

/** 切换当前工作空间（旧数据落库 → 写全局指针 → 加载新工作空间数据）。 */
function switchTo(id) {
  sync.switchWorkspace(id, onFullRender);
  closeDropdowns();
}

/** 初始化：注入依赖并挂载 document 级事件委托。 */
export function initWorkspaceDialogs({ settingsService: svc, sync: s, i18n: i18nObj, onFullRender: render }) {
  settingsService = svc;
  sync = s;
  i18n = i18nObj;
  onFullRender = render;
}

document.addEventListener('click', (e) => {
  const target = e.target;
  if (!target.closest) return;

  if (target.closest('[data-add-workspace]')) {
    closeDropdowns();
    openDialog('create');
    return;
  }
  const editBtn = target.closest('[data-ws-edit]');
  if (editBtn) {
    closeDropdowns();
    const list = settingsService.getSettings().workspaces || [];
    const targetWs = list.find((w) => w.id === editBtn.getAttribute('data-ws-edit'));
    if (targetWs) openDialog('edit', targetWs);
    return;
  }
  const deleteBtn = target.closest('[data-ws-delete]');
  if (deleteBtn) {
    closeDropdowns();
    openDeleteDialog(deleteBtn.getAttribute('data-ws-delete'));
    return;
  }
  const item = target.closest('[data-workspace]');
  if (item) {
    switchTo(item.getAttribute('data-workspace'));
    return;
  }
  const iconBtn = target.closest('[data-ws-icon]');
  if (iconBtn) {
    selectIcon(iconBtn.getAttribute('data-ws-icon'));
    return;
  }
  const colorBtn = target.closest('[data-ws-color]');
  if (colorBtn) {
    selectColor(colorBtn.getAttribute('data-ws-color'));
    return;
  }
  if (target.closest('[data-ws-submit]')) {
    submit();
    return;
  }
  if (target.closest('[data-ws-confirm-delete]')) {
    confirmDelete();
    return;
  }
  if (
    target.closest('[data-ws-cancel]')
    || target.closest('[data-ws-cancel-delete]')
    || target.closest('[data-workspace-overlay]')
    || target.closest('[data-ws-delete-overlay]')
  ) {
    closeDialog();
  }
});

// 输入后清除非法态
document.addEventListener('input', (e) => {
  const el = e.target;
  if (!el || !el.hasAttribute) return;
  if (el.hasAttribute('data-ws-zhcn')) {
    el.classList.remove('ws-name-invalid');
    clearError('zhcn');
  }
  if (el.hasAttribute('data-ws-en')) {
    el.classList.remove('ws-name-invalid');
    clearError('en');
  }
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && dialogOpen) closeDialog();
});
