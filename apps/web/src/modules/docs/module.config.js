/**
 * docs 模块契约（ARCHITECTURE.md § 5.2）。
 *
 * 与参考项目一致：文档模块含 4 个二级子菜单（简介/快速开始/教程/更新日志），
 * 每个子模块一条独立 History-API 路由（/docs/<sub>），默认子路由为简介。
 * 纯前端静态内容（三语言文案驱动），无后端接口。
 */
export default {
  id: 'docs',
  order: 22,
  icon: 'book-open',
  labelKey: 'docs.menu.title',
  permissions: ['authenticated'],
  children: [
    { id: 'introduction', path: '/docs/introduction', labelKey: 'docs.menu.introduction', default: true },
    { id: 'get-started', path: '/docs/get-started', labelKey: 'docs.menu.getStarted', default: false },
    { id: 'tutorials', path: '/docs/tutorials', labelKey: 'docs.menu.tutorials', default: false },
    { id: 'changelog', path: '/docs/changelog', labelKey: 'docs.menu.changelog', default: false },
  ],
  mount: () => import('./index.js'),
};