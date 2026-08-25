/**
 * color-utils —— 色彩数学纯函数（自 color-picker.js 拆出，供拾色器/分组色/标签色共用）。
 *
 * 移植自参考项目 js/core/color-picker.js 的 color 命名空间，100% 行为对齐：
 * parse / hex↔rgb↔hsl↔hsv 转换 / 多格式格式化 / 名称色表。零依赖。
 */

/* ---------- 色彩数学（纯函数） ---------- */

export function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

/** 解析 #rgb / #rrggbb / #rrggbbaa → {r,g,b}；失败返回 null。 */
export function parseHex(hex) {
  if (typeof hex !== 'string') return null;
  const s = hex.trim().replace(/^#/, '');
  let m;
  if (/^[0-9a-fA-F]{3}$/.test(s)) m = s;
  else if (/^[0-9a-fA-F]{6}$/.test(s)) m = s;
  else if (/^[0-9a-fA-F]{8}$/.test(s)) m = s.slice(0, 6);
  else return null;
  const full =
    m.length === 3
      ? m
          .split('')
          .map((c) => c + c)
          .join('')
      : m;
  return {
    r: parseInt(full.slice(0, 2), 16),
    g: parseInt(full.slice(2, 4), 16),
    b: parseInt(full.slice(4, 6), 16),
  };
}

/** rgb(0-255) → hsl {h:0-360, s:0-100, l:0-100}。 */
export function rgbToHsl(r, g, b) {
  r /= 255;
  g /= 255;
  b /= 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  let h = 0;
  let s = 0;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) / 6;
    else if (max === g) h = ((b - r) / d + 2) / 6;
    else h = ((r - g) / d + 4) / 6;
    h *= 360;
  }
  return { h: Math.round(h), s: Math.round(s * 100), l: Math.round(l * 100) };
}

/** hsl → rgb(0-255)。 */
export function hslToRgb(h, s, l) {
  h = ((h % 360) + 360) % 360;
  s = clamp(s, 0, 100) / 100;
  l = clamp(l, 0, 100) / 100;
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = l - c / 2;
  let r1 = 0;
  let g1 = 0;
  let b1 = 0;
  if (h < 60) {
    r1 = c;
    g1 = x;
  } else if (h < 120) {
    r1 = x;
    g1 = c;
  } else if (h < 180) {
    g1 = c;
    b1 = x;
  } else if (h < 240) {
    g1 = x;
    b1 = c;
  } else if (h < 300) {
    r1 = x;
    b1 = c;
  } else {
    r1 = c;
    b1 = x;
  }
  return {
    r: Math.round((r1 + m) * 255),
    g: Math.round((g1 + m) * 255),
    b: Math.round((b1 + m) * 255),
  };
}

/** rgb(0-255) → hsv {h:0-360, s:0-100, v:0-100}。 */
export function rgbToHsv(r, g, b) {
  r /= 255;
  g /= 255;
  b /= 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;
  let h = 0;
  if (d !== 0) {
    if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) / 6;
    else if (max === g) h = ((b - r) / d + 2) / 6;
    else h = ((r - g) / d + 4) / 6;
    h *= 360;
  }
  return { h: Math.round(h), s: Math.round(max === 0 ? 0 : (d / max) * 100), v: Math.round(max * 100) };
}

/** hsv → rgb(0-255)。 */
export function hsvToRgb(h, s, v) {
  h = ((h % 360) + 360) % 360;
  s = clamp(s, 0, 100) / 100;
  v = clamp(v, 0, 100) / 100;
  const c = v * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = v - c;
  let r1 = 0;
  let g1 = 0;
  let b1 = 0;
  if (h < 60) {
    r1 = c;
    g1 = x;
  } else if (h < 120) {
    r1 = x;
    g1 = c;
  } else if (h < 180) {
    g1 = c;
    b1 = x;
  } else if (h < 240) {
    g1 = x;
    b1 = c;
  } else if (h < 300) {
    r1 = x;
    b1 = c;
  } else {
    r1 = c;
    b1 = x;
  }
  return {
    r: Math.round((r1 + m) * 255),
    g: Math.round((g1 + m) * 255),
    b: Math.round((b1 + m) * 255),
  };
}

