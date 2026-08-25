/**
 * apps 模块入口（懒加载）。
 *
 * 与参考项目一致：纯前端静态数据（15 个品牌应用：Telegram/Notion/Figma/…），
 * 无后端接口、无状态切片，仅渲染 apps-view（筛选 + 连接状态下拉 + 排序下拉 +
 * 卡片网格）。翻译条目经 t() 惰性求值，语言切换由 shell 整树重建自动生效。
 */
import { loadStylesheet } from '../../core/styles/index.js';
import './views/apps/apps-view.js';

let activeView = null;

export async function mount(container, ctx) {
  await loadStylesheet(new URL('./styles.css', import.meta.url).href);
  const view = document.createElement('fb-apps-view');
  view.t = ctx.i18n.t.bind(ctx.i18n);
  container.replaceChildren(view);
  activeView = view;
  return () => unmount();
}

export function unmount() {
  activeView = null;
}