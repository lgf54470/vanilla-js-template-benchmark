/**
 * apihub 模块入口（懒加载，首次访问 /apihub 时下载）。
 *
 * 与参考项目一致：单页三栏工作区，无二级子模块。
 * 装配方式与 notes/chat 一致：加载样式 + 模块词典 → 创建 api → 创建视图元素
 * 并注入依赖（api / t / logger / session）。
 */
import { loadStylesheet } from '../../core/styles/index.js';
import { createApihubApi } from './api.js';
import './views/apihub/hub-view.js';

let activeView = null;

export async function mount(container, ctx) {
  await Promise.all([
    loadStylesheet(new URL('./styles.css', import.meta.url).href),
    ctx.i18n.loadModule('apihub'),
  ]);
  const api = createApihubApi(ctx.apiClient);

  const view = document.createElement('fb-apihub-view');
  view.api = api;
  view.t = ctx.i18n.t.bind(ctx.i18n);
  view.logger = ctx.logger;
  // 会话令牌读取（selectRoute 预填鉴权头用；与参考 App.auth.token() 对应）
  view.session = () => ctx.apiClient.getSession();

  container.replaceChildren(view);
  activeView = view;
  return () => unmount();
}

export function unmount() {
  activeView = null;
}
