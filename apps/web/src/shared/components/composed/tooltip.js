/**
 * shared/components/composed/tooltip —— 提示气泡（移植自参考项目 core/tooltip.js）。
 *
 * 任意元素加 data-tip="提示文本" 即获得 shadcn 风格提示气泡，替代原生 title：
 *   - body 级 fixed 浮层（.ui-tip，样式在 layout/shell.css），不受容器裁剪/层叠影响；
 *   - 默认显示在元素上方，空间不足自动翻转下方，水平防溢出；
 *   - 支持鼠标悬停（120ms 防抖）/ 键盘聚焦（无障碍）；
 *   - 点击、滚动、窗口缩放、Esc 时隐藏。
 *
 * 全局事件委托在模块加载时安装一次（幂等）。在 main.js 引入，供 Shell 与各模块
 * 的 data-tip 元素（顶栏/侧边栏/批量操作栏/工作空间图标等）统一生效。
 *
 * 用法：
 *   <button data-tip="删除">×</button>
 *   或编程式：import { showTooltip, hideTooltip } from '.../tooltip.js'
 */

/** 转义 HTML（参考项目 tooltip.js 的 esc）。 */
function esc(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

let tip = null;
let tipAnchor = null;
let hideTimer = null;

function hide() {
  if (hideTimer) {
    clearTimeout(hideTimer);
    hideTimer = null;
  }
  if (tip) {
    tip.remove();
    tip = null;
  }
  tipAnchor = null;
}

function position(anchor) {
  if (!tip) return;
  const w = tip.offsetWidth || 120;
  const h = tip.offsetHeight || 28;
  const rect = anchor.getBoundingClientRect();
  let left = rect.left + rect.width / 2 - w / 2;
  let top = rect.top - h - 8;
  if (top < 8) top = rect.bottom + 8; // 上方放不下 → 下方
  left = Math.max(8, Math.min(left, window.innerWidth - w - 8));
  tip.style.left = `${left}px`;
  tip.style.top = `${top}px`;
}

function show(anchor, text) {
  hide();
  if (!anchor || !text) return;
  tipAnchor = anchor;
  tip = document.createElement('div');
  tip.className = 'ui-tip';
  tip.setAttribute('data-ui-tip', '');
  tip.setAttribute('role', 'tooltip');
  tip.innerHTML = esc(text);
  document.body.appendChild(tip);
  position(anchor);
}

function tipOf(el) {
  return el && el.closest ? el.closest('[data-tip]') : null;
}

/** 全局事件委托（模块加载时安装一次，幂等）。 */
let installed = false;
function installDelegation() {
  if (installed || typeof document === 'undefined') return;
  installed = true;

  // 悬停显示（120ms 防抖）
  document.addEventListener('mouseover', (e) => {
    const el = tipOf(e.target);
    if (!el) return;
    const text = el.getAttribute('data-tip');
    if (!text) return;
    if (tipAnchor === el) return;
    if (hideTimer) clearTimeout(hideTimer);
    hideTimer = setTimeout(() => {
      hideTimer = null;
      show(el, text);
    }, 120);
  });

  document.addEventListener('mouseout', (e) => {
    if (tipOf(e.target)) hide();
  });

  // 键盘聚焦（无障碍）
  document.addEventListener('focusin', (e) => {
    const el = tipOf(e.target);
    if (!el) return;
    const text = el.getAttribute('data-tip');
    if (text) show(el, text);
  });

  document.addEventListener('focusout', (e) => {
    if (tipOf(e.target)) hide();
  });

  // 点击 / Esc / 滚动 / 缩放时隐藏
  document.addEventListener('click', () => hide());
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') hide();
  });
  window.addEventListener('scroll', hide, true);
  window.addEventListener('resize', hide);
}

installDelegation();

/** 编程式调用：显式显示某元素的 data-tip（或任意文本）。 */
export function showTooltip(anchor, text) {
  show(anchor, text);
}

/** 编程式隐藏。 */
export function hideTooltip() {
  hide();
}