/**
 * settings 模块入口（懒加载）。
 *
 * 5 个二级子路由共用同一个 fb-settings-view：mount 时从 ctx.route.child.id 读取
 * 当前激活子模块（profile/account/appearance/notifications/display），视图据此
 * 分发渲染对应子页。语言/主题/个人资料等设置项全部经设置内核读写
 * （单一事实源 + 服务端同步），视图不直接依赖 apiClient；api.js 保留为
 * 模块数据请求契约占位（同 dashboard 约定）。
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
  view.settingsService = ctx.settingsService;
  view.t = ctx.i18n.t.bind(ctx.i18n);
  view.i18n = ctx.i18n;
  view.logger = ctx.logger;
  view.ctx = ctx;
  view.childId = ctx?.route?.child?.id ?? 'profile';
  container.replaceChildren(view);
  activeView = view;
  return () => unmount();
}

export function unmount() {
  activeView = null;
}
