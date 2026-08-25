/**
 * settings 模块契约（ARCHITECTURE.md § 5.2）。
 *
 * 与参考项目一致：设置模块含 6 个二级子菜单（个人资料/账户/外观/通知/显示/大模型），
 * 每个子模块一条独立 History-API 路由，默认子路由为个人资料（/settings）。
 */
export default {
  id: 'settings',
  order: 40,
  icon: 'settings',
  labelKey: 'settings.menu.title',
  permissions: ['authenticated'],
  children: [
    { id: 'profile', path: '/settings', labelKey: 'settings.profile.title', default: true },
    { id: 'account', path: '/settings/account', labelKey: 'settings.account.title', default: false },
    { id: 'appearance', path: '/settings/appearance', labelKey: 'settings.appearance.title', default: false },
    { id: 'notifications', path: '/settings/notifications', labelKey: 'settings.notifications.title', default: false },
    { id: 'display', path: '/settings/display', labelKey: 'settings.display.title', default: false },
    { id: 'llm', path: '/settings/llm', labelKey: 'settings.llm.title', default: false },
  ],
  mount: () => import('./index.js'),
};
