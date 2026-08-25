/**
 * group-tree-dialogs —— 分组树弹窗（自 group-tree.js 拆出，自研 Dialog，禁用
 * window.prompt/confirm）。新建（含父级选择）/ 重命名 / 移动到 / 图标（图标库 +
 * Emoji）/ 颜色（圆形拾色器）/ 删除确认。与参考项目 js/core/group-tree.js 弹窗节
 * 逐行对齐。
 */

import { colorPicker } from './color-picker.js';
import { toast } from '../../utils/ui.js';
import { treeChildren, descendants, EMOJIS, allIcons } from './group-tree-helpers.js';
import { esc, ic, iconHtml } from './group-tree-render.js';
import { nodeOf } from './group-tree.js';
/* ---------- 弹窗（自研，禁用 window.prompt/confirm） ---------- */

function openDialog(opts) {
  closeDialog();
  const overlay = document.createElement('div');
  overlay.className = 'gt-overlay';
  overlay.innerHTML =
    '<div class="gt-dialog">' +
    '<div class="gt-dialog-head">' +
    '<span class="gt-dialog-title">' +
    opts.title +
    '</span>' +
    '<button type="button" class="gt-more" data-gt-dlg-close aria-label="关闭">' +
    ic('x') +
    '</button>' +
    '</div>' +
    (opts.desc ? '<div class="gt-dialog-desc">' + opts.desc + '</div>' : '') +
    '<div class="gt-dialog-body">' +
    (opts.body || '') +
    '</div>' +
    '<div class="gt-dialog-foot">' +
    (opts.foot || '') +
    '</div>' +
    '</div>';
  document.body.appendChild(overlay);
  overlay.addEventListener('click', function (e) {
    if (e.target === overlay || e.target.closest('[data-gt-dlg-close]')) closeDialog();
  });
  return overlay;
}
export function closeDialog() {
  const list = document.querySelectorAll('.gt-overlay');
  list.forEach((ov) => {
    ov.remove();
  });
}
function dialogFoot(inst, okLabel) {
  const L = inst.labels();
  return (
    '<button type="button" class="gt-btn gt-btn-ghost" data-gt-dlg-cancel>' +
    esc(L.cancel || '取消') +
    '</button>' +
    '<button type="button" class="gt-btn gt-btn-primary" data-gt-dlg-ok>' +
    esc(okLabel || L.save || '保存') +
    '</button>'
  );
}
function bindDialogFoot(overlay, onOk, validate) {
  overlay.querySelector('[data-gt-dlg-ok]').addEventListener('click', function () {
    const ok = validate ? validate() : true;
    if (ok === false) return; // 校验失败，保持弹窗
    closeDialog();
    onOk();
  });
  const cancel = overlay.querySelector('[data-gt-dlg-cancel]');
  if (cancel) cancel.addEventListener('click', closeDialog);
}

/** 目标父级选择列表（创建/移动共用；excludeId 禁选自身及子孙） */
function parentOptionsHtml(inst, current, excludeId) {
  const nodes = inst.nodes();
  const L = inst.labels();
  let html =
    '<label class="gt-opt' +
    ((current || '') === '' ? ' is-on' : '') +
    '" data-gt-parent=""><span class="gt-opt-dot"></span>' +
    '<span class="gt-opt-name">' +
    esc(L.rootGroup || '根目录(无)') +
    '</span></label>';
  const forbid = excludeId ? descendants(nodes, excludeId) : [];
  function walk(parentId, depth) {
    treeChildren(nodes, parentId).forEach((n) => {
      const disabled = forbid.indexOf(n.id) !== -1;
      html +=
        '<label class="gt-opt' +
        ((current || '') === n.id ? ' is-on' : '') +
        (disabled ? ' is-disabled' : '') +
        '" data-gt-parent="' +
        esc(n.id) +
        '" style="padding-left:' +
        (depth * 0.875 + 0.625) +
        'rem">' +
        '<span class="gt-opt-dot"></span>' +
        '<span class="gt-opt-name">' +
        (n.icon ? '<span class="gt-opt-ic">' + iconHtml(n) + '</span>' : '') +
        esc(n.name) +
        '</span></label>';
      walk(n.id, depth + 1);
    });
  }
  walk('', 0);
  return '<div class="gt-optlist">' + html + '</div>';
}

