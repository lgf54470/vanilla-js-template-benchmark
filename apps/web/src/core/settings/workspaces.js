/**
 * core/settings/workspaces —— 工作空间纯函数（移植自 html-template js/core/settings.js）。
 *
 * 工作空间是设置数据的隔离单元：注册表（列表 + 当前 id）存全局作用域，
 * 其余设置按工作空间分片。这里只做规范化 / 校验 / 查找，状态由 index.js 持有。
 */

import { DEFAULT_WORKSPACES, WORKSPACE_COLORS, WORKSPACE_ICONS } from './defaults.js';

/** 默认工作空间深拷贝（避免外部修改共享引用；names 为对象需独立拷贝）。 */
export function defaultWorkspaces() {
  return DEFAULT_WORKSPACES.map((w) => ({
    id: w.id,
    name: w.name,
    names: { 'zh-CN': w.names['zh-CN'], 'zh-TW': w.names['zh-TW'], en: w.names.en },
    icon: w.icon,
    color: w.color,
    note: w.note || '',
  }));
}

/** 英文名称 → 工作空间 id 的 slug 规则（仅保留 a-z0-9，其余转连字符）。 */
export function slugify(str) {
  return String(str == null ? '' : str)
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .replace(/-{2,}/g, '-');
}

/** 依据英文 slug 生成唯一 id（重名自动追加 -2/-3…；excludeId 供编辑时忽略自身）。 */
export function uniqueWorkspaceId(base, list, excludeId) {
  let id = base;
  let i = 2;
  while ((list || []).some((w) => w.id === id && w.id !== excludeId)) {
    id = `${base}-${i}`;
    i += 1;
  }
  return id;
}

/** 规范化任意来源（本地存储/服务端）的工作空间对象：补齐三语 names / note 并做白名单校验。 */
export function normalizeWorkspace(w) {
  const rawName = w && typeof w.name === 'string' ? w.name : '';
  const names = { 'zh-CN': '', 'zh-TW': '', en: '' };
  if (w && w.names && typeof w.names === 'object') {
    names['zh-CN'] = typeof w.names['zh-CN'] === 'string' ? w.names['zh-CN'] : '';
    names['zh-TW'] = typeof w.names['zh-TW'] === 'string' ? w.names['zh-TW'] : '';
    names.en = typeof w.names.en === 'string' ? w.names.en : '';
  }
  if (!names['zh-CN'] && rawName) names['zh-CN'] = rawName;
  if (!names.en) names.en = names['zh-CN'] || rawName;
  return {
    id: String(w && w.id ? w.id : ''),
    name: names['zh-CN'] || names.en,
    names,
    icon: WORKSPACE_ICONS.includes(w && w.icon) ? w.icon : 'house',
    color: WORKSPACE_COLORS.includes(w && w.color) ? w.color : 'zinc',
    note: w && typeof w.note === 'string' ? w.note : '',
  };
}

/** 当前语言下的工作空间显示名（自定义名按语言取，缺省回退简体/英文）。 */
export function workspaceDisplayName(ws, locale) {
  if (!ws) return '';
  const n = ws.names;
  if (n && typeof n === 'object') {
    return (locale && n[locale]) || n['zh-CN'] || n.en || ws.name || '';
  }
  return ws.name || '';
}

/** 读取工作空间列表（白名单校验：非法项丢弃，空列表回退默认）。 */
export function readWorkspaces(stored) {
  if (!stored) return defaultWorkspaces();
  try {
    const arr = JSON.parse(stored);
    if (!Array.isArray(arr) || !arr.length) return defaultWorkspaces();
    const out = arr
      .filter((w) => w && typeof w === 'object' && typeof w.id === 'string' && w.id)
      .map(normalizeWorkspace)
      .filter((w) => w.name);
    return out.length ? out : defaultWorkspaces();
  } catch {
    return defaultWorkspaces();
  }
}

/** 读取当前工作空间 id（不在列表中则回退第一个）。 */
export function readActiveWorkspace(stored, workspaces) {
  if (stored && workspaces.some((w) => w.id === stored)) return stored;
  return workspaces[0].id;
}

/** 按 id 查找工作空间（找不到回退第一个）。 */
export function findWorkspace(list, id) {
  const arr = list && list.length ? list : DEFAULT_WORKSPACES;
  return arr.find((w) => w.id === id) ?? arr[0];
}
