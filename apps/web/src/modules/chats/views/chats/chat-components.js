/**
 * chat-components —— chats 公共组件装配（分组树 / 标签多选）。
 *
 * 与 apihub 共用 shared/components/composed 的 group-tree / tag-picker：
 * 懒创建常驻实例（展开/搜索等内部状态跨重渲染保留），把 chats 的
 * state 变更接到共享组件回调（onSelect/onCreate/onRename/onDelete/onMove…），
 * 与参考 module.js 装配节逐行对齐。
 */

import { groupTree } from '../../../../shared/components/composed/group-tree.js';
import { tagPicker } from '../../../../shared/components/composed/tag-picker.js';
import { state, L } from './chat-state.js';
import { rerenderTree, rerenderList } from './chat-render.js';
import {
  addGroup, renameGroup, moveGroup, setGroupIcon, setGroupColor, deleteGroup,
  addTag, renameTag, setTagColor, deleteTag, patchConv,
} from './chat-ops.js';
import { groupCount, tagCount } from './chat-render-left.js';

let groupTreeInst = null;
export function ensureGroupTree() {
  if (groupTreeInst) return groupTreeInst;
  groupTreeInst = groupTree.create({
    nodes: () => (state.config && state.config.groups) || [],
    rootLabel: L('chats.all', 'All'),
    activeId: state.groupFilter || 'root',
    labels: {
      newGroup: L('chats.newGroup', 'New group'),
      newChild: L('chats.newSubgroup', 'New subgroup'),
      newSibling: L('chats.newSibling', 'New sibling'),
      rename: L('chats.rename', 'Rename'),
      moveTo: L('chats.moveTo', 'Move to group'),
      icon: L('chats.setIcon', 'Set icon'),
      color: L('chats.setColor', 'Set color'),
      delete: L('chats.delete', 'Delete'),
      deleteConfirm: L('chats.deleteGroupConfirm', 'Delete group'),
      deleteMsg: L('chats.deleteGroupMsg', 'Delete "{name}" and its subgroups? Conversations keep their messages.'),
      rootGroup: L('chats.rootGroup', 'Root (none)'),
      search: L('chats.searchGroups', 'Search groups…'),
      clear: L('chats.clearSearch', 'Clear search'),
      empty: L('chats.noGroups', 'No groups'),
      noMatch: L('chats.noGroupsMatch', 'No matching groups'),
      name: L('chats.name', 'Name'),
      namePlaceholder: L('chats.groupNamePlaceholder', 'Group name'),
      nameRequired: L('chats.nameRequired', 'Name is required'),
      parentGroup: L('chats.parentGroup', 'Parent group'),
      chooseParent: L('chats.chooseParent', 'Choose target group'),
      iconSearch: L('chats.iconSearch', 'Search icons…'),
      emoji: L('chats.emoji', 'Emoji'),
      emojiInput: L('chats.emojiInput', 'Paste any emoji…'),
      clearIcon: L('chats.clearIcon', 'Clear icon'),
      clearColor: L('chats.clearColor', 'Clear color'),
      apply: L('chats.apply', 'Apply'),
      cancel: L('chats.cancel', 'Cancel'),
      save: L('chats.save', 'Save'),
      copied: L('chats.copied', 'Copied'),
      menu: L('chats.menu', 'Menu'),
      renameHint: L('chats.renameHint', 'Double-click to rename'),
    },
    count: (node) => groupCount(node.id),
    onSelect: (id) => {
      state.groupFilter = id || null;
      rerenderList();
    },
    onCreate: (parentId, name) => addGroup(name, parentId),
    onRename: (id, name) => renameGroup(id, name),
    onDelete: (id) => deleteGroup(id),
    onMove: (id, targetId, zone) => moveGroup(id, targetId, zone),
    onIconChange: (id, iconName) => setGroupIcon(id, iconName),
    onColorChange: (id, colorVal) => setGroupColor(id, colorVal),
    onRender: () => rerenderTree(),
  });
  return groupTreeInst;
}