/** 新建分组（可选父分组，默认根）；module 顶部 + 按钮复用 */
export function openCreateDialog(inst, defaultParentId) {
  const L = inst.labels();
  let picked = defaultParentId || '';
  const overlay = openDialog({
    title: esc(L.newGroup || '新建分组'),
    desc: '',
    body:
      '<div class="gt-field"><label>' +
      esc(L.name || '名称') +
      '</label>' +
      '<input type="text" class="gt-input" data-gt-name placeholder="' +
      esc(L.namePlaceholder || '分组名称') +
      '" /></div>' +
      '<div class="gt-field"><label>' +
      esc(L.parentGroup || '父分组') +
      '</label>' +
      parentOptionsHtml(inst, picked, null) +
      '</div>',
    foot: dialogFoot(inst, L.save || '保存'),
  });
  overlay.addEventListener('click', function (e) {
    const opt = e.target.closest ? e.target.closest('[data-gt-parent]') : null;
    if (!opt) return;
    picked = opt.getAttribute('data-gt-parent') || '';
    overlay.querySelectorAll('[data-gt-parent]').forEach((el) => {
      el.classList.toggle('is-on', el === opt);
    });
  });
  bindDialogFoot(
    overlay,
    function () {
      const name = overlay.querySelector('[data-gt-name]').value.trim();
      if (typeof inst.opts.onCreate === 'function') inst.opts.onCreate(picked, name);
    },
    function () {
      const name = overlay.querySelector('[data-gt-name]').value.trim();
      if (!name) {
        toast(inst, L.nameRequired || '名称不能为空', true);
        return false;
      }
      return true;
    }
  );
  const inp = overlay.querySelector('[data-gt-name]');
  setTimeout(function () {
    inp.focus();
  }, 30);
}

export function openRenameDialog(inst, id) {
  const node = nodeOf(inst, id);
  if (!node) return;
  const L = inst.labels();
  const overlay = openDialog({
    title: esc(L.rename || '重命名'),
    desc: '',
    body:
      '<div class="gt-field"><label>' +
      esc(L.name || '名称') +
      '</label><input type="text" class="gt-input" data-gt-name value="' +
      esc(node.name) +
      '" /></div>',
    foot: dialogFoot(inst, L.save || '保存'),
  });
  bindDialogFoot(
    overlay,
    function () {
      const name = overlay.querySelector('[data-gt-name]').value.trim();
      if (typeof inst.opts.onRename === 'function') inst.opts.onRename(id, name);
    },
    function () {
      const name = overlay.querySelector('[data-gt-name]').value.trim();
      if (!name) {
        toast(inst, L.nameRequired || '名称不能为空', true);
        return false;
      }
      return true;
    }
  );
  const inp = overlay.querySelector('[data-gt-name]');
  setTimeout(function () {
    inp.focus();
    inp.select();
  }, 30);
}

export function openMoveDialog(inst, id) {
  const node = nodeOf(inst, id);
  if (!node) return;
  const L = inst.labels();
  let picked = node.parentId || '';
  const overlay = openDialog({
    title: esc(L.moveTo || '移动到…'),
    desc: '',
    body:
      '<div class="gt-field"><label>' +
      esc(L.chooseParent || '选择目标分组') +
      '</label>' +
      parentOptionsHtml(inst, picked, id) +
      '</div>',
    foot: dialogFoot(inst, L.save || '保存'),
  });
  overlay.addEventListener('click', function (e) {
    const opt = e.target.closest ? e.target.closest('[data-gt-parent]') : null;
    if (!opt || opt.classList.contains('is-disabled')) return;
    picked = opt.getAttribute('data-gt-parent') || '';
    overlay.querySelectorAll('[data-gt-parent]').forEach((el) => {
      el.classList.toggle('is-on', el === opt);
    });
  });
  bindDialogFoot(overlay, function () {
    if (picked === (node.parentId || '')) return;
    if (typeof inst.opts.onMove === 'function') inst.opts.onMove(id, picked, 'inside');
  });
}

