/**
 * core/settings/index —— 设置状态管理（移植自 html-template js/core/settings.js）。
 *
 * - 持久化到 localStorage（键前缀 html-template-，独立命名空间，与参考项目一致）；
 * - 所有读入值一律白名单校验：localStorage 可被用户篡改，非法值回退默认，
 *   避免把脏字符串带进 DOM class；
 * - applySettings 把 主题/外观/侧边栏 应用到 <html>（.dark class + 外观 class +
 *   --radius/--font-* 变量 + data-sidebar-* 属性），同时写 data-theme 兼容旧模块；
 * - 服务端双向同步见 sync.js。
 */

import {
  ACCOUNT_DEFAULTS, APPEARANCE_DEFAULTS, AVATAR_ICONS, AVATAR_MAX_IMAGE_LENGTH,
  AVATAR_TYPES, DEFAULT_LOCALE, DEFAULT_WORKSPACES, FONTS, K, NOTIFICATIONS_DEFAULTS,
  PROFILE_DEFAULTS, RADII, SIDEBAR_DEFAULT_WIDTH, SIDEBAR_MAX_WIDTH, SIDEBAR_MIN_WIDTH,
  STORAGE_PREFIX,
} from './defaults.js';
import { readActiveWorkspace, readWorkspaces } from './workspaces.js';
import { defaultProfiles, findProfile, readActiveProfile, readProfiles } from './profiles.js';

/** 头像字段白名单校验（类型枚举 + 值类型/长度上限），脏数据回退默认。 */
export function sanitizeAvatar(avatar) {
  const a = avatar && typeof avatar === 'object' ? avatar : {};
  const type = AVATAR_TYPES.includes(a.type) ? a.type : 'initial';
  let value = typeof a.value === 'string' ? a.value.slice(0, AVATAR_MAX_IMAGE_LENGTH) : '';
  if (type === 'icon' && !AVATAR_ICONS.includes(value)) value = 'user';
  return { type, value };
}

export function readStorage(key) {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function writeStorage(key, value) {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    /* ignore */
  }
}

export function removeStorage(key) {
  try {
    window.localStorage.removeItem(key);
  } catch {
    /* ignore */
  }
}

/** 读取 JSON 对象存储值（白名单形状校验：对象则合并默认，数组/字符串按类型）。 */
function readJsonObject(key, defaults, listKeys) {
  const stored = readStorage(K(key));
  if (!stored) return { ...defaults };
  try {
    const parsed = JSON.parse(stored);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return { ...defaults };
    const out = { ...defaults, ...parsed };
    if (listKeys) {
      for (const lk of listKeys) {
        out[lk] = Array.isArray(out[lk])
          ? out[lk].filter((x) => typeof x === 'string')
          : defaults[lk].slice();
      }
    }
    return out;
  } catch {
    return { ...defaults };
  }
}

/** 读取外观设置：全部白名单校验（存储的半径/字体为 px/stack 串，需映射回枚举值）。 */
function readAppearance() {
  const ap = { ...APPEARANCE_DEFAULTS };
  const style = readStorage(K('style'));
  if (style && ['nova', 'vega', 'maia', 'lyra', 'mira', 'luma', 'sera', 'rhea'].includes(style)) ap.style = style;
  const baseColor = readStorage(K('base'));
  if (baseColor && ['neutral', 'stone', 'zinc', 'mauve', 'olive', 'mist', 'taupe'].includes(baseColor)) ap.baseColor = baseColor;
  const chartColor = readStorage(K('chart'));
  if (chartColor && isChartColor(chartColor)) ap.chartColor = chartColor;
  const radius = readStorage(K('radius'));
  if (radius) {
    const r = RADII.find((x) => x.px === radius);
    if (r) ap.radius = r.value;
  }
  const f = readStorage(K('font'));
  if (f) {
    const bf = FONTS.find((x) => x.stack === f);
    if (bf) ap.bodyFont = bf.value;
  }
  const hf = readStorage(K('heading-font'));
  if (hf) {
    const h = FONTS.find((x) => x.stack === hf);
    if (h) ap.headingFont = h.value;
  }
  const menuColor = readStorage(K('menu-color'));
  if (menuColor === 'default' || menuColor === 'inverted') ap.menuColor = menuColor;
  const menuAppearance = readStorage(K('menu-appearance'));
  if (menuAppearance === 'solid' || menuAppearance === 'translucent') ap.menuAppearance = menuAppearance;
  return ap;
}

