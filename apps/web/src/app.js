/**
 * apps/web/src/app.js —— 前端模块注册表（ARCHITECTURE.md § 5.2）。
 * 与后端 app.js 对称：这是唯一“框架认识具体模块”的地方。
 */

import dashboard from './modules/dashboard/module.config.js';
import tasks from './modules/tasks/module.config.js';
import apps from './modules/apps/module.config.js';
import chats from './modules/chats/module.config.js';
import notes from './modules/notes/module.config.js';
import docs from './modules/docs/module.config.js';
import apihub from './modules/apihub/module.config.js';
import settings from './modules/settings/module.config.js';

/** 按 order 升序排列的模块清单（侧边栏顺序）。 */
export const moduleRegistry = [dashboard, tasks, apps, chats, notes, docs, apihub, settings].sort(
  (a, b) => a.order - b.order,
);
