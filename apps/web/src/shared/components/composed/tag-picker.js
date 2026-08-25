/**
 * shared/components/composed/tag-picker —— 公共标签多选组件（多模块复用）。
 *
 * 移植自参考项目 js/core/tag-picker.js（100% 行为/样式对齐）：
 *   - 侧栏管理列表：搜索过滤 / 颜色过滤 / 标签行（彩色圆点 + 名称 + 计数 + ⋯）；
 *   - Gmail 式多选下拉（标签 Popover）：搜索 + 全部标签 + 未标记 + 新建入口，
 *     键盘上下选择 / Enter 确认，点击空白关闭；
 *   - 新建/重命名标签：Chrome 添加联系人风格锚定 Popover（无全屏遮罩），
 *     名称 + 颜色（预设色板 + 自定义拾色器）；
 *   - 删除确认（自研 Dialog）。
 * 事件：本文件注册 document 级委托，作用域限定 [data-tp]/[data-tp-picker]。
 * 样式随本文件注入（<style data-tag-picker-style>），与参考一致。
 *
 * 按 AGENTS.md § 12 拆分：纯工具在 tag-picker-helpers.js，渲染在
 * tag-picker-render.js，弹窗在 tag-picker-dialogs.js。
 */

import { fuzzyMatch, highlight, nextColor, PALETTE } from './tag-picker-helpers.js';
import { tagMenuItemsHtml, managerHtml, pickerHtml } from './tag-picker-render.js';
import { openTagDialog, openDeleteDialog } from './tag-picker-dialogs.js';
let SEQ = 0;
const INSTANCES = {};
/* ---------- 实例 ---------- */

function create(opts) {
  opts = opts || {};
  const inst = {
    uid: 'tp-' + ++SEQ,
    opts,
    pickerSearch: '',
    pickerIndex: -1,
    pickerQuery: '',
    managerFilter: '',
    managerColor: '',
    nodes() {
      const fn = opts.nodes;
      return typeof fn === 'function' ? fn() : [];
    },
    labels() {
      return opts.labels || {};
    },
    setPickerSearch(v) {
      inst.pickerSearch = String(v || '');
      inst.pickerIndex = -1;
    },
    setManagerFilter(v) {
      inst.managerFilter = String(v || '');
    },
    setManagerColor(v) {
      inst.managerColor = String(v || '');
    },
    /** 触发宿主整体重渲染（搜索/筛选/增删改后） */
    refresh() {
      if (typeof inst.opts.onRender === 'function') inst.opts.onRender();
    },
    render() {
      return managerHtml(inst);
    },
    pickerHtml(pickedIds) {
      return pickerHtml(inst, pickedIds);
    },
    /** 新建标签 Popover（anchorEl 为触发按钮，用于锚定定位） */
    openCreateDialog(anchorEl) {
      openTagDialog(inst, null, anchorEl || null);
    },
  };
  INSTANCES[inst.uid] = inst;
  return inst;
}

