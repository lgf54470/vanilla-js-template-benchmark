/**
 * shared/icons —— 内联 SVG 图标集（静态字符串，无用户输入，可直接渲染）。
 * 统一 24×24、stroke 1.8、圆角端点，风格近似 feather。
 */

const S = (paths) =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`;

const ICONS = {
  'layout-dashboard': S('<rect x="3" y="3" width="7" height="9" rx="1"/><rect x="14" y="3" width="7" height="5" rx="1"/><rect x="14" y="12" width="7" height="9" rx="1"/><rect x="3" y="16" width="7" height="5" rx="1"/>'),
  'notebook-pen': S('<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/>'),
  'message-square': S('<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>'),
  settings: S('<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/>'),
  sun: S('<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/>'),
  moon: S('<path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/>'),
  monitor: S('<rect x="2" y="3" width="20" height="14" rx="2"/><path d="M8 21h8M12 17v4"/>'),
  plus: S('<path d="M12 5v14M5 12h14"/>'),
  pencil: S('<path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z"/>'),
  trash: S('<path d="M3 6h18M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6M10 11v6M14 11v6"/>'),
  'trash-2': S('<path d="M3 6h18M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M10 11v6M14 11v6"/>'),
  search: S('<circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/>'),
  x: S('<path d="M18 6 6 18M6 6l12 12"/>'),
  check: S('<path d="M20 6 9 17l-5-5"/>'),
  'chevron-down': S('<path d="m6 9 6 6 6-6"/>'),
  'chevron-left': S('<path d="m15 18-6-6 6-6"/>'),
  'chevron-right': S('<path d="m9 18 6-6-6-6"/>'),
  send: S('<path d="m22 2-7 20-4-9-9-4Z"/><path d="M22 2 11 13"/>'),
  tag: S('<path d="M12.586 2.586A2 2 0 0 0 11.172 2H4a2 2 0 0 0-2 2v7.172a2 2 0 0 0 .586 1.414l8.704 8.704a2.426 2.426 0 0 0 3.42 0l6.58-6.58a2.426 2.426 0 0 0 0-3.42z"/><circle cx="7.5" cy="7.5" r=".5" fill="currentColor"/>'),
  'file-text': S('<path d="M14.5 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7.5Z"/><path d="M14 2v6h6M16 13H8M16 17H8M10 9H8"/>'),
  user: S('<path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>'),
  'log-out': S('<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="m16 17 5-5-5-5M21 12H9"/>'),
  menu: S('<path d="M4 6h16M4 12h16M4 18h16"/>'),
  'alert-circle': S('<circle cx="12" cy="12" r="10"/><path d="M12 8v4M12 16h.01"/>'),
  info: S('<circle cx="12" cy="12" r="10"/><path d="M12 16v-4M12 8h.01"/>'),
  'check-circle': S('<path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><path d="m9 11 3 3L22 4"/>'),
  'refresh-cw': S('<path d="M3 12a9 9 0 0 1 15.36-6.36L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-15.36 6.36L3 16"/><path d="M3 21v-5h5"/>'),
  inbox: S('<path d="M22 12h-6l-2 3h-4l-2-3H2"/><path d="M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z"/>'),
  'more-horizontal': S('<circle cx="12" cy="12" r="1" fill="currentColor"/><circle cx="19" cy="12" r="1" fill="currentColor"/><circle cx="5" cy="12" r="1" fill="currentColor"/>'),
  lock: S('<rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>'),
  'shield-check': S('<path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"/><path d="m9 12 2 2 4-4"/>'),
  globe: S('<circle cx="12" cy="12" r="10"/><path d="M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20M2 12h20"/>'),
};

/**
 * 取图标元素；未知图标返回占位。
 * - 返回真实 HTMLElement（而非字符串），避免被 h() 当作纯文本转义；
 * - 尺寸由 CSS 类控制（.icon 默认 1em，跟随父级 font-size）；
 * - 不输出内联样式——严格 CSP（style-src 'self'）禁止 style 属性；
 * - svg 为静态模板字符串（无用户输入），可直接 innerHTML。
 */
export function icon(name, { sizeClass = '' } = {}) {
  const svg = ICONS[name] ?? ICONS.inbox;
  const span = document.createElement('span');
  span.className = `icon ${sizeClass}`.trim();
  span.innerHTML = svg;
  return span;
}

export function hasIcon(name) {
  return Object.prototype.hasOwnProperty.call(ICONS, name);
}

export const ICON_NAMES = Object.freeze(Object.keys(ICONS));

/* ============================================================
 * 移植自 html-template js/core/icons.js（lucide v0.525.0）：
 * - LUCIDE_ICONS 节点数据 → iconSvg(name, attrs) SVG 字符串；
 * - 预览图标（主题/侧边栏/布局示意）→ previewIcon(name, className)。
 * 新 Shell（sidebar/header/设置面板）与后续移植模块统一使用 iconSvg。
 * ============================================================ */

import { LUCIDE_ICONS } from './lucide-data.js';
import { PREVIEW_ICONS } from './preview-icons.js';

export const LUCIDE_BASE_ATTRS = {
  xmlns: 'http://www.w3.org/2000/svg',
  width: '24',
  height: '24',
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  'stroke-width': '2',
  'stroke-linecap': 'round',
  'stroke-linejoin': 'round',
};

/** 图标别名：补齐各模块用到的语义图标（映射到 lucide 集内最接近的图形）。 */
export const ICON_ALIASES = {
  archive: 'package',
  bot: 'brain-circuit',
  brain: 'brain-circuit',
  'circle-x': 'circle-off',
  'ellipsis-vertical': 'ellipsis',
  'file-text': 'scroll-text',
  hash: 'list-filter',
  image: 'image-plus',
  'loader-circle': 'rotate-ccw',
  list: 'list-todo',
  pin: 'circle-arrow-up',
  'plug-zap': 'wrench',
  'refresh-cw': 'rotate-ccw',    square: 'x',
    'thumbs-down': 'circle-x',
    'thumbs-up': 'circle-check',
    trash: 'trash-2',
    upload: 'download',
  };

/** lucide 图标名 → SVG 字符串（未知图标返回空串，与参考项目一致）。 */
export function iconSvg(name, attrs) {
  const key = ICON_ALIASES[name] || name;
  const node = LUCIDE_ICONS[key];
  if (!node) return '';
  const merged = { ...LUCIDE_BASE_ATTRS, ...(attrs || {}) };
  const svgAttrs = Object.keys(merged)
    .map((k) => `${k}="${merged[k]}"`)
    .join(' ');
  const inner = node
    .map((item) => {
      const tag = item[0];
      const a = item[1] || {};
      const attrsStr = Object.keys(a)
        .map((k) => `${k}="${String(a[k]).replace(/"/g, '&quot;')}"`)
        .join(' ');
      return `<${tag} ${attrsStr}></${tag}>`;
    })
    .join('');
  return `<svg ${svgAttrs}>${inner}</svg>`;
}

/** 预览图标（主题/侧边栏/布局示意）→ SVG 字符串。 */
export function previewIcon(name, className) {
  const inner = PREVIEW_ICONS[name] || '';
  return `<svg viewBox="0 0 79.86 51.14" class="block w-16 ${className || ''}">${inner}</svg>`;
}

/** 是否有该 lucide 图标。 */
export function hasLucideIcon(name) {
  const key = ICON_ALIASES[name] || name;
  return Object.prototype.hasOwnProperty.call(LUCIDE_ICONS, key);
}

/** lucide 图标名集合。 */
export const LUCIDE_ICON_NAMES = Object.freeze(Object.keys(LUCIDE_ICONS));
