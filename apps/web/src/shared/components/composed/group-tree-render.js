/**
 * group-tree-render —— 分组树渲染（自 group-tree.js 拆出）。
 *
 * esc/ic/iconHtml/colorCss/expandedOf/visibleSet/rowHtml/treeHtml/ctxItemsHtml：
 * 树本体、搜索框、节点行（图标/名称/计数/开关）、右键/⋯ 菜单项 HTML。
 * 与参考项目 js/core/group-tree.js 渲染节逐行对齐。
 */

import { iconSvg } from '../../icons/index.js';
import { color } from './color-picker.js';
import { searchInputHtml } from './search-input.js';
import { isEmoji, allIcons, treeChildren, descendants } from './group-tree-helpers.js';
/* ---------- 渲染 ---------- */

export function esc(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
export function ic(name, cls) {
  try {
    return iconSvg(name, { class: cls || 'size-3.5' });
  } catch (e) {
    return '';
  }
}
export function iconHtml(node) {
  const raw = node && node.icon;
  if (isEmoji(raw)) return '<span class="gt-emoji">' + esc(raw) + '</span>';
  const name = raw && allIcons().indexOf(raw) !== -1 ? raw : 'folder';
  return ic(name);
}
export function colorCss(node) {
  try {
    return color.resolveColor(node && node.color);
  } catch (e) {
    return '';
  }
}
export function expandedOf(inst, id) {
  return inst.expanded[id] !== false;
}

/** 过滤后可见节点集（命中节点 + 祖先 + 子孙） */
export function visibleSet(inst) {
  const nodes = inst.nodes();
  const q = (inst.filter || '').trim().toLowerCase();
  if (!q) return null;
  const hit = {};
  nodes.forEach((n) => {
    if ((n.name || '').toLowerCase().indexOf(q) !== -1) hit[n.id] = true;
  });
  // 祖先
  let changed = true;
  while (changed) {
    changed = false;
    nodes.forEach((n) => {
      if (hit[n.id] && n.parentId && !hit[n.parentId]) {
        hit[n.parentId] = true;
        changed = true;
      }
    });
  }
  // 子孙
  Object.keys(hit).forEach((id) => {
    descendants(nodes, id).forEach((did) => {
      hit[did] = true;
    });
  });
  return hit;
}

export function rowHtml(inst, node, depth, visible) {
  const nodes = inst.nodes();
  const children = treeChildren(nodes, node.id);
  const expanded = expandedOf(inst, node.id) || !!visible;
  const active = inst.opts.activeId === node.id;
  const L = inst.labels();
  const count = typeof inst.opts.count === 'function' ? inst.opts.count(node) : 0;
  const extra = typeof inst.opts.rowExtra === 'function' ? inst.opts.rowExtra(node) : '';
  const colorC = colorCss(node);
  let html =
    '<div class="gt-row' +
    (active ? ' is-active' : '') +
    '" data-gt-id="' +
    esc(node.id) +
    '" draggable="true" style="padding-left:' +
    Math.min(depth * 0.875, 4) +
    'rem">' +
    '<span class="gt-caret' +
    (children.length ? '' : ' is-leaf') +
    (expanded ? ' is-open' : '') +
    '" data-gt-caret="' +
    esc(node.id) +
    '" aria-label="' +
    (expanded ? '折叠' : '展开') +
    '">' +
    ic('chevron-right') +
    '</span>' +
    '<span class="gt-ic" data-gt-icon="' +
    esc(node.id) +
    '" style="' +
    (colorC ? 'color:' + colorC + ';' : '') +
    '">' +
    iconHtml(node) +
    '</span>' +
    '<span class="gt-name" data-gt-name="' +
    esc(node.id) +
    '" data-tip="' +
    (L.renameHint || '双击重命名') +
    '">' +
    esc(node.name) +
    '</span>' +
    (count ? '<span class="gt-count">' + count + '</span>' : '') +
    extra +
    '<button type="button" class="gt-more" data-gt-more="' +
    esc(node.id) +
    '" aria-label="' +
    esc(L.menu || '菜单') +
    '" data-tip="' +
    esc(L.menu || '菜单') +
    '">' +
    ic('ellipsis') +
    '</button>' +
    '</div>';
  if (children.length && expanded) {
    html +=
      '<div class="gt-children">' +
      children
        .map((c) => {
          return rowHtml(inst, c, depth + 1, visible && visible[c.id]);
        })
        .join('') +
      '</div>';
  }
  return html;
}

export function treeHtml(inst) {
  const nodes = inst.nodes();
  const visible = visibleSet(inst);
  const roots = visible
    ? nodes.filter((n) => {
        return !n.parentId && visible[n.id];
      })
    : treeChildren(nodes, '');
  const L = inst.labels();
  const rootActive = !inst.opts.activeId || inst.opts.activeId === 'root';
  let html =
    '<div class="gt-tree" data-gt-tree="' +
    inst.uid +
    '">' +
    (inst.opts.showFilter === false
      ? ''
      : '<div class="gt-filter">' +
        searchInputHtml({
          placeholder: L.search || '搜索分组…',
          value: inst.filter,
          attrs: 'data-gt-filter',
          class: 'is-compact',
          clearLabel: L.clear || '清除',
        }) +
        '</div>') +
    '<div class="gt-scroll" data-gt-body>' +
    (inst.opts.rootLabel
      ? '<div class="gt-row gt-root' +
        (rootActive ? ' is-active' : '') +
        '" data-gt-clear><span class="gt-caret is-leaf"></span>' +
        '<span class="gt-ic">' +
        ic('layers') +
        '</span><span class="gt-name">' +
        esc(inst.opts.rootLabel) +
        '</span></div>'
      : '');
  if (!roots.length) {
    html +=
      '<div class="gt-empty">' +
      (inst.filter ? esc(L.noMatch || '无匹配分组') : esc(L.empty || '暂无分组')) +
      '</div>';
  } else {
    html += roots
      .map((n) => {
        return rowHtml(inst, n, 0, visible);
      })
      .join('');
  }
  html += '</div></div>';
  return html;
}

export function ctxItemsHtml(inst, id) {
  const L = inst.labels();
  function item(act, label, iconName, danger) {
    return (
      '<button type="button" class="gt-ctxitem' +
      (danger ? ' is-danger' : '') +
      '" data-gt-ctx="' +
      act +
      '" data-id="' +
      esc(id) +
      '">' +
      ic(iconName) +
      esc(label) +
      '</button>'
    );
  }
  return (
    item('newchild', L.newChild || '新建子分组', 'plus') +
    item('newsibling', L.newSibling || '新建同级', 'circle-plus') +
    item('rename', L.rename || '重命名', 'pencil') +
    item('move', L.moveTo || '移动到…', 'arrow-right') +
    '<div class="gt-ctxsep"></div>' +
    item('icon', L.icon || '设置图标', 'image-plus') +
    item('color', L.color || '设置颜色', 'palette') +
    '<div class="gt-ctxsep"></div>' +
    item('del', L.delete || '删除', 'trash-2', true)
  );
}
