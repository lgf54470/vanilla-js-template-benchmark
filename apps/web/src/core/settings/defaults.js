/**
 * core/settings/defaults —— 设置常量与默认值（移植自 html-template js/core/settings.js）。
 *
 * 独立成文件：常量表驱动外观/工作空间/配置文件校验，避免与状态读写逻辑混在一起。
 */

/** 8 套组件风格（app.css style-* 类）。 */
export const STYLES = ['nova', 'vega', 'maia', 'lyra', 'mira', 'luma', 'sera', 'rhea'];

/** 7 种基础色（app.css base-* 类 + swatch-*）。 */
export const BASE_COLORS = ['neutral', 'stone', 'zinc', 'mauve', 'olive', 'mist', 'taupe'];

/** 17 种强调（chart）色。 */
export const CHART_COLORS = [
  'amber', 'blue', 'cyan', 'emerald', 'fuchsia', 'green', 'indigo', 'lime', 'orange',
  'pink', 'purple', 'red', 'rose', 'sky', 'teal', 'violet', 'yellow',
];

/** 工作空间强调色：zinc + 17 种 chart 色（与主题设置面板一致）。 */
export const WORKSPACE_COLORS = ['zinc'].concat(CHART_COLORS);

/** 工作空间预设图标（均为 lucide 图标名）。 */
export const WORKSPACE_ICONS = [
  'house', 'briefcase', 'book-open', 'heart', 'gamepad-2', 'plane', 'folder', 'star',
  'globe', 'layers', 'sparkles', 'users', 'building-2', 'shopping-bag', 'graduation-cap',
  'coffee', 'trophy', 'rocket',
];

/** 默认工作空间（首次启动无本地数据时使用）。names 三语，id 采用 ws-英文名称 规则。 */
export const DEFAULT_WORKSPACES = [
  { id: 'ws-default', name: '默认', names: { 'zh-CN': '默认', 'zh-TW': '預設', en: 'Default' }, icon: 'house', color: 'zinc', note: '' },
  { id: 'ws-work', name: '工作', names: { 'zh-CN': '工作', 'zh-TW': '工作', en: 'Work' }, icon: 'briefcase', color: 'blue', note: '' },
  { id: 'ws-study', name: '学习', names: { 'zh-CN': '学习', 'zh-TW': '學習', en: 'Study' }, icon: 'book-open', color: 'violet', note: '' },
  { id: 'ws-life', name: '生活', names: { 'zh-CN': '生活', 'zh-TW': '生活', en: 'Life' }, icon: 'heart', color: 'rose', note: '' },
  { id: 'ws-fun', name: '娱乐', names: { 'zh-CN': '娱乐', 'zh-TW': '娛樂', en: 'Entertainment' }, icon: 'gamepad-2', color: 'emerald', note: '' },
  { id: 'ws-travel', name: '旅游', names: { 'zh-CN': '旅游', 'zh-TW': '旅遊', en: 'Travel' }, icon: 'plane', color: 'sky', note: '' },
];

/** 正文字体选项（value → 存储；stack → --font-* 变量值）。 */
export const FONTS = [
  { value: 'inter', label: 'Inter', stack: "'Inter Variable', ui-sans-serif, system-ui, sans-serif" },
  { value: 'manrope', label: 'Manrope', stack: "'Manrope Variable', ui-sans-serif, system-ui, sans-serif" },
  { value: 'system', label: 'System', stack: 'ui-sans-serif, system-ui, sans-serif' },
];

/** 圆角选项（px 为写入 --radius 的值）。 */
export const RADII = [
  { value: 'default', labelKey: 'settings.radiusOptions.default', px: '0.625rem' },
  { value: 'none', labelKey: 'settings.radiusOptions.none', px: '0rem' },
  { value: 'sm', labelKey: 'settings.radiusOptions.sm', px: '0.25rem' },
  { value: 'md', labelKey: 'settings.radiusOptions.md', px: '0.5rem' },
  { value: 'lg', labelKey: 'settings.radiusOptions.lg', px: '0.75rem' },
  { value: 'full', labelKey: 'settings.radiusOptions.full', px: '9999px' },
];

export const SIDEBAR_DEFAULT_WIDTH = 256;
export const SIDEBAR_MIN_WIDTH = 160;
export const SIDEBAR_MAX_WIDTH = 480;

/** 存储键前缀（独立命名空间，与参考项目一致）。 */
export const STORAGE_PREFIX = 'html-template';
export const K = (key) => `${STORAGE_PREFIX}-${key}`;

export const LOCALE_KEY = K('locale');
export const DEFAULT_LOCALE = 'zh-CN';

/** 外观默认值。 */
export const APPEARANCE_DEFAULTS = Object.freeze({
  style: 'nova',
  baseColor: 'zinc',
  chartColor: 'zinc',
  radius: 'default',
  bodyFont: 'inter',
  headingFont: 'manrope',
  menuColor: 'default',
  menuAppearance: 'solid',
});

/** 头像类型 / 预设（个人资料页用，侧边栏用户菜单同步展示）。 */
export const AVATAR_TYPES = ['initial', 'icon', 'emoji', 'image'];
export const AVATAR_ICONS = [
  'user', 'rocket', 'star', 'heart', 'sparkles', 'globe', 'plane', 'coffee', 'trophy',
  'brain-circuit', 'key-round', 'layers', 'gamepad-2', 'palette', 'sun', 'moon',
  'briefcase', 'graduation-cap',
];
export const AVATAR_EMOJIS = [
  '😀', '😎', '🤖', '🚀', '🌟', '🎯', '💡', '🎨', '☕', '🐱', '🐶', '🌸', '🍀', '⚡', '🔥',
  '👑', '🎮', '📚', '🎵', '🏆',
];
/** 头像图片 dataURL 长度上限（256×256 JPEG 约 20-40KB，留足余量）。 */
export const AVATAR_MAX_IMAGE_LENGTH = 400000;

export const PROFILE_DEFAULTS = Object.freeze({
  username: '',
  email: '',
  bio: '',
  links: ['', ''],
  avatar: { type: 'initial', value: '' },
});

export const ACCOUNT_DEFAULTS = Object.freeze({ name: '', dob: '', language: '' });

export const NOTIFICATIONS_DEFAULTS = Object.freeze({
  type: 'all',
  communication: false,
  marketing: false,
  social: true,
  security: true,
  mobile: false,
});

export const SIDEBAR_VARIANTS = ['inset', 'floating', 'sidebar'];

/** 外观 radio-group 选项（设置面板与 Settings → 外观页共用）。 */
export const THEME_ITEMS = [
  { value: 'system', icon: 'theme-system', labelKey: 'header.system' },
  { value: 'light', icon: 'theme-light', labelKey: 'header.light' },
  { value: 'dark', icon: 'theme-dark', labelKey: 'header.dark' },
];
export const SIDEBAR_ITEMS = [
  { value: 'inset', icon: 'sidebar-inset', labelKey: 'settings.variantOptions.inset' },
  { value: 'floating', icon: 'sidebar-floating', labelKey: 'settings.variantOptions.floating' },
  { value: 'sidebar', icon: 'sidebar-sidebar', labelKey: 'settings.variantOptions.sidebar' },
];
export const LAYOUT_ITEMS = [
  { value: 'default', icon: 'layout-default', labelKey: 'settings.layoutOptions.default' },
  { value: 'icon', icon: 'layout-compact', labelKey: 'settings.layoutOptions.icon' },
  { value: 'offcanvas', icon: 'layout-full', labelKey: 'settings.layoutOptions.offcanvas' },
];