function instOf(el) {
  const root = el && el.closest ? el.closest('[data-tp]') : null;
  if (root) return INSTANCES[root.getAttribute('data-tp')] || null;
  // 多选下拉 Popover 可能挂在 body 下（无 [data-tp] 祖先），从 data-tp-picker 回退解析
  const picker = el && el.closest ? el.closest('[data-tp-picker]') : null;
  if (picker) return INSTANCES[picker.getAttribute('data-tp-picker')] || null;
  return null;
}
function nodeOf(inst, id) {
  const list = inst.nodes();
  for (let i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
  return null;
}

/* ---------- 事件委托 ---------- */

function doManagerAction(inst, el) {
  const act = el.getAttribute('data-tp-act');
  const id = el.getAttribute('data-id');
  const tag = nodeOf(inst, id);
  if (!tag) return;
  if (act === 'rename') openTagDialog(inst, tag, el);
  else if (act === 'color') {
    colorPicker.pickerDialog(tag.color || '', {
      title: inst.labels().color || '设置颜色',
      labels: inst.labels(),
      onPick: function (val) {
        if (typeof inst.opts.onColorChange === 'function') inst.opts.onColorChange(tag.id, val || '');
      },
    });
  } else if (act === 'del') openDeleteDialog(inst, tag);
}

document.addEventListener('click', function (e) {
  const t = e.target;
  if (!t || !t.closest) return;
  // 右键浮层挂在 body 下，先尝试从浮层取实例，再回退到树内解析
  const ctxpop = t.closest('.tp-ctxpop');
  const inst = ctxpop && ctxpop._tpInst ? ctxpop._tpInst : instOf(t);
  if (!inst) return;

  // ⋯ 按钮 → 与右键同款 body 级浮层，锚定按钮下方（修复被侧栏遮挡）；再次点击收起
  const more = t.closest('[data-tp-more]');
  if (more) {
    const mt = nodeOf(inst, more.getAttribute('data-tp-more'));
    if (mt) {
      if (ctxPopup && ctxTrigger === more) hideCtx();
      else showCtx(inst, mt, 0, 0, more);
    }
    return;
  }

  // 管理列表：标签行选中（筛选）/未标记/清除
  const clearRow = t.closest('[data-tp-clear]');
  if (clearRow) {
    if (typeof inst.opts.onSelect === 'function') inst.opts.onSelect('');
    return;
  }
  const noneRow = t.closest('[data-tp-none]');
  if (noneRow) {
    if (typeof inst.opts.onSelect === 'function') inst.opts.onSelect('__none__');
    return;
  }
  const tagRow = t.closest('[data-tp-tag]');
  if (tagRow && !t.closest('[data-tp-act], [data-tp-more]')) {
    if (typeof inst.opts.onSelect === 'function') {
      inst.opts.onSelect(tagRow.getAttribute('data-tp-tag'));
    }
    return;
  }
  // 行内 ⋯ 菜单动作 / 右键浮层项（先收起浮层，避免其盖住后续打开的弹窗）
  const actEl = t.closest('[data-tp-act]');
  if (actEl) {
    if (ctxpop) hideCtx();
    doManagerAction(inst, actEl);
    return;
  }
  // 颜色过滤条
  const colorBtn = t.closest('[data-tp-color]');
  if (colorBtn) {
    inst.setManagerColor(colorBtn.getAttribute('data-tp-color') || '');
    inst.refresh();
    return;
  }
  // 清除搜索由公共组件 search-input 处理（派发 input 事件）
  // 多选下拉：切换标签
  const pick = t.closest('[data-tp-pick]');
  if (pick) {
    if (typeof inst.opts.onToggle === 'function') {
      inst.opts.onToggle(pick.getAttribute('data-tp-pick'));
    }
    return;
  }
  // 多选下拉：创建新标签
  const createBtn = t.closest('[data-tp-create]');
  if (createBtn) {
    const q = inst.pickerSearch.trim();
    if (q) inst.openCreateDialog(createBtn);
    return;
  }
  // 完成
  const done = t.closest('[data-tp-done]');
  if (done) {
    const wrap = t.closest('[data-dropdown]');
    const menu = wrap && wrap.querySelector('[data-dropdown-menu]');
    if (menu) menu.classList.remove('open');
    const trig = wrap && wrap.querySelector('[data-dropdown-trigger]');
    if (trig) trig.removeAttribute('aria-expanded');
    return;
  }
  // 右键菜单（管理列表行内）
  const ctx = t.closest('[data-tp-ctx]');
  if (ctx) {
    doManagerAction(inst, ctx);
    return;
  }
});

// 管理列表搜索输入
document.addEventListener('input', function (e) {
  const t = e.target;
  if (!t || !t.getAttribute) return;
  const inst = instOf(t);
  if (!inst) return;
  if (t.hasAttribute('data-tp-search')) {
    inst.setManagerFilter(t.value);
    inst.refresh();
  }
});

// 多选下拉搜索输入（只重绘下拉内容，不重渲染整页以保焦点）
document.addEventListener('input', function (e) {
  const t = e.target;
  if (!t || !t.getAttribute) return;
  if (!t.hasAttribute('data-tp-pick-search')) return;
  const pickerRoot = t.closest('[data-tp-picker]');
  if (!pickerRoot) return;
  const inst = INSTANCES[pickerRoot.getAttribute('data-tp-picker')];
  if (!inst) return;
  inst.setPickerSearch(t.value);
  // 始终回调（标签 Popover 挂在 body 下，不在 [data-dropdown-menu] 内）
  if (typeof inst.opts.onRenderMenu === 'function') {
    inst.opts.onRenderMenu();
  }
});

// 键盘：多选下拉 ↑↓ 导航 / Enter 选中或创建 / Esc 关闭
document.addEventListener('keydown', function (e) {
  const t = e.target;
  if (!t || !t.getAttribute || !t.hasAttribute('data-tp-pick-search')) return;
  const pickerRoot = t.closest('[data-tp-picker]');
  if (!pickerRoot) return;
  const inst = INSTANCES[pickerRoot.getAttribute('data-tp-picker')];
  if (!inst) return;
  const listEl = pickerRoot.querySelector('[data-tp-pick-list]');
  const opts = listEl ? listEl.querySelectorAll('[data-tp-pick]') : [];
  const createEl = listEl ? listEl.querySelector('[data-tp-create]') : null;
  const max = opts.length + (createEl ? 1 : 0);
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    e.preventDefault();
    const dir = e.key === 'ArrowDown' ? 1 : -1;
    inst.pickerIndex = ((inst.pickerIndex + dir) % max + max) % max;
    const target = inst.pickerIndex < opts.length ? opts[inst.pickerIndex] : createEl;
    if (target) {
      listEl.querySelectorAll('.is-hip').forEach(function (el) {
        el.classList.remove('is-hip');
      });
      target.classList.add('is-hip');
      target.scrollIntoView ? target.scrollIntoView({ block: 'nearest' }) : null;
    }
  } else if (e.key === 'Enter') {
    e.preventDefault();
    if (inst.pickerIndex >= 0 && inst.pickerIndex < opts.length) {
      if (typeof inst.opts.onToggle === 'function') inst.opts.onToggle(opts[inst.pickerIndex].getAttribute('data-tp-pick'));
    } else if (createEl && inst.pickerSearch.trim()) {
      inst.openCreateDialog(createEl);
    }
  } else if (e.key === 'Escape') {
    const wrap = t.closest('[data-dropdown]');
    const menu = wrap && wrap.querySelector('[data-dropdown-menu]');
    if (menu) menu.classList.remove('open');
    const trig = wrap && wrap.querySelector('[data-dropdown-trigger]');
    if (trig) trig.removeAttribute('aria-expanded');
    t.blur();
  }
});

