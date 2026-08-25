/**
 * hub-components —— apihub 公共组件装配（分组树 / 标签多选 / 响应 JSON 树）。
 *
 * 自 hub-ops 拆出（≤500 行）：懒创建常驻实例（展开/搜索/拖拽等内部状态跨
 * 重渲染保留），把 apihub 的 state/view 变更接到共享组件回调（onSelect /
 * onCreate / onDelete / onMove / onRender 等），与参考 module.js 装配节逐行对齐。
 */

import {
  state,
  view,
  t,
  memberships,
  routeKeyOf,
  treeCount,
  findRoute,
} from './hub-state.js';
import { groupTree } from '../../../../shared/components/composed/group-tree.js';
import { tagPicker } from '../../../../shared/components/composed/tag-picker.js';
import { jsonTree as jsonTreeComp } from '../../../../shared/components/composed/json-tree.js';
import {
  rerenderList,
  rerenderSideFilters,
  addGroup,
  renameGroup,
  deleteGroup,
  moveGroup,
  setGroupIcon,
  setGroupColor,
  addTag,
  renameTag,
  deleteTag,
  setTagColor,
  toggleRouteTag,
} from './hub-ops.js';
import { copyText } from './hub-load.js';

/* ---------- 公共分组树组件（懒创建，展开/过滤等内部状态常驻） ---------- */
let groupTreeInst = null;
export function ensureGroupTree() {
  if (groupTreeInst) return groupTreeInst;
  groupTreeInst = groupTree.create({
    nodes: () => state.config.groups || [],
    rootLabel: t('apihub.allGroups'),
    activeId: view.groupFilter || 'root',
    labels: {
      newGroup: t('apihub.newGroup'),
      newChild: t('apihub.newSubgroup'),
      newSibling: t('apihub.newSibling'),
      rename: t('apihub.rename'),
      moveTo: t('apihub.moveTo'),
      icon: t('apihub.icon'),
      color: t('apihub.color'),
      delete: t('apihub.delete'),
      deleteConfirm: t('apihub.deleteConfirm'),
      deleteMsg: t('apihub.deleteGroupMsg'),
      rootGroup: t('apihub.rootGroup'),
      search: t('apihub.searchGroups'),
      clear: t('apihub.clearSearch'),
      empty: t('apihub.noGroups'),
      noMatch: t('apihub.noGroupsMatch'),
      name: t('apihub.name'),
      namePlaceholder: t('apihub.groupNamePlaceholder'),
      nameRequired: t('apihub.nameRequired'),
      parentGroup: t('apihub.parentGroup'),
      chooseParent: t('apihub.chooseParent'),
      iconSearch: t('apihub.iconSearch'),
      emoji: t('apihub.emoji'),
      emojiInput: t('apihub.emojiInput'),
      clearIcon: t('apihub.clearIcon'),
      clearColor: t('apihub.clearColor'),
      apply: t('apihub.save'),
      cancel: t('apihub.cancel'),
      save: t('apihub.save'),
      copied: t('apihub.copied'),
      menu: t('apihub.menuLabel'),
      renameHint: t('apihub.renameHint'),
    },
    count: (node) => treeCount('group', node.id),
    rowExtra: (node) => {
      return (
        '<button type="button" class="hub-switch' +
        (node.public ? ' is-on' : '') +
        '" data-hub-toggle="grouppub" data-id="' +
        escA(node.id) +
        '" data-tip="' +
        escA(t('apihub.publicHint')) +
        '" aria-label="' +
        escA(t('apihub.publicHint')) +
        '"><span class="hub-switch-thumb"></span></button>'
      );
    },
    onSelect: (id) => {
      view.groupFilter = id || null;
      rerenderList();
      rerenderSideFilters();
    },
    onCreate: (parentId, name) => addGroup(name, parentId),
    onRename: (id, name) => renameGroup(id, name),
    onDelete: (id) => deleteGroup(id),
    onMove: (id, targetId, zone) => moveGroup(id, targetId, zone),
    onIconChange: (id, iconName) => setGroupIcon(id, iconName),
    onColorChange: (id, colorVal) => setGroupColor(id, colorVal),
    onRender: () => rerenderSideFilters(),
  });
  return groupTreeInst;
}

