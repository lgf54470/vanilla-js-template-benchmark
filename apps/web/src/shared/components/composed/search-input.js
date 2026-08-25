/**
 * shared/components/composed/search-input —— 搜索框公共组件（移植自参考项目 core/search-input.js）。
 *
 * 统一搜索框：前置搜索图标（水平居中）+ 输入框 + 有内容时出现的清除按钮（×）。
 * 行为由**全局事件委托**提供（本文件模块加载时安装一次，幂等）：
 * - 输入时同步切换清除按钮显隐（不重渲染，直接切类）；
 * - 清除按钮点击 → 清空输入、聚焦、派发冒泡 input 事件——消费方既有的
 *   document 级 input 委托自动生效（如 tasks 的 data-task-search 过滤），无需额外接线。
 *
 * 用法：
 *   import { searchInputHtml } from '../../../../shared/components/composed/search-input.js';
 *   searchInputHtml({ placeholder, value, attrs, class, clearLabel })
 *
 * 样式在 shared/styles/composed.css 的 .ui-search*（@layer components，见 AGENTS.md § 7 层序红线）；
 * 依赖 shared/icons 的 iconSvg。
 */

import { iconSvg } from '../../icons/index.js';

/** 转义 HTML 属性值（参考项目 search-input.js 的 esc）。 */
function esc(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * 生成搜索框 HTML（icon + input + 清除按钮）。
 * @param {{ placeholder?: string; value?: string; attrs?: string; class?: string; clearLabel?: string }} [opts]
 * @returns {string}
 */
export function searchInputHtml(opts) {
  const o = opts || {};
  const hasVal = !!(o.value && String(o.value));
  return (
    '<span class="ui-search' +
    (o.class ? ` ${o.class}` : '') +
    '" data-ui-search>' +
    '<span class="ui-search-ic">' + iconSvg('search') + '</span>' +
    `<input type="text" class="ui-search-input" placeholder="${esc(o.placeholder || '')}" value="${esc(o.value || '')}" autocomplete="off"` +
    (o.attrs ? ` ${o.attrs}` : '') +
    ' />' +
    `<button type="button" class="ui-search-clear${hasVal ? ' is-show' : ''}" data-ui-search-clear tabindex="-1" aria-label="${esc(o.clearLabel || '')}">` +
    iconSvg('x') +
    '</button>' +
    '</span>'
  );
}

/* ---------- 全局行为委托（模块加载时安装一次） ---------- */
let installed = false;

function installDelegation() {
  if (installed || typeof document === 'undefined') return;
  installed = true;

  // 输入时同步清除按钮显隐（不重渲染，直接切类）
  document.addEventListener('input', (e) => {
    const t = e.target;
    if (!t || !t.classList || !t.classList.contains('ui-search-input')) return;
    const wrap = t.closest('[data-ui-search]');
    if (!wrap) return;
    const btn = wrap.querySelector('[data-ui-search-clear]');
    if (btn) btn.classList.toggle('is-show', !!t.value);
  });

  // 清除按钮：清空 + 聚焦 + 派发冒泡 input 事件（消费方既有 input 委托生效）
  document.addEventListener('click', (e) => {
    const btn = e.target && e.target.closest ? e.target.closest('[data-ui-search-clear]') : null;
    if (!btn) return;
    const wrap = btn.closest('[data-ui-search]');
    const inp = wrap && wrap.querySelector('input');
    if (!inp) return;
    inp.value = '';
    btn.classList.remove('is-show');
    inp.focus();
    inp.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

installDelegation();
