/**
 * tag-picker-dialogs —— 标签组件弹窗 / Popover（自 tag-picker.js 拆出，自研
 * Dialog，禁用 window.prompt/confirm）。新建/重命名（Chrome 添加联系人风格锚定
 * Popover，含颜色选择）、删除确认。与参考项目 js/core/tag-picker.js 弹窗节
 * 逐行对齐。
 */

import { colorPicker } from './color-picker.js';
import { toast } from '../../utils/ui.js';
import { esc, escAttr, ic, escapeHtml, resolveColor, PALETTE } from './tag-picker-helpers.js';
import { hideCtx } from './tag-picker.js';
/* ---------- 弹窗（自研，禁用 window.prompt/confirm） ---------- */

let overlay = null;
function openDialog(opts) {
  closeDialog();
  overlay = document.createElement('div');
  overlay.className = 'tp-overlay';
  overlay.innerHTML =
    '<div class="tp-dialog">' +
    '<div class="tp-dialog-head">' +
    '<span class="tp-dialog-title">' +
    opts.title +
    '</span>' +
    '<button type="button" class="tp-dlg-x" data-tp-dlg-close aria-label="">' +
    ic('x') +
    '</button>' +
    '</div>' +
    (opts.desc ? '<div class="tp-dialog-desc">' + opts.desc + '</div>' : '') +
    '<div class="tp-dialog-body">' +
    (opts.body || '') +
    '</div>' +
    '<div class="tp-dialog-foot">' +
    '<button type="button" class="tp-btn" data-tp-dlg-close>' +
    esc(opts.cancelLabel || '取消') +
    '</button>' +
    '<button type="button" class="tp-btn tp-btn-primary" data-tp-dlg-ok>' +
    esc(opts.okLabel || '确定') +
    '</button>' +
    '</div>' +
    '</div>';
  document.body.appendChild(overlay);
  return overlay;
}
function closeDialog() {
  if (overlay && overlay.parentNode) overlay.parentNode.removeChild(overlay);
  overlay = null;
}
document.addEventListener('click', function (e) {
  if (overlay && e.target && (!e.target.closest || !e.target.closest('.tp-dialog'))) {
    closeDialog();
  }
});

/** 标签名合法性：非空、长度、重名（忽略大小写） */
function validateName(inst, name, selfId) {
  const L = inst.labels();
  if (!name) return L.nameRequired || '名称不能为空';
  if (name.length > 40) return (L.nameTooLong || '名称过长') + ' (40)';
  const dup = inst.nodes().some(function (t) {
    return t.id !== selfId && t.name.toLowerCase() === name.toLowerCase();
  });
  if (dup) return L.nameExists || '已存在同名标签';
  return '';
}

/* ---------- 标签新建/重命名：锚定 Popover（Chrome 添加联系人风格，无全屏遮罩） ---------- */

