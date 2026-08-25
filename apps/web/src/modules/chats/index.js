/**
 * chats 模块入口（懒加载，首次访问 /chats 时下载）。
 *
 * 与 apihub 装配方式一致：加载样式 + 模块词典 → 创建 api → 创建视图元素
 * 并注入依赖（api / t / logger / session / eventBus）。视图内部状态为模块级
 * 单例（chat-state），跨挂载保留，再次进入 /chats 直接展示缓存数据。
 */
import { loadStylesheet } from '../../core/styles/index.js';
import { createChatsApi } from './api.js';
import './views/chats/chat-view.js';

let activeView = null;

export async function mount(container, ctx) {
  await Promise.all([
    loadStylesheet(new URL('./styles.css', import.meta.url).href),
    ctx.i18n.loadModule('chats'),
  ]);
  const api = createChatsApi(ctx.apiClient);

  const view = document.createElement('fb-chats-view');
  view.api = api;
  view.t = ctx.i18n.t.bind(ctx.i18n);
  view.logger = ctx.logger;
  view.eventBus = ctx.eventBus;
  // 会话令牌读取（流式请求头用；与参考 App.auth.token() 对应）
  view.session = () => ctx.apiClient.getSession();

  container.replaceChildren(view);
  activeView = view;
  return () => unmount();
}

export function unmount() {
  activeView = null;
}
