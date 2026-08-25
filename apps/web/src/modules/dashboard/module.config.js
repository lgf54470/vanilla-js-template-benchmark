/**
 * dashboard 模块契约（ARCHITECTURE.md § 5.2）。
 *
 * 与参考项目一致：扁平菜单项（无子菜单），路由为首页 /。
 * 子路由 id 与模块 id 相同 → 侧边栏渲染为单个链接（见 sidebar.js buildNavItems）。
 */
export default {
  id: 'dashboard',
  order: 10,
  icon: 'layout-dashboard',
  labelKey: 'dashboard.menu.title',
  permissions: ['authenticated'],
  children: [
    { id: 'dashboard', path: '/', labelKey: 'dashboard.menu.title', default: true },
  ],
  mount: () => import('./index.js'),
};
