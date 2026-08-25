/**
 * chat-render-left —— 左栏（会话历史）HTML 构建。
 *
 * 移植自参考项目 module.js 的「左栏」节：头部(折叠/标题/新建) + 搜索框 +
 * 过滤 chips + 会话列表 + 底部 3:7 分组/标签树。搜索框用公共
 * shared/components/composed/search-input 的 searchInputHtml。
 */

import { searchInputHtml } from '../../../../shared/components/composed/search-input.js';
import { state, esc, escAttr, icon, L, fmtAgo } from './chat-state.js';
import { ensureGroupTree, ensureTagTree } from './chat-components.js';

/** 移动/分组/标签选择:单选分组列表（move 弹窗用）。 */
export function groupPickHtml(current) {
  const groups = (state.config && state.config.groups) || [];
  let html =
    '<div class="chat-grouppick">' +
    '<label class="chat-grouppick-opt' + (!current ? ' is-on' : '') + '" data-chat-grouppick="">' +
    '<span class="chat-grouppick-dot"></span><span>' + esc(L('chats.noGroup', 'No group')) + '</span></label>';
  groups.forEach((g) => {
    html +=
      '<label class="chat-grouppick-opt' + (current === g.id ? ' is-on' : '') + '" data-chat-grouppick="' + escAttr(g.id) + '">' +
      '<span class="chat-grouppick-dot" style="background:' + escAttr(g.color || 'var(--muted-foreground)') + '"></span>' +
      '<span>' + esc(g.name) + '</span></label>';
  });
  return html + '</div>';
}

export function groupCount(gid) {
  if (gid === '') return state.conversations.filter((c) => !c.archived).length;
  return state.conversations.filter((c) => c.groupId === gid && !c.archived).length;
}
export function tagCount(tid) {
  return state.conversations.filter((c) => (c.tagIds || []).indexOf(tid) !== -1 && !c.archived).length;
}

export function filterRowHtml() {
  const chips = [
    { id: 'all', label: L('chats.all', 'All') },
    { id: 'fav', label: L('chats.favorites', 'Favorites') },
    { id: 'pin', label: L('chats.pinned', 'Pinned') },
    { id: 'archive', label: L('chats.archived', 'Archived') },
  ];
  return (
    '<div class="chat-filter-row">' +
    chips.map((c) =>
      '<button type="button" class="chat-filter-chip' + (state.filter === c.id ? ' is-active' : '') + '" data-chat-filter="' + c.id + '">' + c.label + '</button>'
    ).join('') +
    '</div>'
  );
}

export function filteredConversations() {
  const q = state.listSearch.trim().toLowerCase();
  let list = state.conversations.slice();
  if (state.filter === 'fav') list = list.filter((c) => c.favorite);
  else if (state.filter === 'pin') list = list.filter((c) => c.pinned);
  else if (state.filter === 'archive') list = list.filter((c) => c.archived);
  else list = list.filter((c) => !c.archived);
  if (state.groupFilter) list = list.filter((c) => c.groupId === state.groupFilter);
  if (state.tagFilter === '__none__') list = list.filter((c) => !(c.tagIds || []).length);
  else if (state.tagFilter) list = list.filter((c) => (c.tagIds || []).indexOf(state.tagFilter) !== -1);
  if (q) {
    list = list.filter((c) =>
      (c.title || '').toLowerCase().indexOf(q) !== -1 || (c.preview || '').toLowerCase().indexOf(q) !== -1
    );
  }
  return list;
}