let tagPop = null;
/** 标签表单 HTML（名称 + 色板 + 自定义颜色 + 底部按钮） */
function tagFormHtml(inst, isNew, curName, curColor, picked) {
  const L = inst.labels();
  return (
    '<div class="tp-pop-head">' +
    '<span class="tp-dialog-title">' +
    esc(isNew ? L.newTag || '新建标签' : L.rename || '重命名标签') +
    '</span>' +
    '<button type="button" class="tp-dlg-x" data-tp-dlg-close aria-label="">' +
    ic('x') +
    '</button>' +
    '</div>' +
    (isNew && (L.newTagDesc || '')
      ? '<div class="tp-dialog-desc">' + esc(L.newTagDesc) + '</div>'
      : '') +
    '<div class="tp-dialog-body">' +
    '<div class="tp-field"><label>' +
    esc(L.name || '名称') +
    '</label>' +
    '<input type="text" class="tp-input" data-tp-name placeholder="' +
    escAttr(L.tagNamePlaceholder || '标签名称') +
    '" value="' +
    escAttr(curName) +
    '" maxlength="40" autocomplete="off" /></div>' +
    '<div class="tp-field"><label>' +
    esc(L.color || '颜色') +
    '</label>' +
    '<div class="tp-swatches" data-tp-swatches>' +
    PALETTE.map(function (name) {
      return (
        '<button type="button" class="tp-swatch tp-swatch-lg' +
        (picked === name ? ' is-on' : '') +
        '" data-tp-palette="' +
        name +
        '" data-tip="' +
        name +
        '" style="background:' +
        resolveColor(name) +
        '" aria-label=""></button>'
      );
    }).join('') +
    '<span class="tp-swatch-custom" data-tp-custom-color style="--sw:' +
    (picked && PALETTE.indexOf(picked) === -1 ? resolveColor(picked) : '') +
    '">' +
    ic('palette') +
    '</span>' +
    '</div>' +
    (picked && PALETTE.indexOf(picked) === -1
      ? '<div class="tp-field" data-tp-custom-row><label>' +
        esc(L.customColor || '自定义颜色') +
        '</label><input type="text" class="tp-input" data-tp-hex placeholder="#ff0000" value="' +
        escAttr(picked) +
        '" spellcheck="false" /></div>'
      : '') +
    '</div>' +
    '<div class="tp-dialog-foot">' +
    '<button type="button" class="tp-btn" data-tp-dlg-close>' +
    esc(L.cancel || '取消') +
    '</button>' +
    '<button type="button" class="tp-btn tp-btn-primary" data-tp-dlg-ok>' +
    esc(L.save || '保存') +
    '</button>' +
    '</div>'
  );
}
/** 定位 Popover：锚点下方右对齐，空间不足向上翻转；无锚点居中 */
function positionTagPop(pop, anchorEl) {
  const w = pop.offsetWidth || 320;
  const h = pop.offsetHeight || 220;
  let left, top;
  if (anchorEl && anchorEl.getBoundingClientRect) {
    const rect = anchorEl.getBoundingClientRect();
    left = rect.left;
    top = rect.bottom + 4;
    if (left + w > window.innerWidth - 8) left = Math.max(8, window.innerWidth - w - 8);
    if (top + h > window.innerHeight - 8) top = Math.max(8, rect.top - h - 4);
  } else {
    left = Math.max(8, (window.innerWidth - w) / 2);
    top = Math.max(8, (window.innerHeight - h) / 2);
  }
  pop.style.left = left + 'px';
  pop.style.top = top + 'px';
}
function closeTagPop() {
  if (tagPop && tagPop.parentNode) tagPop.parentNode.removeChild(tagPop);
  tagPop = null;
}

