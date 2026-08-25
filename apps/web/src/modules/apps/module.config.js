/**
 * apps 模块契约（ARCHITECTURE.md § 5.2）。
 *
 * 与参考项目一致：扁平菜单项（无子菜单），路由 /apps，图标 package，
 * 对应参考项目 Apps 页（App Integrations）。
 * 纯前端静态数据（15 个品牌应用），无后端接口。
 */
export default {
  id: 'apps',
  order: 18,
  icon: 'package',
  labelKey: 'apps.menu.title',
  permissions: ['authenticated'],
  children: [
    { id: 'apps', path: '/apps', labelKey: 'apps.menu.title', default: true },
  ],
  mount: () => import('./index.js'),
};