/** 图标选择弹窗：图标库 / Emoji 两个页签 */
export function openIconDialog(inst, id) {
  const node = nodeOf(inst, id);
  if (!node) return;
  const L = inst.labels();
  const overlay = openDialog({
    title: esc(L.icon || '设置图标'),
    desc: '',
    body:
      '<div class="gt-tabs">' +
      '<button type="button" class="gt-tab is-on" data-gt-ictab="icon">' +
      esc(L.icon || '图标') +
      '</button>' +
      '<button type="button" class="gt-tab" data-gt-ictab="emoji">' +
      esc(L.emoji || 'Emoji') +
      '</button>' +
      '</div>' +
      '<div class="gt-icpanel" data-gt-icpanel="icon">' +
      searchInputHtml({
        placeholder: L.iconSearch || '搜索图标…',
        attrs: 'data-gt-icsearch',
        class: 'is-compact gt-icsearch',
        clearLabel: L.clear || '清除',
      }) +
      '<div class="gt-icgrid" data-gt-icgrid></div>' +
      '</div>' +
      '<div class="gt-icpanel" data-gt-icpanel="emoji" style="display:none">' +
      '<div class="gt-icgrid" data-gt-emojigrid>' +
      EMOJIS.map((em) => {
        return (
          '<button type="button" class="gt-icbtn is-emoji" data-gt-emojipick="' +
          esc(em) +
          '">' +
          em +
          '</button>'
        );
      }).join('') +
      '</div>' +
      '<div class="gt-emojirow">' +
      '<input type="text" class="gt-input" data-gt-emojiinput placeholder="' +
      esc(L.emojiInput || '粘贴任意 Emoji…') +
      '" />' +
      '<button type="button" class="gt-btn gt-btn-primary" data-gt-emojiok>' +
      esc(L.apply || '应用') +
      '</button>' +
      '</div>' +
      '</div>',
    foot:
      '<button type="button" class="gt-btn gt-btn-danger" data-gt-icclear>' +
      esc(L.clearIcon || '清除图标') +
      '</button>' +
      '<button type="button" class="gt-btn gt-btn-ghost" data-gt-dlg-cancel>' +
      esc(L.cancel || '取消') +
      '</button>',
  });
  const grid = overlay.querySelector('[data-gt-icgrid]');
  function renderGrid(q) {
    const names = allIcons().filter((n) => {
      return !q || n.indexOf(q) !== -1;
    });
    grid.innerHTML = names
      .map((n) => {
        return (
          '<button type="button" class="gt-icbtn" data-gt-icpick="' +
          esc(n) +
          '" data-tip="' +
          esc(n) +
          '">' +
          ic(n) +
          '</button>'
        );
      })
      .join('');
  }
  renderGrid('');
  overlay.addEventListener('click', function (e) {
    const tab = e.target.closest ? e.target.closest('[data-gt-ictab]') : null;
    if (tab) {
      const which = tab.getAttribute('data-gt-ictab');
      overlay.querySelectorAll('[data-gt-ictab]').forEach((el) => {
        el.classList.toggle('is-on', el === tab);
      });
      overlay.querySelectorAll('[data-gt-icpanel]').forEach((el) => {
        el.style.display = el.getAttribute('data-gt-icpanel') === which ? '' : 'none';
      });
      return;
    }
    const pick = e.target.closest ? e.target.closest('[data-gt-icpick]') : null;
    if (pick) {
      const name = pick.getAttribute('data-gt-icpick');
      closeDialog();
      if (typeof inst.opts.onIconChange === 'function') inst.opts.onIconChange(id, name);
      return;
    }
    const epick = e.target.closest ? e.target.closest('[data-gt-emojipick]') : null;
    if (epick) {
      closeDialog();
      if (typeof inst.opts.onIconChange === 'function')
        inst.opts.onIconChange(id, epick.getAttribute('data-gt-emojipick'));
      return;
    }
    if (e.target.closest('[data-gt-emojiok]')) {
      const v = overlay.querySelector('[data-gt-emojiinput]').value.trim();
      if (v) {
        closeDialog();
        if (typeof inst.opts.onIconChange === 'function') inst.opts.onIconChange(id, v);
      }
      return;
    }
    if (e.target.closest('[data-gt-icclear]')) {
      closeDialog();
      if (typeof inst.opts.onIconChange === 'function') inst.opts.onIconChange(id, '');
      return;
    }
  });
  overlay.addEventListener('input', function (e) {
    const t = e.target;
    if (t && t.hasAttribute && t.hasAttribute('data-gt-icsearch')) renderGrid(t.value.trim().toLowerCase());
  });
}

