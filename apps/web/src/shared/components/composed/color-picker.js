/**
 * shared/components/composed/color-picker —— 公共圆形拾色器。
 *
 * 移植自参考项目 js/core/color-picker.js 的 colorPicker（100% 行为/样式对齐）：
 * 调色板 + SV 方 + Hue 条实时取色、指针拖动、C 复制 / Shift 切换格式、hex 输入 + 清除。
 * 色彩数学（parse/hex↔rgb↔hsl↔hsv/名称色表）拆在 color-utils.js，两者共用。
 * 样式随本文件注入（<style data-color-picker-style>），与参考一致。
 *
 * 依赖：shared/icons 的 iconSvg、shared/utils/ui 的 toast。
 */

import { iconSvg } from '../../icons/index.js';
import { toast } from '../../utils/ui.js';
import {
  clamp,
  format,
  formatHex,
  formatHsl,
  formatHsv,
  formatRgb,
  FORMAT_MODES,
  hslToRgb,
  hsvToRgb,
  NAME_HEX,
  parseColor,
  parseHex,
  resolveColor,
  resolveHex,
  rgbToHsl,
  rgbToHsv,
} from './color-utils.js';
function ic(name, cls) {
  try {
    return iconSvg(name, { class: cls || 'size-3.5' });
  } catch (e) {
    return '';
  }
}

function escAttr(v) {
  return String(v == null ? '' : v)
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function copyText(text) {
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(text).catch(() => {
      /* 静默 */
    });
  }
}

/* ---------- 圆形拾色器 ---------- */

let CPK_SEQ = 0;

/** 生成拾色器 HTML（放入 [data-dropdown-menu] 或弹窗 body 均可）。 */
export function pickerHtml(current, opts) {
  opts = opts || {};
  CPK_SEQ++;
  const id = 'cpk-' + CPK_SEQ;
  let rgb = parseColor(current || '');
  if (!rgb) rgb = parseColor('#0f172a');
  const hsv = rgbToHsv(rgb.r, rgb.g, rgb.b);
  const swatches = Object.keys(NAME_HEX)
    .map((name) => {
      const sel = String(current || '').trim() === name;
      return (
        '<button type="button" class="cpk-swatch' +
        (sel ? ' is-on' : '') +
        '" data-cpk-swatch="' +
        name +
        '" style="background:' +
        (name === 'accent' ? resolveColor('accent') : NAME_HEX[name]) +
        '" data-tip="' +
        name +
        '" aria-label="' +
        name +
        '"></button>'
      );
    })
    .join('');
  return (
    '<div class="cpk" data-color-picker id="' +
    id +
    '">' +
    '<div class="cpk-preview">' +
    '<span class="cpk-dot" data-cpk-dot style="background:' +
    formatHex(rgb) +
    '"></span>' +
    '<input type="text" class="cpk-input" data-cpk-input value="' +
    escAttr(formatHex(rgb)) +
    '" spellcheck="false" />' +
    '<button type="button" class="cpk-icobtn" data-cpk-copy data-tip="复制 (C)">' +
    ic('copy') +
    '</button>' +
    '</div>' +
    '<div class="cpk-presets">' +
    swatches +
    '</div>' +
    '<div class="cpk-pickers">' +
    '<div class="cpk-sv" data-cpk-sv style="background:' +
    hslToCss(hsv.h) +
    '"><span class="cpk-sv-thumb" data-cpk-svthumb style="left:' +
    hsv.s +
    '%;top:' +
    (100 - hsv.v) +
    '%"></span></div>' +
    '<div class="cpk-hue" data-cpk-hue><span class="cpk-hue-thumb" data-cpk-huethumb style="left:' +
    (hsv.h / 360) * 100 +
    '%"></span></div>' +
    '</div>' +
    '<div class="cpk-values">' +
    '<span class="cpk-value" data-cpk-value>' +
    escAttr(formatHex(rgb)) +
    '</span>' +
    '<span class="cpk-hint">C 复制 · Shift 切换格式</span>' +
    '</div>' +
    (opts.showClear === false
      ? ''
      : '<div class="cpk-foot">' +
        '<button type="button" class="cpk-btn cpk-btn-ghost" data-cpk-clear>' +
        escAttr(opts.clearLabel || '清除') +
        '</button>' +
        '<button type="button" class="cpk-btn cpk-btn-primary" data-cpk-apply>' +
        escAttr(opts.applyLabel || '应用') +
        '</button>' +
        '</div>')
  );
}

