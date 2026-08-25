/**
 * apihub 模块契约（ARCHITECTURE.md § 5.2）。
 *
 * 与参考项目一致：单页三栏工作区（分组树/标签 + 路由列表 + 请求运行器），
 * 无二级子菜单，路由 /apihub，图标 route。
 * 服务端配套：hub 模块（路由发现 + 公开开关 + 自定义鉴权 + 自定义路由 + 历史）。
 */
export default {
  id: 'apihub',
  order: 24,
  icon: 'route',
  labelKey: 'apihub.menu.title',
  permissions: ['authenticated'],
  children: [
    { id: 'apihub', path: '/apihub', labelKey: 'apihub.menu.title', default: true },
  ],
  mount: () => import('./index.js'),
};