function isChartColor(c) {
  return [
    'zinc', 'amber', 'blue', 'cyan', 'emerald', 'fuchsia', 'green', 'indigo', 'lime',
    'orange', 'pink', 'purple', 'red', 'rose', 'sky', 'teal', 'violet', 'yellow',
  ].includes(c);
}

/** 读取侧边栏展开状态（默认展开）。 */
function readSidebarOpen() {
  return readStorage(K('sidebar-open')) !== 'false';
}

/** 读取完整设置。 */
export function readSettings() {
  const storedLocale = readStorage(K('locale'));
  const locale = storedLocale === 'zh-CN' || storedLocale === 'zh-TW' || storedLocale === 'en'
    ? storedLocale
    : DEFAULT_LOCALE;
  const storedTheme = readStorage(K('theme'));
  const theme = storedTheme === 'system' || storedTheme === 'light' || storedTheme === 'dark'
    ? storedTheme
    : 'system';
  const storedVariant = readStorage(K('sidebar-variant'));
  const sidebarVariant = ['inset', 'floating', 'sidebar'].includes(storedVariant) ? storedVariant : 'inset';
  const storedCollapsible = readStorage(K('sidebar-collapsible'));
  const sidebarCollapsible = storedCollapsible === 'icon' || storedCollapsible === 'offcanvas'
    ? storedCollapsible
    : 'icon';
  const n = Number(readStorage(K('sidebar-width')));
  const sidebarWidth = Number.isFinite(n) && n >= SIDEBAR_MIN_WIDTH && n <= SIDEBAR_MAX_WIDTH
    ? n
    : SIDEBAR_DEFAULT_WIDTH;
  let hiddenNav = [];
  const storedHidden = readStorage(K('hidden-nav'));
  if (storedHidden) {
    try {
      const arr = JSON.parse(storedHidden);
      if (Array.isArray(arr)) hiddenNav = arr.filter((x) => typeof x === 'string' && x);
    } catch {
      /* 脏数据回退空数组 */
    }
  }
  const workspaces = readWorkspaces(readStorage(K('workspaces')));
  const profiles = readProfiles(readStorage(K('profiles')));
  const profile = readJsonObject('profile', PROFILE_DEFAULTS, ['links']);
  profile.avatar = sanitizeAvatar(profile.avatar);
  return {
    locale,
    theme,
    appearance: readAppearance(),
    sidebarVariant,
    sidebarCollapsible,
    sidebarWidth,
    hiddenNav,
    sidebarOpen: readSidebarOpen(),
    workspaces,
    activeWorkspace: readActiveWorkspace(readStorage(K('active-workspace')), workspaces),
    profiles,
    activeProfile: readActiveProfile(readStorage(K('active-profile')), profiles),
    profile,
    account: readJsonObject('account', ACCOUNT_DEFAULTS),
    notifications: readJsonObject('notifications', NOTIFICATIONS_DEFAULTS),
  };
}

export function isDarkMode(theme) {
  return theme === 'dark'
    || (theme === 'system' && typeof window !== 'undefined'
      && window.matchMedia('(prefers-color-scheme: dark)').matches);
}

/** 应用主题/外观/侧边栏到 <html> 元素（含旧模块兼容的 data-theme）。 */
export function applySettings(s) {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  const dark = isDarkMode(s.theme);
  root.classList.toggle('dark', dark);
  root.style.colorScheme = dark ? 'dark' : 'light';
  root.dataset.theme = dark ? 'dark' : 'light';
  root.dataset.themePref = s.theme;

  const applyMap = [
    ['style', s.appearance.style],
    ['base', s.appearance.baseColor],
    ['chart', s.appearance.chartColor],
    ['menu-color', s.appearance.menuColor],
    ['menu-appearance', s.appearance.menuAppearance],
  ];
  for (const [prefix, value] of applyMap) {
    for (const c of Array.from(root.classList)) {
      if (c.indexOf(`${prefix}-`) === 0) root.classList.remove(c);
    }
    root.classList.add(`${prefix}-${value}`);
  }

  const radiusPx = (RADII.find((r) => r.value === s.appearance.radius) ?? RADII[0]).px;
  root.style.setProperty('--radius', radiusPx);
  const bf = (FONTS.find((f) => f.value === s.appearance.bodyFont) ?? FONTS[0]).stack;
  const hf = (FONTS.find((f) => f.value === s.appearance.headingFont) ?? FONTS[1]).stack;
  root.style.setProperty('--font-sans-base', bf);
  root.style.setProperty('--font-heading-base', hf);

  root.setAttribute('data-sidebar-variant', s.sidebarVariant);
  root.setAttribute('data-sidebar-collapsible', s.sidebarCollapsible);
  root.style.setProperty('--sidebar-width', `${s.sidebarWidth}px`);
  // wrapper 上有内联 style(--sidebar-width)，优先级更高，必须同步更新
  const wrapper = document.querySelector('[data-slot="sidebar-wrapper"]');
  if (wrapper) wrapper.style.setProperty('--sidebar-width', `${s.sidebarWidth}px`);
}

