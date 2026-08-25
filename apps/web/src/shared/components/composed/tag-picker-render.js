/**
 * tag-picker-render —— 标签组件渲染（自 tag-picker.js 拆出）。
 *
 * managerHtml（侧栏管理列表：搜索/颜色过滤/标签行）/ tagRowHtml / tagMenuItemsHtml
 * （行尾 ⋯ 菜单项）/ pickerHtml（Gmail 式多选下拉：搜索 + 全部分组 + 新建入口）。
 * 与参考项目 js/core/tag-picker.js 渲染节逐行对齐。
 */

import { searchInputHtml } from './search-input.js';
import {
  esc,
  escAttr,
  ic,
  escapeHtml,
  resolveColor,
  fuzzyMatch,
  highlight,
  PALETTE,
} from './tag-picker-helpers.js';
/* ---------- 侧栏管理列表 ---------- */

export function managerHtml(inst) {
  const L = inst.labels();
  const tags = inst.nodes();
  const filter = inst.managerFilter;
  const colorF = inst.managerColor;
  const activeId = inst.opts.activeId || '';
  let taggedCount = 0;
  let untaggedCount = 0;
  const byColor = {};
  const list = tags
    .filter(function (t) {
      if (colorF && (t.color || '') !== colorF) return false;
      if (filter && !fuzzyMatch(t.name, filter)) return false;
      return true;
    })
    .slice()
    .sort(function (a, b) {
      return (a.name || '').localeCompare(b.name || '');
    });
  if (typeof inst.opts.count === 'function') {
    tags.forEach(function (t) {
      byColor[t.color || ''] = (byColor[t.color || ''] || 0) + 1;
      taggedCount += inst.opts.count(t.id) || 0;
    });
    untaggedCount = inst.opts.count(null) || 0;
  }
  let html =
    '<div class="tp" data-tp="' +
    inst.uid +
    '">' +
    '<div class="tp-manager">' +
    '<div class="tp-search">' +
    searchInputHtml({
      placeholder: L.searchTags || '搜索标签…',
      value: filter,
      attrs: 'data-tp-search',
      class: 'is-compact',
      clearLabel: L.clear || '清除',
    }) +
    '</div>' +
    '<div class="tp-colorbar" data-tp-colorbar>' +
    '<button type="button" class="tp-swatch' +
    (colorF === '' ? ' is-on' : '') +
    '" data-tp-color="" data-tip="' +
    escAttr(L.allColors || '全部颜色') +
    '" style="background:conic-gradient(from 0deg,#f43f5e,#f59e0b,#84cc16,#06b6d4,#6366f1,#a855f7,#f43f5e)" aria-label=""></button>' +
    PALETTE.map(function (name) {
      return (
        '<button type="button" class="tp-swatch' +
        (colorF === name ? ' is-on' : '') +
        '" data-tp-color="' +
        name +
        '" data-tip="' +
        name +
        (byColor[name] ? ' (' + byColor[name] + ')' : '') +
        '" style="background:' +
        resolveColor(name) +
        '" aria-label=""></button>'
      );
    }).join('') +
    '</div>' +
    '<div class="tp-body" data-tp-body>' +
    '<div class="tp-row tp-root' +
    (activeId === '' ? ' is-active' : '') +
    '" data-tp-clear>' +
    '<span class="tp-hash tp-hash-root">#</span>' +
    '<span class="tp-name">' +
    esc(L.allTags || '全部标签') +
    '</span>' +
    '<span class="tp-count">' +
    taggedCount +
    '</span>' +
    '</div>' +
    '<div class="tp-row tp-root' +
    (activeId === '__none__' ? ' is-active' : '') +
    '" data-tp-none>' +
    '<span class="tp-hash tp-hash-root">#</span>' +
    '<span class="tp-name">' +
    esc(L.untagged || '未标记') +
    '</span>' +
    '<span class="tp-count">' +
    untaggedCount +
    '</span>' +
    '</div>';
  if (!list.length) {
    html +=
      '<div class="tp-empty">' +
      (filter || colorF ? esc(L.noMatch || '无匹配标签') : esc(L.empty || '暂无标签')) +
      '</div>';
  } else {
    list.forEach(function (t) {
      html += tagRowHtml(inst, t, activeId);
    });
  }
  html += '</div></div></div>';
  return html;
}