export function convListHtml() {
  const list = filteredConversations();
  if (!list.length) return '<div class="chat-conv-empty">' + L('chats.noResults', 'No conversations') + '</div>';
  return list
    .map((c) => {
      const tagNames = (c.tagIds || []).map((tid) => {
        const t = (state.config.tags || []).filter((x) => x.id === tid)[0];
        return t ? t.name : '';
      }).filter(Boolean);
      return (
        '<div class="chat-conv-item' + (c.id === state.selectedId ? ' is-active' : '') + (c.archived ? ' is-archived' : '') + '" data-chat-open="' + escAttr(c.id) + '">' +
        '<button type="button" class="chat-conv-more" data-chat-conv-more="' + escAttr(c.id) + '" data-tip="更多">' + icon('ellipsis-vertical') + '</button>' +
        '<div class="chat-conv-title">' +
        (c.pinned ? '<span class="chat-conv-pin">' + icon('pin', 'size-3') + '</span>' : '') +
        (c.favorite ? '<span class="chat-conv-star" style="color:var(--chart-1)">' + icon('star', 'size-3') + '</span>' : '') +
        '<span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">' + esc(c.title || '未命名') + '</span>' +
        '</div>' +
        (c.preview ? '<div class="chat-conv-preview">' + esc(c.preview) + '</div>' : '') +
        '<div class="chat-conv-meta">' +
        '<span>' + fmtAgo(c.updatedAt || c.createdAt) + '</span>' +
        (tagNames.length ? '<span class="chat-conv-tags">' + tagNames.map((n) => '<span class="chat-conv-tag">' + esc(n) + '</span>').join('') + '</span>' : '') +
        '</div>' +
        '</div>'
      );
    })
    .join('');
}

export function sideSectionHeadHtml() {
  if (state.sideTab === 'groups') {
    return (
      '<div class="chat-side-section-head"><span>' + L('chats.groups', 'Groups') + '</span>' +
      '<span class="chat-side-section-acts">' +
      '<button type="button" class="chat-composer-btn" data-chat-group-collapse data-tip="' + L('chats.collapseAll', 'Collapse all') + '">' + icon('arrow-up') + '</button>' +
      '<button type="button" class="chat-composer-btn" data-chat-group-expand data-tip="' + L('chats.expandAll', 'Expand all') + '">' + icon('arrow-down') + '</button>' +
      '<button type="button" class="chat-composer-btn" data-chat-group-add data-tip="' + L('chats.newGroup', 'New group') + '">' + icon('plus') + '</button>' +
      '</span></div>'
    );
  }
  return (
    '<div class="chat-side-section-head"><span>' + L('chats.tags', 'Tags') + '</span>' +
    '<button type="button" class="chat-composer-btn" data-chat-tag-add data-tip="' + L('chats.newTag', 'New tag') + '">' + icon('plus') + '</button>' +
    '</div>'
  );
}

export function sideTopHtml() {
  return (
    '<div class="chat-side-tree" data-chat-side-tree>' +
    (state.sideTab === 'groups' ? ensureGroupTree().render() : ensureTagTree().render()) +
    '</div>'
  );
}

export function leftHtml() {
  return (
    '<aside class="chat-left' + (state.leftOpen ? ' is-open' : ' is-collapsed') + '" data-chat-left>' +
    // 左栏头部不再放侧边栏开关按钮（与中栏汉堡重复，多余）：
    // 展开/折叠统一由中栏「新对话」左侧的汉堡按钮（data-chat-left-toggle）控制。
    '<div class="chat-left-head">' +
    '<div class="chat-left-title"><span>' + L('chats.inbox', 'Conversations') + '</span></div>' +
    '<button type="button" class="chat-composer-btn" data-chat-new data-tip="' + L('chats.newChat', 'New chat') + '">' + icon('plus') + '</button>' +
    '</div>' +
    '<div class="chat-side-body">' +
    '<div class="chat-side-top">' +
    '<div class="chat-side-search">' +
    searchInputHtml({
      placeholder: L('chats.searchConversations', 'Search conversations…'),
      value: state.listSearch,
      attrs: 'data-chat-list-search',
      clearLabel: 'x',
    }) +
    '</div>' +
    filterRowHtml() +
    '<div class="chat-conv-list" data-chat-conv-list>' + convListHtml() + '</div>' +
    '</div>' +
    '<div class="chat-side-bottom">' +
    '<div class="chat-side-tabs">' +
    '<button type="button" class="chat-side-tab' + (state.sideTab === 'groups' ? ' is-active' : '') + '" data-chat-side-tab="groups">' + icon('folder') + L('chats.groups', 'Groups') + '</button>' +
    '<button type="button" class="chat-side-tab' + (state.sideTab === 'tags' ? ' is-active' : '') + '" data-chat-side-tab="tags">' + icon('hash') + L('chats.tags', 'Tags') + '</button>' +
    '</div>' +
    sideSectionHeadHtml() +
    sideTopHtml() +
    '</div>' +
    '</div>' +
    '</aside>'
  );
}
