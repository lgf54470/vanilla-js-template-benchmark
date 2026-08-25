/**
 * group-tree-helpers —— 分组树纯工具（自 group-tree.js 拆出，可单测，无 DOM 依赖）。
 *
 * findIndex/findNode/descendants/isDescendant/treeChildren（排序）/resolveDrop /
 * moveNode（拖放裁决与移动）+ 图标库清单 allIcons / Emoji 数据表 EMOJIS。
 * 与参考项目 js/core/group-tree.js 逐行对齐。
 */

import { LUCIDE_ICON_NAMES } from '../../icons/index.js';
/* ---------- 纯工具（可测试，无 DOM 依赖） ---------- */

export function findIndex(nodes, id) {
  for (let i = 0; i < nodes.length; i++) if (nodes[i].id === id) return i;
  return -1;
}
export function findNode(nodes, id) {
  const i = findIndex(nodes, id);
  return i === -1 ? null : nodes[i];
}
/** 节点自身 + 全部子孙 id */
export function descendants(nodes, id) {
  const out = [id];
  let changed = true;
  while (changed) {
    changed = false;
    nodes.forEach((n) => {
      if (out.indexOf(n.id) === -1 && out.indexOf(n.parentId) !== -1) {
        out.push(n.id);
        changed = true;
      }
    });
  }
  return out;
}
/** id 是否位于 ancestorId 的子树内（含自身） */
export function isDescendant(nodes, ancestorId, id) {
  return descendants(nodes, ancestorId).indexOf(id) !== -1;
}
/** 某父级下的直接子节点（按 sort 后名称排序） */
export function treeChildren(nodes, parentId) {
  return nodes
    .filter((n) => (n.parentId || '') === (parentId || ''))
    .sort((a, b) => (a.sort || 0) - (b.sort || 0) || (a.name || '').localeCompare(b.name || ''));
}
/**
 * 解析拖放目标 → {parentId, index}；无效（移入自身/子孙）返回 null。
 * targetId 为空表示拖到树底空区（追加到根）；zone: before/after/inside。
 */
export function resolveDrop(nodes, dragId, targetId, zone) {
  if (dragId === targetId) return null;
  if (targetId && isDescendant(nodes, dragId, targetId)) return null;
  const t = targetId ? findNode(nodes, targetId) : null;
  const parentId = t ? (zone === 'inside' ? t.id : t.parentId || '') : '';
  const siblings = nodes.filter((n) => (n.parentId || '') === parentId && n.id !== dragId);
  let index;
  if (zone === 'inside' || !t) index = siblings.length;
  else {
    let ti = -1;
    for (let i = 0; i < siblings.length; i++) if (siblings[i].id === targetId) ti = i;
    index = ti === -1 ? siblings.length : zone === 'before' ? ti : ti + 1;
  }
  return { parentId, index };
}
/** 不可变移动：返回新数组（移动 + 重排目标父级 sort）；无效返回 null */
export function moveNode(nodes, dragId, targetId, zone) {
  const idx = findIndex(nodes, dragId);
  if (idx === -1) return null;
  const drop = resolveDrop(nodes, dragId, targetId, zone);
  if (!drop) return null;
  const out = nodes.slice();
  let node = out.splice(idx, 1)[0];
  node = Object.assign({}, node, { parentId: drop.parentId });
  const sibIds = out.filter((n) => (n.parentId || '') === drop.parentId);
  const anchor = sibIds[drop.index] || null;
  const insertAt = anchor ? out.indexOf(anchor) : out.length;
  out.splice(insertAt, 0, node);
  // 按列表顺序重排目标父级的 sort
  const parentKey = drop.parentId || '';
  let n = 0;
  out.forEach((x) => {
    if ((x.parentId || '') === parentKey) x.sort = n++;
  });
  return out;
}

/* ---------- 图标 / Emoji 数据 ---------- */

export function allIcons() {
  try {
    return [...LUCIDE_ICON_NAMES].sort();
  } catch (e) {
    return [];
  }
}

export const EMOJIS = [
  '📁', '📂', '🗂️', '📌', '⭐', '🔥', '✅', '💡', '🚀', '🎯',
  '📊', '📈', '💰', '🔑', '🔒', '🛠️', '⚙️', '📦', '📚', '🧪',
  '🐛', '🌐', '🧠', '🎨', '🎵', '🎮', '📱', '💻', '🖥️', '☁️',
  '🔮', '🧩', '🎁', '⏰', '📅', '👥', '🏆', '💎', '🌱', '🌙',
  '☀️', '🍀', '🔔', '🚦', '🧭', '🎬', '💬', '🔗',
];

/** 是否 Emoji（含非 ASCII 字符即视为 Emoji，用于图标 vs 文本判定） */
export function isEmoji(v) {
  if (typeof v !== 'string' || !v) return false;
  for (let i = 0; i < v.length; i++) if (v.charCodeAt(i) > 127) return true;
  return false;
}