/* ---------- 公共标签组件（扁平彩色 # 标签 + Gmail 式多选下拉，懒创建） ---------- */
let tagTreeInst = null;
export function ensureTagTree() {
  if (tagTreeInst) return tagTreeInst;
  tagTreeInst = tagPicker.create({
    nodes: () => state.config.tags || [],
    activeId: view.tagFilter || '',
    labels: {
      newTag: t('apihub.newTag'),
      rename: t('apihub.rename'),
      color: t('apihub.color'),
      delete: t('apihub.delete'),
      deleteConfirm: t('apihub.deleteConfirm'),
      deleteTagMsg: t('apihub.deleteTagMsg'),
      searchTags: t('apihub.searchTags'),
      clear: t('apihub.clearSearch'),
      empty: t('apihub.noTags'),
      noMatch: t('apihub.noTagsMatch'),
      name: t('apihub.name'),
      namePlaceholder: t('apihub.tagNamePlaceholder'),
      nameRequired: t('apihub.nameRequired'),
      nameExists: t('apihub.nameExists'),
      nameTooLong: t('apihub.nameTooLong'),
      allTags: t('apihub.allTags'),
      untagged: t('apihub.untagged'),
      allColors: t('apihub.allColors'),
      customColor: t('apihub.customColor'),
      createTag: t('apihub.createTag'),
      selected: t('apihub.selected'),
      noneSelected: t('apihub.noneSelected'),
      done: t('apihub.done'),
      menu: t('apihub.menuLabel'),
      renameHint: t('apihub.renameHint'),
      cancel: t('apihub.cancel'),
      save: t('apihub.save'),
      copied: t('apihub.copied'),
    },
    count: (id) => {
      if (id === null) {
        // 未标记：没有任何标签的路由数
        let n = 0;
        (state.routes || []).forEach((r) => {
          const m = memberships(routeKeyOf(r), r);
          if (!(m.tagIds || []).length) n++;
        });
        return n;
      }
      return treeCount('tag', id);
    },
    onSelect: (id) => {
      view.tagFilter = id || null;
      rerenderList();
      rerenderSideFilters();
    },
    onCreate: (name, colorVal) => addTag(name, colorVal),
    onRename: (id, name, colorVal) => renameTag(id, name, colorVal),
    onDelete: (id) => deleteTag(id),
    onColorChange: (id, colorVal) => setTagColor(id, colorVal),
    onToggle: (id) => {
      // 从当前打开的标签 Popover 取目标路由，避免误改选中路由
      const pop = document.querySelector('[data-hub-tagpop]');
      const key = pop ? pop.getAttribute('data-hub-tagpop') : null;
      if (!key) return;
      toggleRouteTag(key, id);
      const r = findRoute(key);
      // 延迟到本次点击事件派发结束后再重绘，避免重绘摘除点击目标导致外部点击判断误关闭
      if (pop && r) {
        const k2 = key;
        const r2 = r;
        const p2 = pop;
        setTimeout(() => {
          if (p2 && p2.parentNode) p2.innerHTML = ensureTagTree().pickerHtml(memberships(k2, r2).tagIds || []);
        }, 0);
      }
    },
    onRender: () => rerenderSideFilters(),
    onRenderMenu: () => {
      // 只重绘标签 Popover 内容，保持搜索焦点
      const pop = document.querySelector('[data-hub-tagpop]');
      if (!pop) return;
      const key = pop.getAttribute('data-hub-tagpop');
      const r = findRoute(key);
      if (!r) return;
      const m = memberships(key, r);
      pop.innerHTML = ensureTagTree().pickerHtml(m.tagIds || []);
      const inp = pop.querySelector('[data-tp-pick-search]');
      if (inp) {
        inp.focus();
        try {
          inp.setSelectionRange(inp.value.length, inp.value.length);
        } catch (e) {
          /* noop */
        }
      }
    },
  });
  return tagTreeInst;
}

/* ---------- 响应 JSON 树（公共组件 jsonTree） ---------- */
let jsonTreeInst = null;
export function ensureJsonTree(value) {
  if (!jsonTreeInst) {
    jsonTreeInst = jsonTreeComp.create({
      labels: {
        copyNode: t('apihub.copyNode'),
        items: t('apihub.jsonItems'),
        keys: t('apihub.jsonKeys'),
      },
      onCopy: (text) => {
        copyText(text, t('apihub.copied'));
      },
      onRender: () => {
        const box = document.querySelector('[data-hub-jsonbox]');
        if (box) box.innerHTML = jsonTreeInst.render();
      },
    });
  }
  jsonTreeInst.setValue(value);
  return jsonTreeInst;
}

function escA(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
