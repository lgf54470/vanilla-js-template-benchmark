/**
 * apps/web/src/main.js —— 前端入口（ARCHITECTURE.md § 3/§ 5）。
 *
 * 装配顺序：样式（共享层）→ 核心服务（store/eventBus/i18n/theme/logger/apiClient）
 * → 设置内核（core/settings service + sync，移植自 html-template app.js）
 * → AppShell（鉴权门 + 骨架）→ 路由懒加载各模块。
 */

import { createStore } from './core/state/index.js';
import { createEventBus } from './core/event-bus/index.js';
import { createI18n } from './core/i18n/index.js';
import { createTheme } from './core/theme/index.js';
import { createLogger } from './core/logger/index.js';
import { createApiClient } from './core/api-client/index.js';
import { loadStylesheet } from './core/styles/index.js';
import { createSettingsService } from './core/settings/service.js';
import { createSettingsSync } from './core/settings/sync.js';
import { moduleRegistry } from './app.js';
import { AppShell } from './layout/app-shell.js';
// 全局 data-tip 提示气泡（body 级 fixed 浮层，顶栏/侧边栏/批量操作栏通用）：
// 副作用仅安装一次全局事件委托；样式在 layout/shell.css 的 .ui-tip。
import './shared/components/composed/tooltip.js';

// 共享层样式（小体积，首屏一次加载；模块样式各自懒加载）
await Promise.all([
  loadStylesheet(new URL('./shared/styles/primitives.css', import.meta.url).href),
  loadStylesheet(new URL('./shared/styles/composed.css', import.meta.url).href),
  loadStylesheet(new URL('./shared/styles/layout.css', import.meta.url).href),
]);

const logger = createLogger({ app: 'web', module: 'main' });
const store = createStore();
const eventBus = createEventBus();
const i18n = createI18n({ defaultLocale: document.documentElement.lang || 'zh-CN', logger, eventBus });
const theme = createTheme({ eventBus, logger });
const apiClient = createApiClient({ eventBus, logger });

await i18n.loadLocale(i18n.locale);
// 侧边栏与首屏视图需要全部模块文案（dashboard.menu.* / notes.menu.* 等），启动即加载所有模块语言文件
await Promise.all(moduleRegistry.map((m) => i18n.loadModule(m.id)));
theme.init();

// 设置内核：同步器（服务端双向同步）→ 服务（状态持有者 + 更新编排）。
// 注意依赖顺序：service 需要 sync（防抖写回），sync 需要 apiClient（get/put/del + getSession）；
// sync 的 getSettings 通过可变绑定接入 service，避免初始化顺序耦合。
let currentSettingsGetter = null;
const settingsSync = createSettingsSync({
  api: apiClient,
  logger,
  getSettings: () => (currentSettingsGetter ? currentSettingsGetter() : null),
  setSettings: () => {},
});
const shellRef = { current: null };
const settingsService = createSettingsService({
  api: apiClient,
  logger,
  sync: settingsSync,
  onChange: ({ full, keys } = {}) => {
    shellRef.current?.onSettingsChanged({ full: full || false, keys: keys || [] });
  },
  // 语言切换：先加载新语言的模块文案，再 i18n.setLocale（其内部广播 i18n:locale-changed，
  // shell 订阅后整树重建）；顺序保证重建时 t() 已拿到新语言词典。
  onLocaleChange: async (locale) => {
    await Promise.all(moduleRegistry.map((m) => i18n.loadModule(m.id, locale)));
    await i18n.setLocale(locale);
  },
});
currentSettingsGetter = () => settingsService.getSettings();

const root = document.getElementById('root');
if (!root) throw new Error('#root not found');

const ctx = {
  store,
  eventBus,
  i18n,
  theme,
  logger,
  apiClient,
  moduleRegistry,
  settingsService,
  settingsSync,
};

const shell = new AppShell({ root, ctx });
shellRef.current = shell;
await shell.init();
logger.info('app bootstrapped', { locale: i18n.locale, theme: theme.getTheme() });