/** 任意输入 → {r,g,b}；支持 #hex / rgb() / 调色板名 / 空（返回 null）。 */
export function parseColor(v) {
  if (typeof v !== 'string') return null;
  const s = v.trim();
  if (!s) return null;
  const hex = parseHex(s);
  if (hex) return hex;
  const m = /^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i.exec(s);
  if (m) {
    return {
      r: clamp(parseInt(m[1], 10), 0, 255),
      g: clamp(parseInt(m[2], 10), 0, 255),
      b: clamp(parseInt(m[3], 10), 0, 255),
    };
  }
  const name = s.toLowerCase();
  if (Object.prototype.hasOwnProperty.call(NAME_HEX, name)) return parseHex(NAME_HEX[name]);
  return null;
}

function toHex(n) {
  const h = n.toString(16);
  return h.length === 1 ? '0' + h : h;
}

export function formatHex(rgb) {
  return '#' + toHex(rgb.r) + toHex(rgb.g) + toHex(rgb.b);
}

export function formatRgb(rgb) {
  return 'rgb(' + rgb.r + ', ' + rgb.g + ', ' + rgb.b + ')';
}

export function formatHsl(rgb) {
  const h = rgbToHsl(rgb.r, rgb.g, rgb.b);
  return 'hsl(' + h.h + ', ' + h.s + '%, ' + h.l + '%)';
}

export function formatHsv(rgb) {
  const h = rgbToHsv(rgb.r, rgb.g, rgb.b);
  return 'hsv(' + h.h + ', ' + h.s + '%, ' + h.v + '%)';
}

export function format(rgb, mode) {
  if (mode === 'rgb') return formatRgb(rgb);
  if (mode === 'hsl') return formatHsl(rgb);
  if (mode === 'hsv') return formatHsv(rgb);
  return formatHex(rgb);
}

export const FORMAT_MODES = ['hex', 'rgb', 'hsl', 'hsv'];

/** 内置调色板（用户指定 18 色 + 强调色）。 */
export const NAME_HEX = {
  accent: '#0f172a', // 占位，渲染/取色时解析为当前主题 --primary
  zinc: '#71717a',
  amber: '#f59e0b',
  blue: '#3b82f6',
  cyan: '#06b6d4',
  emerald: '#10b981',
  fuchsia: '#d946ef',
  green: '#22c55e',
  indigo: '#6366f1',
  lime: '#84cc16',
  orange: '#f97316',
  pink: '#ec4899',
  purple: '#a855f7',
  red: '#ef4444',
  rose: '#f43f5e',
  sky: '#0ea5e9',
  teal: '#14b8a6',
  violet: '#8b5cf6',
  yellow: '#eab308',
};

/** 调色板名 → 实际可用的 CSS color（accent 跟随主题）。 */
export function resolveColor(v) {
  const s = String(v || '').trim();
  if (!s) return '';
  if (/^#|^rgba?\(/i.test(s)) return s;
  if (s === 'accent') {
    try {
      const pv = getComputedStyle(document.documentElement).getPropertyValue('--primary').trim();
      if (pv) return pv;
    } catch (e) {
      /* 无 DOM 环境回退 */
    }
    return NAME_HEX.accent;
  }
  if (Object.prototype.hasOwnProperty.call(NAME_HEX, s)) return NAME_HEX[s];
  return '';
}

/** 调色板名 → 主题色 hex（accent 读取 --primary，无则占位色）。 */
export function resolveHex(v) {
  const c = resolveColor(v);
  if (/^#/.test(c)) return c;
  if (/^rgba?\(/i.test(c)) {
    const rgb = parseColor(c);
    return rgb ? formatHex(rgb) : NAME_HEX.accent;
  }
  return NAME_HEX.accent;
}