// 右键/⋯ 菜单浮层（统一 body 级 fixed，避免被侧栏遮挡）
let ctxPopup = null;
let ctxTrigger = null;
function showCtx(inst, tag, x, y, anchorEl) {
  hideCtx();
  ctxPopup = document.createElement('div');
  ctxPopup.className = 'tp-ctxpop';
  ctxPopup.innerHTML = tagMenuItemsHtml(inst, tag);
  // 浮层挂在 body 下（不在 [data-tp] 内），把实例引用挂到元素上，
  // 供 document 级 click 委托解析，否则菜单项点击不生效。
  ctxPopup._tpInst = inst;
  document.body.appendChild(ctxPopup);
  const w = ctxPopup.offsetWidth || 160;
  const h = ctxPopup.offsetHeight || 160;
  let left, top;
  if (anchorEl && anchorEl.getBoundingClientRect) {
    const rect = anchorEl.getBoundingClientRect();
    left = rect.right - w;
    top = rect.bottom + 4;
    if (left < 4) left = 4;
    if (top + h > window.innerHeight - 4) top = Math.max(4, rect.top - h - 4);
  } else {
    left = Math.max(4, x || 0);
    top = Math.max(4, y || 0);
  }
  ctxPopup.style.left = left + 'px';
  ctxPopup.style.top = top + 'px';
  if (anchorEl) {
    ctxTrigger = anchorEl;
    anchorEl.setAttribute('aria-expanded', 'true');
  }
}
export function hideCtx() {
  if (ctxTrigger) {
    ctxTrigger.removeAttribute('aria-expanded');
    ctxTrigger = null;
  }
  if (ctxPopup && ctxPopup.parentNode) ctxPopup.parentNode.removeChild(ctxPopup);
  ctxPopup = null;
}
document.addEventListener('contextmenu', function (e) {
  const t = e.target;
  if (!t || !t.closest) return;
  const inst = instOf(t);
  if (!inst) return;
  const row = t.closest('[data-tp-tag]');
  if (!row) return;
  e.preventDefault();
  const tag = nodeOf(inst, row.getAttribute('data-tp-tag'));
  if (!tag) return;
  showCtx(inst, tag, e.clientX, e.clientY);
});
document.addEventListener('click', function (e) {
  if (ctxPopup && e.target && (!e.target.closest || !e.target.closest('.tp-ctxpop, [data-tp-more]'))) hideCtx();
});

