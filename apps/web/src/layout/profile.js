/**
 * layout/profile —— 配置文件管理交互（移植自 html-template js/core/profile.js，VSCode 风格）。
 *
 * 配置文件保存一组 外观/通知/显示 设置组合，可新建 / 重命名 / 删除 / 切换。
 * 状态由 core/settings 统一管理并持久化；本文件只负责交互：
 * 头像下拉菜单「配置文件」入口 + 管理弹窗。弹窗样式见 shell.css（.pf-*）。
 */

import { iconSvg } from '../shared/icons/index.js';
import { buttonClass, escHtml } from '../shared/utils/ui.js';
import { defaultProfiles, profileDisplayName } from '../core/settings/profiles.js';

let settingsService = null;
let i18n = null;
let onFullRender = null;

let dialogOpen = false;
let deleteTarget = null;
/** 当前弹窗模式：create / rename（提交时判断）。 */
let dialogMode = 'create';

function t(key) {
  return i18n.t(key);
}

function settings() {
  return settingsService.getSettings();
}

function profiles() {
  const s = settings();
  return s.profiles && s.profiles.length ? s.profiles : defaultProfiles();
}

function closeDropdowns() {
  document.querySelectorAll('[data-dropdown-menu]').forEach((m) => m.classList.remove('open'));
  document.querySelectorAll('[data-dropdown-trigger]').forEach((tr) => tr.removeAttribute('aria-expanded'));
}

/** 按触发器位置计算并设置「配置文件」飞出面板的 fixed 坐标（含视口防溢出）。 */
function positionProfileFlyout(wrap) {
  const trigger = wrap && wrap.querySelector('[data-open-profiles-sub]');
  const fly = wrap && wrap.querySelector('[data-profile-flyout]');
  if (!trigger || !fly) return;
  const tr = trigger.getBoundingClientRect();
  // 临时显示量尺寸（display:none 时拿不到宽高）
  fly.style.visibility = 'hidden';
  fly.style.display = 'block';
  const fw = fly.offsetWidth;
  const fh = fly.offsetHeight;
  fly.style.visibility = '';
  fly.style.display = '';
  const gap = 6;
  let left = tr.right + gap;
  let top = tr.top;
  // 水平防溢出：右侧放不下翻到触发器左侧
  if (left + fw > window.innerWidth - gap) left = Math.max(gap, tr.left - fw - gap);
  // 垂直防溢出：下方放不下整体上移贴合视口底部
  if (top + fh > window.innerHeight - gap) top = Math.max(gap, window.innerHeight - fh - gap);
  fly.style.left = `${Math.round(left)}px`;
  fly.style.top = `${Math.round(top)}px`;
}

/** 渲染配置文件列表弹窗（点击条目切换，悬停显示重命名/删除）。 */
function renderListDialog() {
  const list = profiles();
  const activeId = settings().activeProfile;
  const rows = list
    .map((p) => {
      const isActive = p.id === activeId;
      const canDelete = p.id !== 'p-default' && list.length > 1;
      return (
        '<div class="pf-row">' +
        `<button type="button" data-profile="${p.id}" class="pf-row-main${isActive ? ' is-active' : ''}">` +
        '<span class="pf-badge">' + iconSvg('user-cog') + '</span>' +
        `<span class="pf-name">${escHtml(profileDisplayName(p, t))}</span>` +
        (isActive ? '<span class="pf-check">' + iconSvg('circle-check') + '</span>' : '') +
        '</button>' +
        '<span class="pf-actions">' +
        `<button type="button" data-pf-edit="${p.id}" data-tip="${escHtml(t('profiles.rename'))}" aria-label="${escHtml(t('profiles.rename'))}">` +
        iconSvg('pencil') +
        '</button>' +
        (canDelete
          ? `<button type="button" data-pf-delete="${p.id}" class="pf-delete" data-tip="${escHtml(t('profiles.delete'))}" aria-label="${escHtml(t('profiles.delete'))}">` +
            iconSvg('trash-2') +
            '</button>'
          : '') +
        '</span>' +
        '</div>'
      );
    })
    .join('');
  return (
    '<div data-profile-dialog class="pf-dialog-mask">' +
    '<div data-pf-overlay class="absolute inset-0 bg-black/50"></div>' +
    '<div class="pf-dialog-panel">' +
    `<h2 class="font-heading text-lg font-semibold">${escHtml(t('profiles.title'))}</h2>` +
    `<span class="pf-desc">${escHtml(t('profiles.desc'))}</span>` +
    `<div class="pf-list">${rows}</div>` +
    '<button type="button" data-add-profile class="pf-add">' +
    '<span class="pf-add-icon">' + iconSvg('plus') + '</span>' +
    `<span>${escHtml(t('profiles.create'))}</span>` +
    '</button>' +
    '</div></div>'
  );
}

