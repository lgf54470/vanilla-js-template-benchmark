/**
 * 模块 ID 唯一真源（前后端共用）。
 *
 * 侧边栏一级菜单 = 一个模块；二级菜单 = 子模块。
 * 新增模块时：1) 在此追加常量；2) 前端 apps/web/src/modules/<id>/；
 * 3) 后端 apps/server/src/modules/<id>/。三处 id 必须完全一致。
 *
 * 约束：id 只允许小写字母与数字（`^[a-z][a-z0-9-]*$`），
 * 由 scripts/check-module-boundaries.mjs 校验。
 */
export const MODULE_IDS = {
  DASHBOARD: 'dashboard',
  TASKS: 'tasks',
  APPS: 'apps',
  DOCS: 'docs',
  APIHUB: 'apihub',
  NOTES: 'notes',
  CHATS: 'chats',
  SETTINGS: 'settings',
};

/** 模块列表（顺序即侧边栏展示顺序的默认值，模块自身 module.config.js 的 order 优先）。 */
export const MODULE_ID_LIST = Object.freeze(Object.values(MODULE_IDS));

/** 是否为合法模块 id。 */
export function isModuleId(id) {
  return MODULE_ID_LIST.includes(id);
}