/* ---------- 样式注入 ---------- */

function injectStyles() {
  if (typeof document === 'undefined' || !document.head) return;
  const style = document.createElement('style');
  style.setAttribute('data-tag-picker-style', '');
  style.textContent =
    /* 管理列表 */
    '.tp{display:flex;flex-direction:column;min-height:0;flex:1 1 auto}' +
    '.tp-manager{display:flex;flex-direction:column;min-height:0;gap:.25rem;flex:1 1 auto}' +
    '.tp-search{padding:.125rem .375rem}' +
    '.tp-picker-search{display:flex;align-items:center;padding:0 .125rem}' +
    '.tp-input{width:100%;height:1.625rem;border-radius:.4375rem;border:1px solid var(--border,#e4e4e7);background:transparent;color:inherit;padding:0 1.5rem;font-size:.75rem;outline:none}' +
    '.tp-input:focus{border-color:var(--ring,#18181b);box-shadow:0 0 0 2px rgba(24,24,27,.1)}' +
    '.tp-colorbar{display:flex;align-items:center;gap:.1875rem;padding:.125rem .375rem .25rem;flex-wrap:wrap}' +
    '.tp-swatch{width:.875rem;height:.875rem;border-radius:9999px;border:1px solid rgba(0,0,0,.15);padding:0;cursor:pointer;flex-shrink:0}' +
    '.tp-swatch.is-on{outline:2px solid var(--ring,#18181b);outline-offset:1px}' +
    '.tp-body{flex:1 1 auto;min-height:0;overflow-y:auto;display:flex;flex-direction:column;gap:1px;padding:.125rem .375rem .375rem}' +
    '.tp-row{display:flex;align-items:center;gap:.375rem;height:1.625rem;padding:0 .375rem;border-radius:.4375rem;cursor:pointer;user-select:none;position:relative}' +
    '.tp-row:hover{background:var(--accent,#f4f4f5)}' +
    '.tp-row.is-active{background:var(--accent,#f4f4f5);color:var(--foreground,#18181b);box-shadow:inset 0 0 0 1px var(--border,#e4e4e7)}' +
    '.tp-row.tp-root{color:var(--muted-foreground,#71717a);font-weight:500}' +
    '.tp-hash{display:inline-flex;align-items:center;justify-content:center;width:.9375rem;height:.9375rem;flex-shrink:0;font-size:.75rem;font-weight:700;line-height:1;border-radius:.25rem;background:color-mix(in oklab,currentColor 14%,transparent)}' +
    '.tp-hash.tp-hash-root{background:transparent;color:var(--muted-foreground,#71717a)}' +
    '.tp-name{flex:1 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:.8125rem}' +
    '.tp-count{flex-shrink:0;min-width:1.125rem;padding:0 .25rem;height:1rem;line-height:1rem;border-radius:9999px;background:var(--muted,#f4f4f5);color:var(--muted-foreground,#71717a);font-size:.625rem;text-align:center}' +
    '.tp-more{display:inline-flex;align-items:center;justify-content:center;width:1.25rem;height:1.25rem;flex-shrink:0;border-radius:.375rem;border:0;background:transparent;color:var(--muted-foreground,#71717a);cursor:pointer;opacity:0}' +
    '.tp-row:hover .tp-more,.tp-more[aria-expanded="true"]{opacity:1}' +
    '.tp-more:hover{background:var(--background,#fff);color:inherit}' +
    '.tp-more svg{width:.8125rem;height:.8125rem}' +
    '.tp-ctxpop{position:fixed;z-index:1000;min-width:10rem;padding:.25rem;border-radius:.5rem;background:var(--popover,#fff);color:var(--popover-foreground,#18181b);box-shadow:0 8px 24px rgba(0,0,0,.18);border:1px solid var(--border,#e4e4e7)}' +
    '.tp-mi{display:flex;align-items:center;gap:.5rem;width:100%;padding:.375rem .5rem;border:0;border-radius:.375rem;background:transparent;color:inherit;font-size:.8125rem;cursor:pointer;text-align:left;outline:none}' +
    '.tp-mi:hover{background:var(--accent,#f4f4f5)}' +
    '.tp-mi.is-danger{color:var(--destructive,#ef4444)}' +
    '.tp-mi.is-danger:hover{background:color-mix(in oklab,var(--destructive,#ef4444) 10%,transparent)}' +
    '.tp-mi svg{width:.875rem;height:.875rem;flex-shrink:0}' +
    '.tp-msep{height:1px;margin:.25rem .375rem;background:var(--border,#e4e4e7)}' +
    '.tp-empty{padding:.5rem .375rem;font-size:.75rem;color:var(--muted-foreground,#71717a)}' +
    '.tp-body mark{background:transparent;color:inherit;font-weight:700;text-decoration:underline;text-decoration-color:var(--primary,#18181b);text-underline-offset:2px}' +
    /* 多选下拉 */
    '.tp-picker{display:flex;flex-direction:column;width:16rem;max-height:22rem;gap:.25rem}' +
    '.tp-picker .tp-search{padding:0}' +
    '.tp-pick-list{overflow-y:auto;max-height:14rem;display:flex;flex-direction:column;gap:1px;padding:.125rem}' +
    '.tp-opt{display:flex;align-items:center;gap:.4375rem;padding:.3125rem .5rem;border:0;border-radius:.375rem;background:transparent;color:inherit;font-size:.8125rem;cursor:pointer;text-align:left;outline:none;width:100%}' +
    '.tp-opt:hover,.tp-opt.is-hip{background:var(--accent,#f4f4f5)}' +
    '.tp-opt.is-on{color:var(--foreground,#18181b)}' +
    '.tp-opt.is-on .tp-check{background:var(--primary,#18181b);color:var(--primary-foreground,#fff)}' +
    '.tp-check{display:inline-flex;align-items:center;justify-content:center;width:.9375rem;height:.9375rem;flex-shrink:0;border-radius:.25rem;border:1px solid var(--border,#e4e4e7);background:var(--background,#fff);color:transparent}' +
    '.tp-check svg{width:.75rem;height:.75rem}' +
    '.tp-opt-name{flex:1 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}' +
    '.tp-opt-name b{font-weight:600}' +
    '.tp-opt-create{color:var(--primary,#18181b)}' +
    '.tp-opt-plus{display:inline-flex;color:inherit}' +
    '.tp-opt-plus svg{width:.875rem;height:.875rem}' +
    '.tp-pick-foot{display:flex;align-items:center;justify-content:space-between;gap:.5rem;border-top:1px solid var(--border,#e4e4e7);padding:.375rem .125rem 0}' +
    '.tp-pick-count{font-size:.6875rem;color:var(--muted-foreground,#71717a)}' +
    /* 弹窗 */
    /* 新建/重命名标签：锚定 Popover（Chrome 添加联系人风格） */
    '.tp-pop{position:fixed;z-index:1100;width:min(20rem,calc(100vw - 2rem));max-height:calc(100vh - 2rem);overflow-y:auto;border-radius:.75rem;background:var(--popover,#fff);color:var(--popover-foreground,#18181b);box-shadow:0 10px 30px rgba(0,0,0,.18);border:1px solid var(--border,#e4e4e7);padding:.875rem;display:flex;flex-direction:column;gap:.5rem}' +
    '.tp-pop-head{display:flex;align-items:center;justify-content:space-between;gap:.5rem}' +
    '.tp-overlay{position:fixed;inset:0;z-index:80;display:flex;align-items:center;justify-content:center;background:rgba(0,0,0,.45)}' +
    '.tp-dialog{width:min(22rem,calc(100vw-2rem));max-height:calc(100vh-4rem);display:flex;flex-direction:column;border-radius:.75rem;background:var(--popover,#fff);color:var(--popover-foreground,#18181b);box-shadow:0 10px 30px rgba(0,0,0,.18);padding:.875rem}' +
    '.tp-dialog-head{display:flex;align-items:center;justify-content:space-between;margin-bottom:.25rem}' +
    '.tp-dialog-title{font-size:.875rem;font-weight:600}' +
    '.tp-dialog-desc{font-size:.75rem;color:var(--muted-foreground,#71717a);margin-bottom:.5rem}' +
    '.tp-dialog-body{overflow-y:auto;display:flex;flex-direction:column;gap:.625rem;padding:.25rem 0}' +
    '.tp-dialog-foot{display:flex;justify-content:flex-end;gap:.375rem;padding-top:.625rem}' +
    '.tp-field{display:flex;flex-direction:column;gap:.3125rem}' +
    '.tp-field>label{font-size:.75rem;font-weight:500;color:var(--muted-foreground,#71717a)}' +
    '.tp-swatches{display:flex;flex-wrap:wrap;gap:.375rem;align-items:center}' +
    '.tp-swatch-lg{width:1.375rem;height:1.375rem}' +
    '.tp-swatch-custom{display:inline-flex;align-items:center;justify-content:center;width:1.375rem;height:1.375rem;border-radius:9999px;border:1px dashed var(--border,#e4e4e7);cursor:pointer;color:var(--muted-foreground,#71717a);background:var(--sw,transparent)}' +
    '.tp-swatch-custom svg{width:.8125rem;height:.8125rem}' +
    '.tp-btn{height:1.875rem;padding:0 .875rem;border-radius:.4375rem;font-size:.8125rem;font-weight:500;border:1px solid var(--border,#e4e4e7);background:var(--background,#fff);color:inherit;cursor:pointer}' +
    '.tp-btn:hover{opacity:.85}' +
    '.tp-btn-primary{background:var(--primary,#18181b);color:var(--primary-foreground,#fff);border-color:transparent}' +
    '.tp-btn-danger{background:var(--destructive,#ef4444);color:#fff;border-color:transparent}' +
    '.tp-dlg-x{display:inline-flex;align-items:center;justify-content:center;width:1.5rem;height:1.5rem;border:0;border-radius:.375rem;background:transparent;color:var(--muted-foreground,#71717a);cursor:pointer}' +
    '.tp-dlg-x:hover{background:var(--accent,#f4f4f5);color:inherit}' +
    '.tp-dlg-x svg{width:.875rem;height:.875rem}' +
    /* 深色主题微调 */
    '.dark .tp-row:hover,.dark .tp-row.is-active{background:color-mix(in oklab,var(--accent,#f4f4f5) 55%,transparent)}' +
    '.dark .tp-opt:hover,.dark .tp-opt.is-hip{background:color-mix(in oklab,var(--accent,#f4f4f5) 55%,transparent)}' +
    '.dark .tp-count{background:color-mix(in oklab,var(--muted,#f4f4f5) 40%,transparent)}';
  document.head.appendChild(style);
}
injectStyles();

export const tagPicker = {
  create,
  PALETTE,
  fuzzyMatch,
  highlight,
  nextColor,
};