/** 新建 / 重命名弹窗（共用）。 */
function renderNameDialog(mode, currentName) {
  const isRename = mode === 'rename';
  return (
    '<div data-profile-name-dialog class="pf-dialog-mask">' +
    '<div data-pf-overlay class="absolute inset-0 bg-black/50"></div>' +
    '<div class="pf-dialog-panel">' +
    `<h2 class="font-heading text-lg font-semibold">${escHtml(t(isRename ? 'profiles.rename' : 'profiles.create'))}</h2>` +
    '<div class="mt-4">' +
    `<label class="pf-field-label" for="pf-name">${escHtml(t('profiles.nameLabel'))}</label>` +
    `<input id="pf-name" data-pf-name type="text" class="pf-input" maxlength="40" placeholder="${escHtml(t('profiles.namePlaceholder'))}" value="${escHtml(isRename ? currentName : '')}" />` +
    '<p data-pf-error class="pf-error"></p>' +
    '</div>' +
    '<div class="mt-6 flex justify-end gap-2">' +
    `<button type="button" data-pf-cancel class="${buttonClass('outline')}">${escHtml(t('profiles.cancel'))}</button>` +
    `<button type="button" data-pf-submit class="${buttonClass('default')}">${escHtml(t(isRename ? 'profiles.save' : 'profiles.create'))}</button>` +
    '</div></div></div>'
  );
}

function renderDeleteDialog() {
  return (
    '<div data-profile-delete-dialog class="pf-dialog-mask">' +
    '<div data-pf-overlay class="absolute inset-0 bg-black/50"></div>' +
    '<div class="pf-dialog-panel">' +
    `<h2 class="font-heading text-lg font-semibold">${escHtml(t('profiles.deleteTitle'))}</h2>` +
    `<p class="mt-3 text-sm text-muted-foreground">${escHtml(t('profiles.deleteDesc'))}</p>` +
    '<div class="mt-6 flex justify-end gap-2">' +
    `<button type="button" data-pf-cancel-delete class="${buttonClass('outline')}">${escHtml(t('profiles.cancel'))}</button>` +
    `<button type="button" data-pf-confirm-delete class="${buttonClass('destructive')}">${escHtml(t('profiles.delete'))}</button>` +
    '</div></div></div>'
  );
}

function mount(html) {
  const holder = document.createElement('div');
  holder.innerHTML = html;
  while (holder.firstChild) document.body.appendChild(holder.firstChild);
}

/** 打开配置文件列表（头像下拉菜单「配置文件」入口）。 */
function openDialog() {
  if (dialogOpen) return;
  mount(renderListDialog());
  dialogOpen = true;
}

function openNameDialog(mode, name) {
  if (dialogOpen) return;
  mount(renderNameDialog(mode, name));
  dialogOpen = true;
  const input = document.querySelector('[data-pf-name]');
  if (input) {
    input.focus();
    const len = input.value.length;
    input.setSelectionRange(len, len);
  }
}

function openDeleteDialog(id) {
  if (dialogOpen) return;
  if (!profiles().some((p) => p.id === id)) return;
  deleteTarget = id;
  mount(renderDeleteDialog());
  dialogOpen = true;
}

function closeDialog() {
  if (!dialogOpen) return;
  const el = document.querySelector('[data-profile-dialog]');
  if (el) el.remove();
  const name = document.querySelector('[data-profile-name-dialog]');
  if (name) name.remove();
  const del = document.querySelector('[data-profile-delete-dialog]');
  if (del) del.remove();
  dialogOpen = false;
  deleteTarget = null;
}