/** 由色相生成 SV 方底色（hsl → css）。 */
function hslToCss(h) {
  return 'hsl(' + h + ', 100%, 50%)';
}

function pickerEl(el) {
  return el && el.closest ? el.closest('[data-color-picker]') : null;
}

/** 关闭所在 [data-dropdown]（不依赖调用方模块）。 */
function closeDropdown(el) {
  const root = el && el.closest ? el.closest('[data-dropdown]') : null;
  if (!root) return;
  const menu = root.querySelector('[data-dropdown-menu]');
  const trig = root.querySelector('[data-dropdown-trigger]');
  if (menu) menu.classList.remove('open');
  if (trig) trig.removeAttribute('aria-expanded');
}

function applyPick(scope, value, opts) {
  if (opts.onPick) opts.onPick(value);
  closeDropdown(scope);
}

/** 指针拖拽取色（SV 方 / Hue 条共用）。 */
function startDrag(e, scope, opts, hsv) {
  const sv = scope.querySelector('[data-cpk-sv]');
  const hue = scope.querySelector('[data-cpk-hue]');
  const svThumb = scope.querySelector('[data-cpk-svthumb]');
  const hueThumb = scope.querySelector('[data-cpk-huethumb]');
  const dot = scope.querySelector('[data-cpk-dot]');
  const input = scope.querySelector('[data-cpk-input]');
  const valueEl = scope.querySelector('[data-cpk-value]');
  const mode = scope._cpkMode || 'hex';
  const dragging = e.target.closest('[data-cpk-sv]') ? 'sv' : 'hue';

  function applyPos(ev) {
    const rect = sv.getBoundingClientRect();
    const s = clamp(((ev.clientX - rect.left) / rect.width) * 100, 0, 100);
    const v = clamp(100 - ((ev.clientY - rect.top) / rect.height) * 100, 0, 100);
    if (dragging === 'hue') {
      const hrect = hue.getBoundingClientRect();
      hsv.h = clamp(((ev.clientX - hrect.left) / hrect.width) * 360, 0, 360);
    } else {
      hsv.s = s;
      hsv.v = v;
    }
    const rgb = hsvToRgb(hsv.h, hsv.s, hsv.v);
    const hex = formatHex(rgb);
    sv.style.background = hslToCss(hsv.h);
    if (svThumb) svThumb.style.left = hsv.s + '%';
    if (svThumb) svThumb.style.top = 100 - hsv.v + '%';
    if (hueThumb) hueThumb.style.left = (hsv.h / 360) * 100 + '%';
    if (dot) dot.style.background = hex;
    if (input) input.value = hex;
    if (valueEl) valueEl.textContent = format(rgb, mode);
    if (opts.onLive) opts.onLive(hex, rgb, mode);
  }

  function onMove(ev) {
    applyPos(ev);
  }
  function onUp() {
    document.removeEventListener('pointermove', onMove);
    document.removeEventListener('pointerup', onUp);
    const rgb = hsvToRgb(hsv.h, hsv.s, hsv.v);
    if (opts.onLive) opts.onLive(formatHex(rgb), rgb, mode);
  }
  applyPos(e);
  document.addEventListener('pointermove', onMove);
  document.addEventListener('pointerup', onUp);
}

/* ---------- 全局事件委托（作用域 [data-color-picker]） ---------- */

