/**
 * core/settings/profiles —— 配置文件纯函数（移植自 html-template js/core/settings.js）。
 *
 * 配置文件（VSCode 风格）保存一组 外观/通知/显示 设置组合，切换即整体生效；
 * snapshot 为 { <域>: <该域设置> } 结构化快照，捕获/应用由 PROFILE_HANDLERS 域表驱动，
 * 新增域只需在域表增加一项，无需改动其它代码。
 */

import {
  APPEARANCE_DEFAULTS, BASE_COLORS, CHART_COLORS, FONTS, NOTIFICATIONS_DEFAULTS,
  RADII, SIDEBAR_DEFAULT_WIDTH, SIDEBAR_MIN_WIDTH, SIDEBAR_MAX_WIDTH, SIDEBAR_VARIANTS,
  STYLES,
} from './defaults.js';

/** 内置默认配置文件（不可删除）。 */
const DEFAULT_PROFILES = [{ id: 'p-default', name: '', nameKey: 'profiles.defaultName', snapshot: {} }];

/** 配置文件域表：capture 抓取 / apply 还原（白名单校验在 apply 内）。 */
const PROFILE_HANDLERS = {
  appearance: {
    capture(s) {
      const ap = s.appearance || {};
      return {
        theme: s.theme,
        style: ap.style, baseColor: ap.baseColor, chartColor: ap.chartColor,
        radius: ap.radius, bodyFont: ap.bodyFont, headingFont: ap.headingFont,
        menuColor: ap.menuColor, menuAppearance: ap.menuAppearance,
      };
    },
    apply(out, data) {
      data = data || {};
      out.theme = data.theme === 'system' || data.theme === 'light' || data.theme === 'dark'
        ? data.theme
        : 'system';
      const ap = { ...APPEARANCE_DEFAULTS, ...data };
      ap.style = STYLES.includes(ap.style) ? ap.style : APPEARANCE_DEFAULTS.style;
      ap.baseColor = BASE_COLORS.includes(ap.baseColor) ? ap.baseColor : APPEARANCE_DEFAULTS.baseColor;
      ap.chartColor = CHART_COLORS.includes(ap.chartColor) ? ap.chartColor : APPEARANCE_DEFAULTS.chartColor;
      ap.radius = RADII.some((r) => r.value === ap.radius) ? ap.radius : APPEARANCE_DEFAULTS.radius;
      ap.bodyFont = FONTS.some((f) => f.value === ap.bodyFont) ? ap.bodyFont : APPEARANCE_DEFAULTS.bodyFont;
      ap.headingFont = FONTS.some((f) => f.value === ap.headingFont) ? ap.headingFont : APPEARANCE_DEFAULTS.headingFont;
      ap.menuColor = ap.menuColor === 'inverted' ? 'inverted' : 'default';
      ap.menuAppearance = ap.menuAppearance === 'translucent' ? 'translucent' : 'solid';
      out.appearance = ap;
    },
  },
  notifications: {
    capture(s) {
      return { ...NOTIFICATIONS_DEFAULTS, ...(s.notifications || {}) };
    },
    apply(out, data) {
      out.notifications = { ...NOTIFICATIONS_DEFAULTS, ...(data || {}) };
    },
  },
  display: {
    capture(s) {
      return {
        sidebarOpen: !!s.sidebarOpen,
        sidebarVariant: s.sidebarVariant,
        sidebarCollapsible: s.sidebarCollapsible,
        sidebarWidth: s.sidebarWidth,
        hiddenNav: (s.hiddenNav || []).slice(),
      };
    },
    apply(out, data) {
      data = data || {};
      out.sidebarOpen = data.sidebarOpen === undefined ? true : !!data.sidebarOpen;
      out.sidebarVariant = SIDEBAR_VARIANTS.includes(data.sidebarVariant) ? data.sidebarVariant : 'inset';
      out.sidebarCollapsible = data.sidebarCollapsible === 'icon' || data.sidebarCollapsible === 'offcanvas'
        ? data.sidebarCollapsible
        : 'icon';
      const n = Number(data.sidebarWidth);
      out.sidebarWidth = Number.isFinite(n) && n >= SIDEBAR_MIN_WIDTH && n <= SIDEBAR_MAX_WIDTH
        ? n
        : SIDEBAR_DEFAULT_WIDTH;
      out.hiddenNav = Array.isArray(data.hiddenNav)
        ? data.hiddenNav.filter((x) => typeof x === 'string' && x)
        : [];
    },
  },
};

