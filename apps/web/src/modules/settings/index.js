/**
 * settings 模块入口（懒加载）。
 */
import { loadStylesheet } from '../../core/styles/index.js';
import './views/settings-view/settings-view.js';

let activeView = null;

export async function mount(container, ctx) {
  await Promise.all([
    loadStylesheet(new URL('./styles.css', import.meta.url).href),
    ctx.i18n.loadModule('settings'),
  ]);

  const view = document.createElement('fb-settings-view');
  // 语言/主题/个人资料全部经设置内核读写（单一事实源 + 服务端同步），
  // 视图不再直接依赖 apiClient；api.js 保留为模块数据请求契约占位（同 dashboard）。
  view.settingsService = ctx.settingsService;
  view.t = ctx.i18n.t.bind(ctx.i18n);
  view.i18n = ctx.i18n;
  view.theme = ctx.theme;
  view.ctx = ctx;
  view.logger = ctx.logger;
  container.replaceChildren(view);
  activeView = view;
  return () => unmount();
}

export function unmount() {
  activeView = null;
}
