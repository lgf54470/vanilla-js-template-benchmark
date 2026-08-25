/**
 * apps/web/src/main.js —— 前端入口（ARCHITECTURE.md § 3/§ 5）。
 *
 * 装配顺序：样式（共享层）→ 核心服务（store/eventBus/i18n/theme/logger/apiClient）
 * → AppShell（鉴权门 + 骨架）→ 路由懒加载各模块。
 */

import { createStore } from './core/state/index.js';
import { createEventBus } from './core/event-bus/index.js';
import { createI18n } from './core/i18n/index.js';
import { createTheme } from './core/theme/index.js';
import { createLogger } from './core/logger/index.js';
import { createApiClient } from './core/api-client/index.js';
import { loadStylesheet } from './core/styles/index.js';
import { moduleRegistry } from './app.js';
import { AppShell } from './layout/app-shell.js';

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

// 会话恢复后的个人资料名（Header 头像用；settings 模块负责写入）
const profile = { name: '' };
async function refreshProfile() {
  try {
    const setting = await apiClient.get('/api/settings/settings:profile');
    profile.name = setting?.value?.name ?? '';
  } catch {
    profile.name = '';
  }
}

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
  profileName: () => profile.name,
  refreshProfile,
};

const shell = new AppShell({ root, ctx });
await shell.init();
logger.info('app bootstrapped', { locale: i18n.locale, theme: theme.getTheme() });