function handleClick(e) {
  const t = e.target;
  if (!t || !t.closest) return;
  const scope = pickerEl(t);
  if (!scope) return;
  const opts = scope._cpkOpts || {};

  const swatch = t.closest('[data-cpk-swatch]');
  if (swatch) {
    const name = swatch.getAttribute('data-cpk-swatch');
    const rgb = parseColor(name);
    const hex = rgb ? formatHex(rgb) : '';
    const dot = scope.querySelector('[data-cpk-dot]');
    const input = scope.querySelector('[data-cpk-input]');
    const valueEl = scope.querySelector('[data-cpk-value]');
    const sv = scope.querySelector('[data-cpk-sv]');
    const svThumb = scope.querySelector('[data-cpk-svthumb]');
    const hueThumb = scope.querySelector('[data-cpk-huethumb]');
    scope.querySelectorAll('[data-cpk-swatch]').forEach((el) => {
      el.classList.toggle('is-on', el === swatch);
    });
    if (dot) dot.style.background = name === 'accent' ? resolveColor('accent') : hex;
    if (input) input.value = hex;
    if (valueEl) valueEl.textContent = hex;
    if (sv && rgb) {
      const hsv = rgbToHsv(rgb.r, rgb.g, rgb.b);
      sv.style.background = hslToCss(hsv.h);
      if (svThumb) {
        svThumb.style.left = hsv.s + '%';
        svThumb.style.top = 100 - hsv.v + '%';
      }
      if (hueThumb) hueThumb.style.left = (hsv.h / 360) * 100 + '%';
    }
    if (opts.onLive) opts.onLive(hex, rgb, 'hex');
    applyPick(scope, name, opts);
    return;
  }
  if (t.closest('[data-cpk-copy]')) {
    const mode = scope._cpkMode || 'hex';
    const cur = scope.querySelector('[data-cpk-input]').value;
    const curRgb = parseColor(cur);
    if (curRgb) {
      copyText(format(curRgb, mode));
      try {
        toast((opts.copiedLabel || '已复制') + ': ' + format(curRgb, mode));
      } catch (e2) {
        /* 无 toast 静默 */
      }
    }
    return;
  }
  if (t.closest('[data-cpk-clear]')) {
    if (opts.onClear) opts.onClear();
    closeDropdown(scope);
    return;
  }
  if (t.closest('[data-cpk-apply]')) {
    const val = scope.querySelector('[data-cpk-input]').value;
    const vrgb = parseColor(val);
    if (vrgb) applyPick(scope, formatHex(vrgb), opts);
    else if (opts.onPick) applyPick(scope, val, opts);
    return;
  }
}

function handleKeydown(e) {
  const t = e.target;
  if (!t || !t.closest) return;
  const scope = pickerEl(t);
  if (!scope) return;
  const opts = scope._cpkOpts || {};
  if (e.key === 'Enter' && t.hasAttribute && t.hasAttribute('data-cpk-input')) {
    const val = t.value;
    const rgb = parseColor(val);
    if (rgb) {
      const dot = scope.querySelector('[data-cpk-dot]');
      if (dot) dot.style.background = formatHex(rgb);
      applyPick(scope, formatHex(rgb), opts);
    }
    return;
  }
  if (e.key === 'c' || e.key === 'C') {
    const cur = scope.querySelector('[data-cpk-input]').value;
    const curRgb = parseColor(cur);
    if (curRgb) {
      copyText(format(curRgb, scope._cpkMode || 'hex'));
      try {
        toast(opts.copiedLabel || '已复制');
      } catch (e2) {
        /* 静默 */
      }
    }
    return;
  }
  if (e.key === 'Shift') {
    if (e.repeat) return;
    const modes = FORMAT_MODES;
    const idx = modes.indexOf(scope._cpkMode || 'hex');
    scope._cpkMode = modes[(idx + 1) % modes.length];
    const cur2 = scope.querySelector('[data-cpk-input]').value;
    const curRgb2 = parseColor(cur2);
    const valueEl = scope.querySelector('[data-cpk-value]');
    if (curRgb2 && valueEl) valueEl.textContent = format(curRgb2, scope._cpkMode);
  }
}

