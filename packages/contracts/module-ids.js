/**
 * packages/contracts/module-ids.js —— 模块 id 常量（前后端唯一真源）
 *
 * 新增模块时必须先在这里登记（AGENTS.md § 4 第 1 步）；
 * scripts/check-module-boundaries.mjs 会读取本文件作为 store 切片命名空间白名单。
 */
export const MODULE_IDS = Object.freeze({
  DASHBOARD: 'dashboard',
  NOTES: 'notes',
  CHAT: 'chat',
  SETTINGS: 'settings',
});
