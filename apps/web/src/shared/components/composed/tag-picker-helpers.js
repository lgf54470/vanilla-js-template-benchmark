/**
 * tag-picker-helpers —— 标签多选组件纯工具（自 tag-picker.js 拆出，可单测）。
 *
 * fuzzyMatch（跨词匹配 + 中文子串）/ highlight（高亮 HTML）/ nextColor（调色板
 * 轮转）/ esc / escAttr / ic / resolveColor（调色板名或 hex → css）/ PALETTE。
 * 与参考项目 js/core/tag-picker.js 逐行对齐。
 */

import { iconSvg } from '../../icons/index.js';
import { color } from './color-picker.js';
/* ---------- 纯工具（可测试，无 DOM 依赖） ---------- */

/** 模糊匹配：query 各字符需按序出现（不要求连续），忽略大小写 */
export function fuzzyMatch(text, query) {
  text = String(text || '');
  query = String(query || '').trim();
  if (!query) return true;
  const tl = text.toLowerCase();
  const ql = query.toLowerCase();
  let qi = 0;
  for (let i = 0; i < tl.length && qi < ql.length; i++) {
    if (tl.charAt(i) === ql.charAt(qi)) qi++;
  }
  return qi === ql.length;
}

/** 高亮命中片段（仅按 query 顺序命中的字符加 <mark>），返回 HTML */
export function highlight(text, query, escFn) {
  text = String(text || '');
  query = String(query || '').trim();
  const e = escFn || escapeHtml;
  if (!query) return e(text);
  const tl = text.toLowerCase();
  const ql = query.toLowerCase();
  const hits = {};
  let qi = 0;
  for (let i = 0; i < tl.length && qi < ql.length; i++) {
    if (tl.charAt(i) === ql.charAt(qi)) {
      hits[i] = true;
      qi++;
    }
  }
  let out = '';
  for (let j = 0; j < text.length; j++) {
    out += hits[j] ? '<mark>' + e(text.charAt(j)) + '</mark>' : e(text.charAt(j));
  }
  return out;
}

/** 默认标签颜色轮换：每次新建从 19 色循环（含 accent） */
let colorCursor = 0;
export function nextColor() {
  const c = PALETTE[colorCursor % PALETTE.length];
  colorCursor++;
  return c;
}

export function escapeHtml(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
  });
}
export function esc(s) {
  return escapeHtml(s);
}
export function escAttr(s) {
  return escapeHtml(s);
}
export function ic(name) {
  try {
    return iconSvg(name, { class: 'size-3.5' });
  } catch (e) {
    return '';
  }
}
export function resolveColor(name) {
  try {
    return color.resolveColor(name);
  } catch (e) {
    return '';
  }
}

/** 19 色调色板：强调色（accent，跟随主题 --primary）+ 18 常用色 */
export const PALETTE = [
  'accent',
  'zinc',
  'amber',
  'blue',
  'cyan',
  'emerald',
  'fuchsia',
  'green',
  'indigo',
  'lime',
  'orange',
  'pink',
  'purple',
  'red',
  'rose',
  'sky',
  'teal',
  'violet',
  'yellow',
];