function handlePointerDown(e) {
  const t = e.target;
  if (!t || !t.closest) return;
  const scope = pickerEl(t);
  if (!scope) return;
  const opts = scope._cpkOpts || {};
  if (t.closest('[data-cpk-sv]') || t.closest('[data-cpk-hue]')) {
    e.preventDefault();
    const cur = scope.querySelector('[data-cpk-input]').value;
    const rgb = parseColor(cur) || parseColor('#0f172a');
    const hsv = rgbToHsv(rgb.r, rgb.g, rgb.b);
    startDrag(e, scope, opts, hsv);
  }
}

function handleInput(e) {
  const t = e.target;
  if (!t || !t.getAttribute) return;
  if (!t.hasAttribute('data-cpk-input')) return;
  const scope = pickerEl(t);
  if (!scope) return;
  const opts = scope._cpkOpts || {};
  const rgb = parseColor(t.value);
  const dot = scope.querySelector('[data-cpk-dot]');
  const valueEl = scope.querySelector('[data-cpk-value]');
  if (rgb) {
    if (dot) dot.style.background = formatHex(rgb);
    if (valueEl) valueEl.textContent = format(rgb, scope._cpkMode || 'hex');
    if (opts.onLive) opts.onLive(formatHex(rgb), rgb, scope._cpkMode || 'hex');
  }
}

if (typeof document !== 'undefined' && document.addEventListener) {
  document.addEventListener('click', handleClick);
  document.addEventListener('keydown', handleKeydown);
  document.addEventListener('pointerdown', handlePointerDown);
  document.addEventListener('input', handleInput);
}

/** 打开拾色器弹窗（组件通用；value 可为调色板名或 hex）。 */
export function pickerDialog(value, opts) {
  opts = opts || {};
  const overlay = document.createElement('div');
  overlay.className = 'cpk-overlay';
  overlay.innerHTML =
    '<div class="cpk-dialog">' +
    '<div class="cpk-dialog-head">' +
    '<span class="cpk-dialog-title">' +
    escAttr(opts.title || '颜色') +
    '</span>' +
    '<button type="button" class="cpk-icobtn" data-cpk-dlg-close aria-label="' +
    escAttr(opts.cancelLabel || '关闭') +
    '">' +
    ic('x') +
    '</button>' +
    '</div>' +
    '<div class="cpk-dialog-body">' +
    pickerHtml(value, opts) +
    '</div>' +
    '</div>';
  document.body.appendChild(overlay);
  const scope = overlay.querySelector('[data-color-picker]');
  scope._cpkOpts = opts;
  overlay.addEventListener('click', (e) => {
    if (e.target === overlay || e.target.closest('[data-cpk-dlg-close]')) overlay.remove();
  });
  return overlay;
}

