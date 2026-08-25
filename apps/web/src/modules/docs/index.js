/**
 * docs 模块入口（懒加载）。
 *
 * 4 个二级子路由共用同一个 fb-docs-view：mount 时从 `ctx.route.child.id` 读取当前
 * 激活子模块（introduction/get-started/tutorials/changelog），视图据此渲染对应内容。
 * 纯前端静态内容、三语言文案经 t() 惰性求值，语言切换由 shell 整树重建自动生效。
 */
import { loadStylesheet } from '../../core/styles/index.js';
import './views/docs/docs-view.js';

let activeView = null;

export async function mount(container, ctx) {
  await loadStylesheet(new URL('./styles.css', import.meta.url).href);
  const view = document.createElement('fb-docs-view');
  view.t = ctx.i18n.t.bind(ctx.i18n);
  view.childId = ctx?.route?.child?.id ?? 'introduction';
  container.replaceChildren(view);
  activeView = view;
  return () => unmount();
}

export function unmount() {
  activeView = null;
}