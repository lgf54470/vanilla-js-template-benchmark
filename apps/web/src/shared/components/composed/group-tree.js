/**
 * shared/components/composed/group-tree —— 公共分组树组件（多模块复用）。
 *
 * 移植自参考项目 js/core/group-tree.js（100% 行为/样式对齐）：
 *   - 多级分组（任意深度），创建时可选父分组（默认根）；
 *   - 右键菜单 + 行尾 ⋯ 菜单：新建子分组 / 新建同级 / 重命名 /
 *     移动到… / 设置图标（图标库 + Emoji）/ 设置颜色（圆形拾色器）/ 删除；
 *   - 父分组点击箭头展开/折叠；提供 expandAll / collapseAll（顶栏按钮）；
 *   - 拖拽移动（插入前/后/内部，禁止移入自身或子孙）；
 *   - 双击名称内联重命名；顶部搜索过滤；
 *   - 节点图标：图标库 / Emoji / 自定义颜色（调色板名或 hex，accent 跟随主题）。
 * 组件只渲染树本体；区块标题与「+」等由宿主模块排版。
 * 事件：本文件注册 document 级委托，作用域限定 [data-gt-tree]，多实例共存。
 * 样式随本文件注入（<style data-group-tree-style>），与参考一致。
 *
 * 按 AGENTS.md § 12 拆分：纯工具在 group-tree-helpers.js，渲染在
 * group-tree-render.js，弹窗在 group-tree-dialogs.js。
 */

import {
  findNode,
  descendants,
  isDescendant,
  treeChildren,
  resolveDrop,
  moveNode,
} from './group-tree-helpers.js';
import { treeHtml, ctxItemsHtml, expandedOf, esc } from './group-tree-render.js';
import {
  openCreateDialog,
  openRenameDialog,
  openMoveDialog,
  openIconDialog,
  openColorDialog,
  openDeleteDialog,
  closeDialog,
} from './group-tree-dialogs.js';

/* ---------- 实例 ---------- */

let SEQ = 0;
const INSTANCES = {};

function create(opts) {
  opts = opts || {};
  const inst = {
    uid: 'gt-' + ++SEQ,
    opts,
    expanded: {},
    filter: '',
    dragId: null,
    nodes() {
      const fn = opts.nodes;
      return typeof fn === 'function' ? fn() : [];
    },
    labels() {
      return opts.labels || {};
    },
    render() {
      return treeHtml(inst);
    },
    expandAll() {
      inst.nodes().forEach((n) => {
        inst.expanded[n.id] = true;
      });
      return inst;
    },
    collapseAll() {
      inst.nodes().forEach((n) => {
        inst.expanded[n.id] = false;
      });
      return inst;
    },
    setFilter(v) {
      inst.filter = String(v || '');
      return inst;
    },
    createDialog(parentId) {
      openCreateDialog(inst, parentId == null ? '' : parentId);
    },
    /** 菜单项 HTML（⋯ 浮层 / 右键浮层共用，body 级按需渲染） */
    menuHtml(id) {
      return ctxItemsHtml(inst, id);
    },
  };
  INSTANCES[inst.uid] = inst;
  return inst;
}

function instOf(el) {
  const root = el && el.closest ? el.closest('[data-gt-tree]') : null;
  if (!root) return null;
  return INSTANCES[root.getAttribute('data-gt-tree')] || null;
}
export function nodeOf(inst, id) {
  return findNode(inst.nodes(), id);
}

