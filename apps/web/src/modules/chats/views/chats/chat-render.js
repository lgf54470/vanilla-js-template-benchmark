/**
 * chat-render —— 页面骨架 + 重渲染入口。
 *
 * 移植自参考项目 module.js 的「渲染:页面骨架」节：
 * pageHtml 组装三栏 + 弹窗 + 上下文菜单 + 蒙版；rerender 整树重建（保留
 * 消息滚动位置，流式中不打扰）、rerenderLeft/List/Main/Right 局部重建。
 */

import { state } from './chat-state.js';
import { leftHtml, convListHtml, sideTopHtml } from './chat-render-left.js';
import { mainHtml } from './chat-render-main.js';
import { rightHtml, dialogHtml, ctxHtml } from './chat-render-right.js';

export function pageHtml() {
  return (
    '<div class="chat-root" data-chat-root>' +
    leftHtml() +
    mainHtml() +
    rightHtml() +
    dialogHtml() +
    ctxHtml() +
    '<div class="chat-scrim' + (state.scrim ? ' is-show' : '') + '" data-chat-scrim></div>' +
    '</div>'
  );
}

export function render() {
  return pageHtml();
}

export function rerender() {
  const region = document.querySelector('[data-chat-root]');
  if (!region) return;
  const msgsEl = region.querySelector('.chat-msgs');
  const scrollTop = msgsEl ? msgsEl.scrollTop : 0;
  region.outerHTML = pageHtml();
  const msgsEl2 = document.querySelector('[data-chat-root] .chat-msgs');
  if (msgsEl2 && !state.streaming) msgsEl2.scrollTop = scrollTop;
}
export function rerenderLeft() {
  const el = document.querySelector('[data-chat-left]');
  if (el) el.outerHTML = leftHtml();
}
export function rerenderList() {
  const el = document.querySelector('[data-chat-conv-list]');
  if (el) el.outerHTML = convListHtml();
  const tree = document.querySelector('[data-chat-side-tree]');
  if (tree) tree.outerHTML = sideTopHtml();
}
export function rerenderMain() {
  const el = document.querySelector('[data-chat-main]');
  if (el) el.outerHTML = mainHtml();
}
export function rerenderRight() {
  const el = document.querySelector('[data-chat-right]');
  if (el) el.outerHTML = rightHtml();
}
export function focusComposer() {
  const ta = document.querySelector('[data-chat-textarea]');
  if (ta) ta.focus();
}
export function scrollMsgsToBottom() {
  const el = document.querySelector('.chat-msgs');
  if (el) el.scrollTop = el.scrollHeight;
}

/** 树组件内部重绘(搜索/颜色筛选等):重建后恢复搜索框焦点与光标 */
export function rerenderTree() {
  const activeEl = document.activeElement;
  const wasSearch =
    activeEl && activeEl.hasAttribute &&
    (activeEl.hasAttribute('data-gt-filter') || activeEl.hasAttribute('data-tp-search'));
  const val = wasSearch ? activeEl.value : null;
  const pos = wasSearch ? activeEl.selectionStart : null;
  rerenderList();
  if (wasSearch) {
    const sel = state.sideTab === 'groups' ? '[data-gt-filter]' : '[data-tp-search]';
    const inp = document.querySelector('[data-chat-side-tree] ' + sel);
    if (inp) {
      inp.focus();
      if (pos != null) {
        try { inp.setSelectionRange(pos, pos); } catch (e) {}
      }
    }
  }
}