function showError(message) {
  const el = document.querySelector('[data-pf-error]');
  if (el) {
    el.textContent = message;
    el.classList.add('is-visible');
  }
  const input = document.querySelector('[data-pf-name]');
  if (input) {
    input.classList.add('pf-invalid');
    input.focus();
  }
}

function submitName() {
  const input = document.querySelector('[data-pf-name]');
  const name = input ? input.value.trim() : '';
  if (!name) {
    showError(t('profiles.requiredName'));
    return;
  }
  settingsService.saveProfile(name, dialogMode === 'rename');
  closeDialog();
}

function confirmDelete() {
  const id = deleteTarget;
  closeDialog();
  if (id) settingsService.deleteProfile(id);
}

/** 初始化：注入依赖并挂载 document 级事件委托。 */
export function initProfileDialogs({ settingsService: svc, i18n: i18nObj, onFullRender: render }) {
  settingsService = svc;
  i18n = i18nObj;
  onFullRender = render;
}

// 悬停进入 / 键盘聚焦时按触发器位置摆放飞出面板（fixed 坐标，避免被菜单 overflow 裁剪）
document.addEventListener('mouseover', (e) => {
  const t = e.target;
  if (!t || !t.closest) return;
  const wrap = t.closest('[data-pf-submenu]');
  if (wrap) positionProfileFlyout(wrap);
});
document.addEventListener('focusin', (e) => {
  const t = e.target;
  if (!t || !t.closest) return;
  const wrap = t.closest('[data-pf-submenu]');
  if (wrap) positionProfileFlyout(wrap);
});

document.addEventListener('click', (e) => {
  const target = e.target;
  if (!target.closest) return;

  // 头像菜单「配置文件」子菜单触发器：点击切换右侧飞出列表（触屏/键盘兜底，悬停为主）
  const subTrigger = target.closest('[data-open-profiles-sub]');
  if (subTrigger) {
    const wrap = subTrigger.closest('[data-pf-submenu]');
    if (wrap) {
      wrap.classList.toggle('is-open');
      positionProfileFlyout(wrap);
    }
    return;
  }
  // 头像下拉菜单「配置文件」管理入口（飞出列表底部）
  if (target.closest('[data-open-profiles]')) {
    closeDropdowns();
    openDialog();
    return;
  }
  // 切换配置文件（飞出列表 / 管理弹窗共用）
  const item = target.closest('[data-profile]');
  if (item) {
    const id = item.getAttribute('data-profile');
    if (id && id !== settings().activeProfile) settingsService.switchProfile(id);
    closeDialog();
    closeDropdowns();
    return;
  }
  const editBtn = target.closest('[data-pf-edit]');
  if (editBtn) {
    const editId = editBtn.getAttribute('data-pf-edit');
    const targetProfile = profiles().find((p) => p.id === editId);
    if (targetProfile) {
      dialogMode = 'rename';
      const current = profileDisplayName(targetProfile, t);
      closeDialog();
      openNameDialog('rename', current);
    }
    return;
  }
  const deleteBtn = target.closest('[data-pf-delete]');
  if (deleteBtn) {
    closeDialog();
    openDeleteDialog(deleteBtn.getAttribute('data-pf-delete'));
    return;
  }
  if (target.closest('[data-add-profile]')) {
    dialogMode = 'create';
    closeDialog();
    openNameDialog('create', '');
    return;
  }
  if (target.closest('[data-pf-submit]')) {
    submitName();
    return;
  }
  if (target.closest('[data-pf-confirm-delete]')) {
    confirmDelete();
    return;
  }
  if (
    target.closest('[data-pf-cancel]')
    || target.closest('[data-pf-cancel-delete]')
    || target.closest('[data-pf-overlay]')
  ) {
    closeDialog();
  }
});

// 输入后清除非法态
document.addEventListener('input', (e) => {
  const el = e.target;
  if (el && el.hasAttribute && el.hasAttribute('data-pf-name')) {
    el.classList.remove('pf-invalid');
    const err = document.querySelector('[data-pf-error]');
    if (err) {
      err.textContent = '';
      err.classList.remove('is-visible');
    }
  }
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && dialogOpen) closeDialog();
});