let tagTreeInst = null;
export function ensureTagTree() {
  if (tagTreeInst) return tagTreeInst;
  tagTreeInst = tagPicker.create({
    nodes: () => (state.config && state.config.tags) || [],
    activeId: state.tagFilter || '',
    labels: {
      newTag: L('chats.newTag', 'New tag'),
      rename: L('chats.rename', 'Rename'),
      color: L('chats.setColor', 'Set color'),
      delete: L('chats.delete', 'Delete'),
      deleteConfirm: L('chats.deleteTagConfirm', 'Delete tag'),
      deleteTagMsg: L('chats.deleteTagMsg', 'Delete tag "{name}"? It will be removed from all conversations.'),
      searchTags: L('chats.searchTags', 'Search tags…'),
      clear: L('chats.clearSearch', 'Clear search'),
      empty: L('chats.noTags', 'No tags'),
      noMatch: L('chats.noTagsMatch', 'No matching tags'),
      name: L('chats.name', 'Name'),
      namePlaceholder: L('chats.tagNamePlaceholder', 'Tag name'),
      nameRequired: L('chats.nameRequired', 'Name is required'),
      nameExists: L('chats.nameExists', 'Tag already exists'),
      nameTooLong: L('chats.nameTooLong', 'Tag name is too long'),
      allTags: L('chats.allTags', 'All tags'),
      untagged: L('chats.untagged', 'Untagged'),
      allColors: L('chats.allColors', 'All colors'),
      customColor: L('chats.customColor', 'Custom color'),
      createTag: L('chats.createTag', 'Create tag'),
      selected: L('chats.selected', 'selected'),
      noneSelected: L('chats.noneSelected', 'Nothing selected'),
      done: L('chats.done', 'Done'),
      menu: L('chats.menu', 'Menu'),
      renameHint: L('chats.renameHint', 'Double-click to rename'),
      cancel: L('chats.cancel', 'Cancel'),
      save: L('chats.save', 'Save'),
      copied: L('chats.copied', 'Copied'),
    },
    count: (id) => {
      if (id === null) {
        return state.conversations.filter((c) => !c.archived && !(c.tagIds || []).length).length;
      }
      return tagCount(id);
    },
    onSelect: (id) => {
      state.tagFilter = id || null;
      rerenderList();
    },
    onCreate: (name, color) => addTag(name, color),
    onRename: (id, name, color) => renameTag(id, name, color),
    onDelete: (id) => deleteTag(id),
    onColorChange: (id, color) => setTagColor(id, color),
    onToggle: (id) => {
      const d = state.dialog;
      if (!d || d.kind !== 'tagpick') return;
      const conv = state.conversations.filter((c) => c.id === d.id)[0];
      if (!conv) return;
      const ids = (conv.tagIds || []).slice();
      const at = ids.indexOf(id);
      if (at === -1) ids.push(id);
      else ids.splice(at, 1);
      patchConv(d.id, { tagIds: ids }, { noRerender: true });
      // 仅重绘弹窗内的选择器,保留搜索焦点
      const wrap = document.querySelector('[data-chat-dialog] [data-chat-tagpick]');
      if (wrap) wrap.innerHTML = ensureTagTree().pickerHtml(ids);
    },
    onRender: () => rerenderTree(),
    onRenderMenu: () => {
      const wrap = document.querySelector('[data-chat-dialog] [data-chat-tagpick]');
      if (!wrap) return;
      const d = state.dialog;
      if (!d || d.kind !== 'tagpick') return;
      const conv = state.conversations.filter((c) => c.id === d.id)[0];
      const ids = (conv && conv.tagIds) || [];
      wrap.innerHTML = ensureTagTree().pickerHtml(ids);
      const inp = wrap.querySelector('[data-tp-pick-search]');
      if (inp) {
        inp.focus();
        try { inp.setSelectionRange(inp.value.length, inp.value.length); } catch (e) {}
      }
    },
  });
  return tagTreeInst;
}
