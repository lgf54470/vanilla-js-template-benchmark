/**
 * tasks 模块入口（懒加载）。
 *
 * 与参考项目一致：纯前端静态数据（固定种子 100 条任务），无后端接口、无状态切片，
 * 仅渲染 tasks-view（数据表格：搜索/过滤/排序/字段显隐/行操作/分页/批量操作/抽屉）。
 */
import { loadStylesheet } from '../../core/styles/index.js';
import './views/tasks/tasks-view.js';

let activeView = null;

export async function mount(container, ctx) {
  await loadStylesheet(new URL('./styles.css', import.meta.url).href);
  const view = document.createElement('fb-tasks-view');
  view.t = ctx.i18n.t.bind(ctx.i18n);
  container.replaceChildren(view);
  activeView = view;
  return () => unmount();
}

export function unmount() {
  activeView = null;
}