function injectStyles() {
  if (typeof document === 'undefined' || !document.head) return;
  if (document.querySelector('[data-color-picker-style]')) return;
  const style = document.createElement('style');
  style.setAttribute('data-color-picker-style', '');
  style.textContent =
    '.cpk-overlay{position:fixed;inset:0;z-index:80;display:flex;align-items:center;justify-content:center;background:rgba(0,0,0,.45)}' +
    '.cpk-dialog{width:min(21rem,calc(100vw-2rem));border-radius:0.75rem;background:var(--popover,#fff);color:var(--popover-foreground,#18181b);box-shadow:0 10px 30px rgba(0,0,0,.18);padding:0.875rem}' +
    '.cpk-dialog-head{display:flex;align-items:center;justify-content:space-between;margin-bottom:0.625rem}' +
    '.cpk-dialog-title{font-size:.8125rem;font-weight:600}' +
    '.cpk{display:flex;flex-direction:column;gap:.5rem;width:15rem;max-width:calc(100vw - 2rem)}' +
    '.cpk-preview{display:flex;align-items:center;gap:.375rem}' +
    '.cpk-dot{width:1.5rem;height:1.5rem;border-radius:9999px;flex-shrink:0;border:1px solid rgba(128,128,128,.35);box-shadow:inset 0 0 0 1px rgba(255,255,255,.25)}' +
    '.cpk-input{flex:1;min-width:0;height:1.75rem;border-radius:.4375rem;border:1px solid var(--border,#e4e4e7);background:var(--background,#fff);color:inherit;padding:0 .5rem;font-size:.75rem;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;outline:none}' +
    '.cpk-input:focus{border-color:var(--ring,#18181b);box-shadow:0 0 0 2px rgba(24,24,27,.12)}' +
    '.cpk-icobtn{display:inline-flex;align-items:center;justify-content:center;width:1.75rem;height:1.75rem;border-radius:.4375rem;border:0;background:transparent;color:var(--muted-foreground,#71717a);cursor:pointer}' +
    '.cpk-icobtn:hover{background:var(--accent,#f4f4f5);color:inherit}' +
    '.cpk-presets{display:grid;grid-template-columns:repeat(10,1fr);gap:.3125rem}' +
    '.cpk-swatch{width:100%;aspect-ratio:1;border-radius:9999px;border:0;cursor:pointer;padding:0;outline:1px solid rgba(128,128,128,.25);outline-offset:1px;transition:transform .1s}' +
    '.cpk-swatch:hover{transform:scale(1.15);outline-color:var(--ring,#18181b)}' +
    '.cpk-swatch.is-on{outline:2px solid var(--ring,#18181b);outline-offset:1px}' +
    '.cpk-pickers{display:flex;flex-direction:column;gap:.5rem}' +
    '.cpk-sv{position:relative;height:8.5rem;border-radius:.5rem;cursor:crosshair;touch-action:none;background-image:linear-gradient(to top,#000,transparent),linear-gradient(to right,#fff,transparent);background-blend-mode:multiply,screen}' +
    '.cpk-sv-thumb{position:absolute;width:.8125rem;height:.8125rem;border-radius:9999px;border:2px solid #fff;box-shadow:0 0 0 1px rgba(0,0,0,.45);transform:translate(-50%,-50%);pointer-events:none}' +
    '.cpk-hue{position:relative;height:.875rem;border-radius:9999px;cursor:ew-resize;touch-action:none;background:linear-gradient(to right,#f00,#ff0,#0f0,#0ff,#00f,#f0f,#f00)}' +
    '.cpk-hue-thumb{position:absolute;top:50%;width:.875rem;height:1.125rem;border-radius:9999px;border:2px solid #fff;box-shadow:0 0 0 1px rgba(0,0,0,.45);transform:translate(-50%,-50%);pointer-events:none}' +
    '.cpk-values{display:flex;align-items:center;justify-content:space-between;gap:.5rem}' +
    '.cpk-value{font-size:.6875rem;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;color:var(--foreground,#18181b)}' +
    '.cpk-hint{font-size:.625rem;color:var(--muted-foreground,#71717a);white-space:nowrap}' +
    '.cpk-foot{display:flex;justify-content:flex-end;gap:.375rem}' +
    '.cpk-btn{height:1.75rem;padding:0 .75rem;border-radius:.4375rem;font-size:.75rem;font-weight:500;border:1px solid var(--border,#e4e4e7);background:var(--background,#fff);color:inherit;cursor:pointer}' +
    '.cpk-btn-primary{background:var(--primary,#18181b);color:var(--primary-foreground,#fff);border-color:transparent}' +
    '.cpk-btn-ghost{border-color:transparent;color:var(--muted-foreground,#71717a);background:transparent}' +
    '.cpk-btn:hover{opacity:.85}' +
    '.dark .cpk-dot,.dark .cpk-input{border-color:rgba(128,128,128,.4)}';
  document.head.appendChild(style);
}
injectStyles();

export const color = {
  clamp,
  parseHex,
  parseColor,
  rgbToHsl,
  hslToRgb,
  rgbToHsv,
  hsvToRgb,
  format,
  formatHex,
  formatRgb,
  formatHsl,
  formatHsv,
  FORMAT_MODES,
  NAME_HEX,
  resolveColor,
  resolveHex,
};

export const colorPicker = {
  pickerHtml,
  pickerDialog,
};