export function openTagDialog(inst, tag, anchorEl) {
  const L = inst.labels();
  const isNew = !tag;
  const curName = tag ? tag.name : '';
  const curColor = tag ? tag.color || '' : '';
  let picked = curColor || '';
  closeTagPop();
  tagPop = document.createElement('div');
  tagPop.className = 'tp-pop';
  tagPop.setAttribute('data-tp-pop', '');
  tagPop.innerHTML = tagFormHtml(inst, isNew, curName, curColor, picked);
  document.body.appendChild(tagPop);
  positionTagPop(tagPop, anchorEl);
  // 自定义颜色按钮 → 圆形拾色器弹窗
  tagPop.querySelector('[data-tp-custom-color]').addEventListener('click', function () {
    colorPicker.pickerDialog(picked, {
      title: L.color || '设置颜色',
      labels: L,
      onPick: function (val) {
        picked = val || '';
        let row = tagPop.querySelector('[data-tp-custom-row]');
        if (!row) {
          const body = tagPop.querySelector('.tp-dialog-body');
          const div = document.createElement('div');
          div.className = 'tp-field';
          div.setAttribute('data-tp-custom-row', '');
          div.innerHTML =
            '<label>' +
            escapeHtml(L.customColor || '自定义颜色') +
            '</label><input type="text" class="tp-input" data-tp-hex value="' +
            escAttr(val || '') +
            '" spellcheck="false" />';
          body.appendChild(div);
        } else {
          const hex = row.querySelector('[data-tp-hex]');
          if (hex) hex.value = val || '';
        }
        const sw = tagPop.querySelector('[data-tp-custom-color]');
        if (sw) sw.style.setProperty('--sw', color.resolveColor(val));
      },
    });
  });
  // 色板点击
  tagPop.addEventListener('click', function (e) {
    const sw = e.target.closest ? e.target.closest('[data-tp-palette]') : null;
    if (!sw) return;
    picked = sw.getAttribute('data-tp-palette');
    tagPop.querySelectorAll('[data-tp-palette]').forEach(function (el) {
      el.classList.toggle('is-on', el === sw);
    });
    const row = tagPop.querySelector('[data-tp-custom-row]');
    if (row) row.parentNode.removeChild(row);
  });
  // hex 输入
  tagPop.addEventListener('input', function (e) {
    const hex = e.target;
    if (!hex || !hex.hasAttribute || !hex.hasAttribute('data-tp-hex')) return;
    picked = hex.value.trim();
  });
  // 确定：校验 → 回调
  tagPop.querySelector('[data-tp-dlg-ok]').addEventListener('click', function () {
    const name = tagPop.querySelector('[data-tp-name]').value.trim();
    const err = validateName(inst, name, tag ? tag.id : '');
    if (err) {
      toastMsg(err, true);
      return;
    }
    let finalColor = picked;
    if (finalColor && PALETTE.indexOf(finalColor) === -1) {
      const parsed = parseColorSafe(finalColor);
      finalColor = parsed ? color.formatHex(parsed) : '';
    }
    closeTagPop();
    if (isNew) {
      if (typeof inst.opts.onCreate === 'function') inst.opts.onCreate(name, finalColor);
    } else if (typeof inst.opts.onRename === 'function') {
      inst.opts.onRename(tag.id, name, finalColor);
    }
  });
  // 回车提交
  tagPop.querySelector('[data-tp-name]').addEventListener('keydown', function (e) {
    if (e.key === 'Enter') tagPop.querySelector('[data-tp-dlg-ok]').click();
  });
  const inp = tagPop.querySelector('[data-tp-name]');
  setTimeout(function () {
    inp.focus();
    if (isNew) inp.select();
    else {
      inp.setSelectionRange(inp.value.length, inp.value.length);
    }
  }, 30);
}
// 点击 Popover 外部关闭（触发打开的动作项除外，避免同一次点击关闭刚打开的弹层）
document.addEventListener('click', function (e) {
  if (!tagPop) return;
  if (e.target && e.target.closest && e.target.closest('[data-tp-dlg-close]')) {
    closeTagPop();
    return;
  }
  if (e.target && e.target.closest && e.target.closest('[data-tp-pop], [data-tp-act], [data-tp-create]')) return;
  closeTagPop();
});
// Esc 关闭 Popover / 右键浮层
document.addEventListener('keydown', function (e) {
  if (e.key !== 'Escape') return;
  closeTagPop();
  hideCtx();
});

function parseColorSafe(v) {
  try {
    return color.parseColor(v);
  } catch (e) {
    return null;
  }
}

export function openDeleteDialog(inst, tag) {
  const L = inst.labels();
  const overlayEl = openDialog({
    title: L.deleteConfirm || '删除标签',
    desc: L.deleteTagMsg || '删除该标签?将从所有路由上移除。',
    body: '',
    okLabel: L.delete || '删除',
    cancelLabel: L.cancel || '取消',
  });
  overlayEl.querySelector('[data-tp-dlg-ok]').classList.add('tp-btn-danger');
  overlayEl.querySelector('[data-tp-dlg-ok]').addEventListener('click', function () {
    closeDialog();
    if (typeof inst.opts.onDelete === 'function') inst.opts.onDelete(tag.id);
  });
}

function toastMsg(msg, isError) {
  try {
    toast(msg, isError ? 'error' : '');
  } catch (e) {
    /* 无 toast 环境静默 */
  }
}