export function tagRowHtml(inst, t, activeId) {
  const L = inst.labels();
  const count = typeof inst.opts.count === 'function' ? inst.opts.count(t.id) : 0;
  const col = resolveColor(t.color);
  return (
    '<div class="tp-row' +
    (activeId === t.id ? ' is-active' : '') +
    '" data-tp-tag="' +
    escAttr(t.id) +
    '" data-tip="' +
    escAttr(L.renameHint || '双击重命名,右键更多操作') +
    '">' +
    '<span class="tp-hash" style="' +
    (col ? 'color:' + col + ';' : '') +
    '">#</span>' +
    '<span class="tp-name" data-tp-rename="' +
    escAttr(t.id) +
    '">' +
    esc(t.name) +
    '</span>' +
    (count ? '<span class="tp-count">' + count + '</span>' : '') +
    '<button type="button" class="tp-more" data-tp-more="' +
    escAttr(t.id) +
    '" aria-label="' +
    escAttr(L.menu || '菜单') +
    '" data-tip="' +
    escAttr(L.menu || '菜单') +
    '">' +
    ic('ellipsis') +
    '</button>' +
    '</div>'
  );
}

export function tagMenuItemsHtml(inst, t) {
  const L = inst.labels();
  function item(act, label, iconName, danger) {
    return (
      '<button type="button" class="tp-mi' +
      (danger ? ' is-danger' : '') +
      '" data-tp-act="' +
      act +
      '" data-id="' +
      escAttr(t.id) +
      '">' +
      ic(iconName) +
      esc(label) +
      '</button>'
    );
  }
  return (
    item('rename', L.rename || '重命名', 'pencil') +
    item('color', L.color || '设置颜色', 'palette') +
    '<div class="tp-msep"></div>' +
    item('del', L.delete || '删除', 'trash-2', true)
  );
}

/* ---------- Gmail 式多选下拉 ---------- */

export function pickerHtml(inst, pickedIds) {
  const L = inst.labels();
  pickedIds = pickedIds || [];
  const q = inst.pickerSearch;
  const tags = inst.nodes();
  const list = tags.filter(function (t) {
    return fuzzyMatch(t.name, q);
  });
  const exact = list.some(function (t) {
    return t.name.toLowerCase() === q.trim().toLowerCase();
  });
  const canCreate = q.trim() && !exact;
  let html =
    '<div class="tp-picker" data-tp-picker="' +
    inst.uid +
    '">' +
    '<div class="tp-picker-search">' +
    searchInputHtml({
      placeholder: L.searchTags || '搜索或创建标签…',
      value: q,
      attrs: 'data-tp-pick-search',
      class: 'is-compact',
      clearLabel: L.clear || '清除',
    }) +
    '</div>' +
    '<div class="tp-pick-list" data-tp-pick-list>';
  if (canCreate) {
    html +=
      '<button type="button" class="tp-opt tp-opt-create" data-tp-create>' +
      '<span class="tp-opt-plus">' +
      ic('plus') +
      '</span>' +
      '<span class="tp-opt-name">' +
      esc(L.createTag || '创建标签') +
      ' "<b>' +
      escapeHtml(q.trim()) +
      '</b>"</span>' +
      '</button>';
  }
  if (!list.length && !canCreate) {
    html += '<div class="tp-empty">' + esc(L.empty || '暂无标签') + '</div>';
  } else {
    list.forEach(function (t) {
      const on = pickedIds.indexOf(t.id) !== -1;
      const col = resolveColor(t.color);
      html +=
        '<button type="button" class="tp-opt' +
        (on ? ' is-on' : '') +
        '" data-tp-pick="' +
        escAttr(t.id) +
        '">' +
        '<span class="tp-check">' +
        (on ? ic('check') : '') +
        '</span>' +
        '<span class="tp-hash" style="' +
        (col ? 'color:' + col + ';' : '') +
        '">#</span>' +
        '<span class="tp-opt-name">' +
        highlight(t.name, q, escapeHtml) +
        '</span>' +
        '</button>';
    });
  }
  html +=
    '</div>' +
    '<div class="tp-pick-foot">' +
    '<span class="tp-pick-count">' +
    (pickedIds.length ? pickedIds.length + ' ' + esc(L.selected || '已选') : esc(L.noneSelected || '未选择')) +
    '</span>' +
    '<button type="button" class="tp-btn" data-tp-done>' +
    esc(L.done || '完成') +
    '</button>' +
    '</div>' +
    '</div>';
  return html;
}