/* ---------- 右键/⋯ 菜单浮层（统一 body 级 fixed，避免被侧栏遮挡） ---------- */
let ctxPopup = null;
let ctxTrigger = null;
function showCtxMenu(inst, id, x, y, anchorEl) {
  hideCtxMenu();
  ctxPopup = document.createElement('div');
  ctxPopup.className = 'gt-ctxpop';
  ctxPopup.innerHTML = ctxItemsHtml(inst, id);
  // 浮层挂在 body 下（不在 [data-gt-tree] 内），把实例引用挂到元素上，
  // 供 document 级 click 委托解析，否则菜单项点击不生效。
  ctxPopup._gtInst = inst;
  document.body.appendChild(ctxPopup);
  const w = ctxPopup.offsetWidth || 176;
  const h = ctxPopup.offsetHeight || 240;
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
function hideCtxMenu() {
  if (ctxTrigger) {
    ctxTrigger.removeAttribute('aria-expanded');
    ctxTrigger = null;
  }
  if (ctxPopup) {
    ctxPopup.remove();
    ctxPopup = null;
  }
}

/* ---------- 拖拽 ---------- */
function clearDropIndicators() {
  document.querySelectorAll('[data-gt-zone]').forEach((el) => {
    el.removeAttribute('data-gt-zone');
  });
  document.querySelectorAll('.gt-row.gt-dragging').forEach((el) => {
    el.classList.remove('gt-dragging');
  });
}

/* ---------- 事件委托（全部 document 级，按 [data-gt-tree] 作用域） ---------- */
document.addEventListener('click', (e) => {
  const t = e.target;
  if (!t || !t.closest) return;
  // 右键浮层挂在 body 下，先尝试从浮层取实例，再回退到树内解析
  const ctxpop = t.closest('.gt-ctxpop');
  const inst = ctxpop && ctxpop._gtInst ? ctxpop._gtInst : instOf(t);
  if (!inst) return;
  // ⋯ 按钮 → 与右键同款 body 级浮层，锚定按钮下方（修复被侧栏遮挡）；再次点击收起
  const more = t.closest('[data-gt-more]');
  if (more) {
    if (ctxPopup && ctxTrigger === more) hideCtxMenu();
    else showCtxMenu(inst, more.getAttribute('data-gt-more'), 0, 0, more);
    return;
  }
  // 菜单项（⋯ 浮层 / 右键浮层共用）
  const ctx = t.closest('[data-gt-ctx]');
  if (ctx) {
    doAction(inst, ctx.getAttribute('data-gt-ctx'), ctx.getAttribute('data-id'));
    return;
  }
  // 全部清除（根行）
  if (t.closest('[data-gt-clear]')) {
    if (typeof inst.opts.onSelect === 'function') inst.opts.onSelect(null);
    return;
  }
  // 箭头展开/折叠
  const caret = t.closest('[data-gt-caret]');
  if (caret) {
    const cid = caret.getAttribute('data-gt-caret');
    inst.expanded[cid] = !expandedOf(inst, cid);
    if (typeof inst.opts.onToggle === 'function') inst.opts.onToggle(cid, inst.expanded[cid]);
    rerender(inst);
    return;
  }
  // 节点选中（名称/图标；按钮/输入框/下拉内点击不触发）
  const row = t.closest('[data-gt-id]');
  if (row && !t.closest('button, input, textarea, [data-dropdown]')) {
    const id = row.getAttribute('data-gt-id');
    if (typeof inst.opts.onSelect === 'function') inst.opts.onSelect(id);
    return;
  }
});

function rerender(inst) {
  if (typeof inst.opts.onRender === 'function') inst.opts.onRender();
}

function doAction(inst, act, id) {
  const node = nodeOf(inst, id);
  if (!node) return;
  hideCtxMenu();
  if (act === 'newchild') openCreateDialog(inst, id);
  else if (act === 'newsibling') openCreateDialog(inst, node.parentId || '');
  else if (act === 'rename') openRenameDialog(inst, id);
  else if (act === 'move') openMoveDialog(inst, id);
  else if (act === 'icon') openIconDialog(inst, id);
  else if (act === 'color') openColorDialog(inst, id);
  else if (act === 'del') openDeleteDialog(inst, id);
}

document.addEventListener('contextmenu', (e) => {
  const t = e.target;
  if (!t || !t.closest) return;
  const row = t.closest('[data-gt-id]');
  if (!row) return;
  const inst = instOf(row);
  if (!inst) return;
  e.preventDefault();
  showCtxMenu(inst, row.getAttribute('data-gt-id'), e.clientX, e.clientY);
});

document.addEventListener('dblclick', (e) => {
  const t = e.target;
  if (!t || !t.closest) return;
  const name = t.closest('[data-gt-name]');
  if (!name) return;
  const inst = instOf(name);
  if (!inst) return;
  const id = name.getAttribute('data-gt-name');
  const node = nodeOf(inst, id);
  if (!node) return;
  name.innerHTML =
    '<input type="text" class="gt-inline" data-gt-inline value="' +
    esc(node.name) +
    '" />';
  const inp = name.querySelector('[data-gt-inline]');
  inp.focus();
  inp.select();
  inp._gtId = id;
  inp._gtDone = false;
});

document.addEventListener('input', (e) => {
  const t = e.target;
  if (!t || !t.getAttribute) return;
  const inst = instOf(t);
  if (!inst) return;
  if (t.hasAttribute('data-gt-filter')) {
    inst.setFilter(t.value);
    rerender(inst);
  }
});

document.addEventListener('keydown', (e) => {
  const t = e.target;
  if (!t || !t.getAttribute) return;
  if (e.key === 'Escape') {
    hideCtxMenu();
    closeDialog();
  }
  if (t.hasAttribute('data-gt-inline')) {
    if (e.key === 'Enter') commitInline(instOf(t), t, false);
    else if (e.key === 'Escape') commitInline(instOf(t), t, true);
  }
});

function commitInline(inst, inp, cancel) {
  if (!inp || inp._gtDone) return;
  inp._gtDone = true;
  const id = inp._gtId;
  if (cancel) {
    rerender(inst);
    return;
  }
  const val = inp.value.trim();
  if (val && typeof inst.opts.onRename === 'function') inst.opts.onRename(id, val);
  else rerender(inst);
}

/* ---------- 拖拽事件 ---------- */
document.addEventListener('dragstart', (e) => {
  const t = e.target;
  if (!t || !t.closest) return;
  const row = t.closest('[data-gt-id]');
  if (!row) return;
  const inst = instOf(row);
  if (!inst) return;
  inst.dragId = row.getAttribute('data-gt-id');
  row.classList.add('gt-dragging');
  if (e.dataTransfer) {
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', inst.dragId);
  }
});

document.addEventListener('dragover', (e) => {
  const t = e.target;
  if (!t || !t.closest) return;
  const inst = instOf(t);
  if (!inst || !inst.dragId) return;
  const row = t.closest('[data-gt-id]');
  clearDropIndicators();
  if (row) {
    const targetId = row.getAttribute('data-gt-id');
    const valid = resolveDrop(inst.nodes(), inst.dragId, targetId, 'inside');
    if (!valid) {
      row.setAttribute('data-gt-zone', 'no');
      return;
    }
    const rect = row.getBoundingClientRect();
    const ratio = (e.clientY - rect.top) / Math.max(rect.height, 1);
    const zone = ratio < 0.3 ? 'before' : ratio > 0.7 ? 'after' : 'inside';
    const v2 = resolveDrop(inst.nodes(), inst.dragId, targetId, zone);
    if (!v2) {
      row.setAttribute('data-gt-zone', 'no');
      return;
    }
    row.setAttribute('data-gt-zone', zone);
    if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
    e.preventDefault();
    return;
  }
  if (t.closest('[data-gt-body]')) {
    if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
    e.preventDefault();
  }
});

document.addEventListener('drop', (e) => {
  const t = e.target;
  if (!t || !t.closest) return;
  const inst = instOf(t);
  if (!inst || !inst.dragId) return;
  e.preventDefault();
  const row = t.closest('[data-gt-id]');
  const dragId = inst.dragId;
  inst.dragId = null;
  clearDropIndicators();
  if (row) {
    const zone = row.getAttribute('data-gt-zone') || 'inside';
    if (zone !== 'no' && typeof inst.opts.onMove === 'function') {
      inst.opts.onMove(dragId, row.getAttribute('data-gt-id'), zone);
    }
    return;
  }
  if (t.closest('[data-gt-body]') && typeof inst.opts.onMove === 'function') {
    inst.opts.onMove(dragId, '', 'inside');
  }
});

document.addEventListener('dragend', () => {
  Object.keys(INSTANCES).forEach((key) => {
    INSTANCES[key].dragId = null;
  });
  clearDropIndicators();
});

/* 点击空白处收起菜单（⋯ 按钮除外，避免同一次点击刚打开又收起） */
document.addEventListener('click', (e) => {
  if (ctxPopup && e.target && (!e.target.closest || !e.target.closest('.gt-ctxpop, [data-gt-more]'))) hideCtxMenu();
});

/* ---------- 样式注入 ---------- */
function injectStyles() {
  if (typeof document === 'undefined' || !document.head) return;
  const style = document.createElement('style');
  style.setAttribute('data-group-tree-style', '');
  style.textContent =
    /* 布局 */
    '.gt-tree{display:flex;flex-direction:column;min-height:0;gap:.125rem}' +
    '.gt-filter{padding:.125rem .375rem .25rem;flex-shrink:0}' +
    '.gt-scroll{flex:1 1 auto;min-height:0;overflow-y:auto;display:flex;flex-direction:column;gap:1px;padding-bottom:.375rem}' +
    /* 行 */
    '.gt-row{display:flex;align-items:center;gap:.25rem;height:1.75rem;padding-right:.375rem;border-radius:.4375rem;cursor:pointer;user-select:none;position:relative}' +
    '.gt-row:hover{background:var(--accent,#f4f4f5)}' +
    '.gt-row.is-active{background:var(--accent,#f4f4f5);color:var(--foreground,#18181b)}' +
    '.gt-row[data-gt-zone="before"]{box-shadow:0 -1px 0 0 var(--primary,#18181b)}' +
    '.gt-row[data-gt-zone="after"]{box-shadow:0 1px 0 0 var(--primary,#18181b)}' +
    '.gt-row[data-gt-zone="inside"]{outline:1px solid var(--primary,#18181b);outline-offset:-1px}' +
    '.gt-row[data-gt-zone="no"]{opacity:.45}' +
    '.gt-row.gt-dragging{opacity:.45}' +
    '.gt-row.gt-root{color:var(--muted-foreground,#71717a);font-weight:500}' +
    '.gt-caret{display:inline-flex;align-items:center;justify-content:center;width:1rem;height:1rem;flex-shrink:0;color:var(--muted-foreground,#71717a);transition:transform .12s}' +
    '.gt-caret svg{width:.75rem;height:.75rem}' +
    '.gt-caret.is-open{transform:rotate(90deg)}' +
    '.gt-caret.is-leaf{visibility:hidden}' +
    '.gt-ic{display:inline-flex;align-items:center;justify-content:center;width:1.125rem;height:1.125rem;flex-shrink:0;color:var(--muted-foreground,#71717a)}' +
    '.gt-ic svg{width:.9375rem;height:.9375rem}' +
    '.gt-emoji{font-size:.8125rem;line-height:1}' +
    '.gt-name{flex:1 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:.8125rem}' +
    '.gt-count{flex-shrink:0;min-width:1.125rem;padding:0 .25rem;height:1rem;line-height:1rem;border-radius:9999px;background:var(--muted,#f4f4f5);color:var(--muted-foreground,#71717a);font-size:.625rem;text-align:center}' +
    '.gt-inline{width:100%;height:1.375rem;border-radius:.3125rem;border:1px solid var(--ring,#18181b);background:var(--background,#fff);color:inherit;padding:0 .25rem;font-size:.8125rem;outline:none}' +
    /* ⋯ 菜单 */
    '.gt-more{display:inline-flex;align-items:center;justify-content:center;width:1.375rem;height:1.375rem;flex-shrink:0;border-radius:.375rem;border:0;background:transparent;color:var(--muted-foreground,#71717a);cursor:pointer;opacity:0}' +
    '.gt-row:hover .gt-more,.gt-more[aria-expanded="true"]{opacity:1}' +
    '.gt-more:hover{background:var(--background,#fff);color:inherit}' +
    '.gt-more svg{width:.875rem;height:.875rem}' +
    '.gt-ctxpop{position:fixed;z-index:1000;min-width:11rem;padding:.25rem;border-radius:.5rem;background:var(--popover,#fff);color:var(--popover-foreground,#18181b);box-shadow:0 8px 24px rgba(0,0,0,.18);border:1px solid var(--border,#e4e4e7)}' +
    '.gt-ctxitem{display:flex;align-items:center;gap:.5rem;width:100%;padding:.375rem .5rem;border:0;border-radius:.375rem;background:transparent;color:inherit;font-size:.8125rem;cursor:pointer;text-align:left;outline:none}' +
    '.gt-ctxitem:hover{background:var(--accent,#f4f4f5)}' +
    '.gt-ctxitem.is-danger{color:var(--destructive,#ef4444)}' +
    '.gt-ctxitem.is-danger:hover{background:color-mix(in oklab,var(--destructive,#ef4444) 10%,transparent)}' +
    '.gt-ctxitem svg{width:.875rem;height:.875rem;flex-shrink:0}' +
    '.gt-ctxsep{height:1px;margin:.25rem .375rem;background:var(--border,#e4e4e7)}' +
    '.gt-empty{padding:.5rem .375rem;font-size:.75rem;color:var(--muted-foreground,#71717a)}' +
    /* 弹窗 */
    '.gt-overlay{position:fixed;inset:0;z-index:80;display:flex;align-items:center;justify-content:center;background:rgba(0,0,0,.45)}' +
    '.gt-dialog{width:min(22rem,calc(100vw-2rem));max-height:calc(100vh-4rem);display:flex;flex-direction:column;border-radius:.75rem;background:var(--popover,#fff);color:var(--popover-foreground,#18181b);box-shadow:0 10px 30px rgba(0,0,0,.18);padding:.875rem}' +
    '.gt-dialog-head{display:flex;align-items:center;justify-content:space-between;margin-bottom:.25rem}' +
    '.gt-dialog-head .gt-more{opacity:1}' +
    '.gt-dialog-title{font-size:.875rem;font-weight:600}' +
    '.gt-dialog-desc{font-size:.75rem;color:var(--muted-foreground,#71717a);margin-bottom:.5rem}' +
    '.gt-dialog-body{overflow-y:auto;display:flex;flex-direction:column;gap:.5rem;padding:.25rem 0}' +
    '.gt-dialog-foot{display:flex;justify-content:flex-end;gap:.375rem;padding-top:.625rem}' +
    '.gt-field{display:flex;flex-direction:column;gap:.3125rem}' +
    '.gt-field>label{font-size:.75rem;font-weight:500;color:var(--muted-foreground,#71717a)}' +
    '.gt-input{height:1.875rem;border-radius:.4375rem;border:1px solid var(--border,#e4e4e7);background:var(--background,#fff);color:inherit;padding:0 .5rem;font-size:.8125rem;outline:none}' +
    '.gt-input:focus{border-color:var(--ring,#18181b);box-shadow:0 0 0 2px rgba(24,24,27,.1)}' +
    '.gt-optlist{max-height:12rem;overflow-y:auto;border:1px solid var(--border,#e4e4e7);border-radius:.4375rem;padding:.25rem}' +
    '.gt-opt{display:flex;align-items:center;gap:.4375rem;padding:.3125rem .5rem;border-radius:.3125rem;font-size:.8125rem;cursor:pointer}' +
    '.gt-opt:hover{background:var(--accent,#f4f4f5)}' +
    '.gt-opt.is-on{background:var(--accent,#f4f4f5);font-weight:500}' +
    '.gt-opt.is-disabled{opacity:.4;cursor:not-allowed}' +
    '.gt-opt-dot{width:.5rem;height:.5rem;border-radius:9999px;border:1px solid var(--muted-foreground,#71717a);flex-shrink:0}' +
    '.gt-opt.is-on .gt-opt-dot{border:2px solid var(--primary,#18181b)}' +
    '.gt-opt-name{display:inline-flex;align-items:center;gap:.25rem;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}' +
    '.gt-opt-ic{display:inline-flex}' +
    '.gt-opt-ic svg{width:.8125rem;height:.8125rem}' +
    '.gt-btn{height:1.875rem;padding:0 .875rem;border-radius:.4375rem;font-size:.8125rem;font-weight:500;border:1px solid var(--border,#e4e4e7);background:var(--background,#fff);color:inherit;cursor:pointer}' +
    '.gt-btn:hover{opacity:.85}' +
    '.gt-btn-primary{background:var(--primary,#18181b);color:var(--primary-foreground,#fff);border-color:transparent}' +
    '.gt-btn-ghost{border-color:transparent;background:transparent;color:var(--muted-foreground,#71717a)}' +
    '.gt-btn-danger{background:var(--destructive,#ef4444);color:#fff;border-color:transparent}' +
    /* 图标页签 */
    '.gt-tabs{display:flex;gap:.25rem;border-bottom:1px solid var(--border,#e4e4e7);padding-bottom:.375rem}' +
    '.gt-tab{flex:1;height:1.75rem;border:0;border-radius:.375rem;background:transparent;color:var(--muted-foreground,#71717a);font-size:.8125rem;cursor:pointer}' +
    '.gt-tab.is-on{background:var(--accent,#f4f4f5);color:var(--foreground,#18181b);font-weight:500}' +
    '.gt-icpanel{display:flex;flex-direction:column;gap:.4375rem}' +
    '.gt-icgrid{display:grid;grid-template-columns:repeat(auto-fill,minmax(1.875rem,1fr));gap:.25rem;max-height:13rem;overflow-y:auto;padding:.125rem}' +
    '.gt-icbtn{display:inline-flex;align-items:center;justify-content:center;aspect-ratio:1;border:1px solid var(--border,#e4e4e7);border-radius:.375rem;background:var(--background,#fff);color:inherit;cursor:pointer;padding:0}' +
    '.gt-icbtn:hover{border-color:var(--ring,#18181b);background:var(--accent,#f4f4f5)}' +
    '.gt-icbtn svg{width:1rem;height:1rem}' +
    '.gt-icbtn.is-emoji{font-size:1.0625rem;aspect-ratio:auto;height:1.875rem}' +
    '.gt-emojirow{display:flex;gap:.375rem}' +
    '.gt-emojirow .gt-input{flex:1;min-width:0}' +
    '.gt-colorwrap{display:flex;justify-content:center;padding:.125rem 0}' +
    /* 深色主题微调 */
    '.dark .gt-row:hover,.dark .gt-row.is-active{background:color-mix(in oklab,var(--accent,#f4f4f5) 55%,transparent)}' +
    '.dark .gt-opt:hover,.dark .gt-opt.is-on{background:color-mix(in oklab,var(--accent,#f4f4f5) 55%,transparent)}' +
    '.dark .gt-count{background:color-mix(in oklab,var(--muted,#f4f4f5) 40%,transparent)}';
  document.head.appendChild(style);
}
injectStyles();

export const groupTree = {
  create,
  descendants,
  isDescendant,
  treeChildren,
  resolveDrop,
  moveNode,
};
