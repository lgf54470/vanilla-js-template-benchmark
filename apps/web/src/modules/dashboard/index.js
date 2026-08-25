/**
 * dashboard 模块入口（懒加载）。
 *
 * 与参考项目一致：纯前端静态数据（统计卡/图表/最近销售均为固定值），
 * 无后端接口、无状态切片，仅渲染 dashboard-view。
 */
import { loadStylesheet } from '../../core/styles/index.js';
import './views/dashboard/dashboard-view.js';

let activeView = null;

export async function mount(container, ctx) {
  await loadStylesheet(new URL('./styles.css', import.meta.url).href);
  const view = document.createElement('fb-dashboard-view');
  view.t = ctx.i18n.t.bind(ctx.i18n);
  container.replaceChildren(view);
  activeView = view;
  return () => unmount();
}

export function unmount() {
  activeView = null;
}