/** 持久化全部设置。 */
export function persistSettings(s) {
  writeStorage(K('locale'), s.locale);
  writeStorage(K('theme'), s.theme);
  const radiusPx = (RADII.find((r) => r.value === s.appearance.radius) ?? RADII[0]).px;
  const writes = [
    [K('style'), s.appearance.style],
    [K('base'), s.appearance.baseColor],
    [K('chart'), s.appearance.chartColor],
    [K('radius'), radiusPx],
    [K('font'), (FONTS.find((f) => f.value === s.appearance.bodyFont) ?? FONTS[0]).stack],
    [K('heading-font'), (FONTS.find((f) => f.value === s.appearance.headingFont) ?? FONTS[1]).stack],
    [K('menu-color'), s.appearance.menuColor],
    [K('menu-appearance'), s.appearance.menuAppearance],
    [K('sidebar-variant'), s.sidebarVariant],
    [K('sidebar-collapsible'), s.sidebarCollapsible],
    [K('sidebar-width'), String(s.sidebarWidth)],
  ];
  writeStorage(K('hidden-nav'), JSON.stringify(s.hiddenNav || []));
  writeStorage(K('sidebar-open'), String(!!s.sidebarOpen));
  writeStorage(K('profile'), JSON.stringify(s.profile || PROFILE_DEFAULTS));
  writeStorage(K('account'), JSON.stringify(s.account || ACCOUNT_DEFAULTS));
  writeStorage(K('notifications'), JSON.stringify(s.notifications || NOTIFICATIONS_DEFAULTS));
  writeStorage(K('workspaces'), JSON.stringify(s.workspaces && s.workspaces.length ? s.workspaces : DEFAULT_WORKSPACES));
  writeStorage(K('active-workspace'), s.activeWorkspace || DEFAULT_WORKSPACES[0].id);
  writeStorage(K('profiles'), JSON.stringify(s.profiles && s.profiles.length ? s.profiles : defaultProfiles()));
  writeStorage(K('active-profile'), s.activeProfile || 'p-default');
  for (const [k, v] of writes) {
    if (v) writeStorage(k, v);
  }
}

/** 重置全部设置到默认值并清除存储。 */
export function resetAllSettings() {
  [
    K('locale'), K('theme'), K('style'), K('base'), K('chart'), K('radius'), K('font'),
    K('heading-font'), K('menu-color'), K('menu-appearance'), K('sidebar-variant'),
    K('sidebar-collapsible'), K('sidebar-width'), K('sidebar-open'), K('hidden-nav'),
    K('profile'), K('account'), K('notifications'), K('workspaces'), K('active-workspace'),
    K('profiles'), K('active-profile'),
  ].forEach(removeStorage);
  return {
    locale: DEFAULT_LOCALE,
    theme: 'system',
    appearance: { ...APPEARANCE_DEFAULTS },
    sidebarVariant: 'inset',
    sidebarCollapsible: 'icon',
    sidebarWidth: SIDEBAR_DEFAULT_WIDTH,
    hiddenNav: [],
    sidebarOpen: true,
    workspaces: readWorkspaces(null),
    activeWorkspace: readWorkspaces(null)[0].id,
    profiles: defaultProfiles(),
    activeProfile: 'p-default',
    profile: { username: '', email: '', bio: '', links: ['', ''], avatar: { type: 'initial', value: '' } },
    account: { ...ACCOUNT_DEFAULTS },
    notifications: { ...NOTIFICATIONS_DEFAULTS },
  };
}

export const SETTINGS_NS = { STORAGE_PREFIX };