/** 抓取当前设置为配置文件快照（按域表驱动）。 */
export function profileCapture(s) {
  const snap = {};
  for (const k of Object.keys(PROFILE_HANDLERS)) snap[k] = PROFILE_HANDLERS[k].capture(s);
  return snap;
}

/** 把配置文件快照应用到设置对象（保留未涉及字段；各域值做白名单校验）。 */
export function profileApply(s, snapshot) {
  const out = { ...s };
  for (const k of Object.keys(PROFILE_HANDLERS)) {
    if (snapshot && snapshot[k]) PROFILE_HANDLERS[k].apply(out, snapshot[k]);
  }
  return out;
}

/** 默认配置文件快照（基于出厂默认设置）。 */
export function defaultProfiles() {
  const base = {
    theme: 'system',
    appearance: { ...APPEARANCE_DEFAULTS },
    notifications: { ...NOTIFICATIONS_DEFAULTS },
    sidebarOpen: true,
    sidebarVariant: 'inset',
    sidebarCollapsible: 'icon',
    sidebarWidth: SIDEBAR_DEFAULT_WIDTH,
    hiddenNav: [],
  };
  return DEFAULT_PROFILES.map((p) => ({
    id: p.id,
    name: p.name,
    nameKey: p.nameKey,
    snapshot: profileCapture(base),
  }));
}

/** 规范化任意来源的配置文件对象（白名单形状，脏数据回退空值）。 */
export function normalizeProfile(p) {
  return {
    id: String(p && p.id ? p.id : ''),
    name: p && typeof p.name === 'string' ? p.name : '',
    nameKey: p && typeof p.nameKey === 'string' ? p.nameKey : '',
    snapshot: p && p.snapshot && typeof p.snapshot === 'object' ? p.snapshot : {},
  };
}

/** 读取配置文件列表（非法项丢弃，空列表回退默认；始终确保内置默认配置文件存在）。 */
export function readProfiles(stored) {
  if (!stored) return defaultProfiles();
  try {
    const arr = JSON.parse(stored);
    if (!Array.isArray(arr) || !arr.length) return defaultProfiles();
    const out = arr
      .filter((p) => p && typeof p === 'object' && typeof p.id === 'string' && p.id
        && (typeof p.name === 'string' || typeof p.nameKey === 'string'))
      .map(normalizeProfile);
    if (!out.length) return defaultProfiles();
    if (!out.some((p) => p.id === DEFAULT_PROFILES[0].id)) out.unshift(defaultProfiles()[0]);
    return out;
  } catch {
    return defaultProfiles();
  }
}

/** 读取当前配置文件 id（不在列表中则回退第一个）。 */
export function readActiveProfile(stored, profiles) {
  if (stored && profiles.some((p) => p.id === stored)) return stored;
  return profiles[0].id;
}

/** 按 id 查找配置文件（找不到回退第一个）。 */
export function findProfile(list, id) {
  const arr = list && list.length ? list : defaultProfiles();
  return arr.find((p) => p.id === id) ?? arr[0];
}

/** 配置文件显示名：内置默认（带 nameKey）按当前语言翻译，自定义名原样显示。 */
export function profileDisplayName(p, t) {
  if (!p) return '';
  if (p.nameKey) return t ? t(p.nameKey) : p.nameKey;
  return p.name || '';
}
