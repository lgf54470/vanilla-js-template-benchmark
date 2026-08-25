/**
 * tasks 模块契约（ARCHITECTURE.md § 5.2）。
 *
 * 与参考项目一致：扁平菜单项（无子菜单），路由 /tasks，图标 list-todo。
 * 纯前端静态数据（固定种子生成 100 条任务），无后端接口。
 */
export default {
  id: 'tasks',
  order: 15,
  icon: 'list-todo',
  labelKey: 'tasks.menu.title',
  permissions: ['authenticated'],
  children: [
    { id: 'tasks', path: '/tasks', labelKey: 'tasks.menu.title', default: true },
  ],
  mount: () => import('./index.js'),
};