/** 颜色选择弹窗（内嵌公共圆形拾色器） */
export function openColorDialog(inst, id) {
  const node = nodeOf(inst, id);
  if (!node) return;
  const L = inst.labels();
  const overlay = openDialog({
    title: esc(L.color || '设置颜色'),
    desc: '',
    body: '<div class="gt-colorwrap"></div>',
    foot:
      '<button type="button" class="gt-btn gt-btn-ghost" data-gt-dlg-cancel>' +
      esc(L.cancel || '取消') +
      '</button>',
  });
  const wrap = overlay.querySelector('.gt-colorwrap');
  wrap.innerHTML = colorPicker.pickerHtml(node.color || '', {
    showClear: true,
    clearLabel: L.clearColor || '清除颜色',
    applyLabel: L.apply || '应用',
    copiedLabel: L.copied || '已复制',
    onPick: function (value) {
      if (typeof inst.opts.onColorChange === 'function') inst.opts.onColorChange(id, value);
      closeDialog();
    },
    onClear: function () {
      if (typeof inst.opts.onColorChange === 'function') inst.opts.onColorChange(id, '');
      closeDialog();
    },
  });
  const scope = wrap.querySelector('[data-color-picker]');
  if (scope) {
    scope._cpkOpts = {
      showClear: true,
      clearLabel: L.clearColor || '清除颜色',
      applyLabel: L.apply || '应用',
      copiedLabel: L.copied || '已复制',
      onPick: function (value) {
        if (typeof inst.opts.onColorChange === 'function') inst.opts.onColorChange(id, value);
        closeDialog();
      },
      onClear: function () {
        if (typeof inst.opts.onColorChange === 'function') inst.opts.onColorChange(id, '');
        closeDialog();
      },
    };
  }
}

export function openDeleteDialog(inst, id) {
  const node = nodeOf(inst, id);
  if (!node) return;
  const L = inst.labels();
  const overlay = openDialog({
    title: esc(L.deleteConfirm || '删除确认'),
    desc: esc((L.deleteMsg || '确定删除「{name}」及其子分组?路由不受影响。').split('{name}').join(node.name)),
    body: '',
    foot:
      '<button type="button" class="gt-btn gt-btn-ghost" data-gt-dlg-cancel>' +
      esc(L.cancel || '取消') +
      '</button>' +
      '<button type="button" class="gt-btn gt-btn-danger" data-gt-dlg-ok>' +
      esc(L.delete || '删除') +
      '</button>',
  });
  bindDialogFoot(overlay, function () {
    if (typeof inst.opts.onDelete === 'function') inst.opts.onDelete(id);
  });
}

function toastMsg(inst, msg, error) {
  try {
    toast(msg, error ? 'error' : 'default');
  } catch (e) {
    /* 静默 */
  }
}
