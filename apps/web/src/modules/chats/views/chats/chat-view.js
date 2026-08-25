/**
 * chat-view —— chats 视图组件（web component）。
 *
 * 装配 chat-state/chat-ops/chat-actions/chat-stream/chat-render：挂载时注入
 * 依赖（t/toast/api/getSession/logger）、绑定渲染目标、安装 document 级事件
 * 委托（与参考 module.js 事件节逐行对齐：click/input/change/keydown/paste/
 * pointerdown/contextmenu + 移动端断点监听），卸载时清理。
 */

import { bindHub, state, isMobileLayout } from './chat-state.js';
import { pageHtml, rerender } from './chat-render.js';
import { load } from './chat-ops.js';
import { toast } from '../../../../shared/utils/ui.js';
import {
  chatClick, chatInput, chatChange, chatKeydown, chatPaste,
  chatPointerDown, chatPointerMove, chatPointerUp, chatContextmenu,
} from './chat-events.js';

class ChatsView extends HTMLElement {
  connectedCallback() {
    bindHub({
      t: this.t,
      toast,
      api: this.api,
      getSession: this.session,
      logger: this.logger,
    });
    this._root = document.createElement('div');
    this._root.className = 'chat-mount';
    this.replaceChildren(this._root);
    this._root.innerHTML = pageHtml();
    this._bindEvents();
    this._bindLayoutWatcher();
    if (!state.loaded && !state.error) load();
  }

  disconnectedCallback() {
    this._unbindEvents();
    this._unbindLayoutWatcher();
    if (state.abortCtrl) {
      try { state.abortCtrl.abort(); } catch (e) {}
    }
  }

  _bindEvents() {
    this._onClick = (e) => chatClick(e);
    this._onInput = (e) => chatInput(e);
    this._onChange = (e) => chatChange(e);
    this._onKeydown = (e) => chatKeydown(e);
    this._onPaste = (e) => chatPaste(e);
    this._onPointerDown = (e) => chatPointerDown(e);
    this._onPointerMove = (e) => chatPointerMove(e);
    this._onPointerUp = () => chatPointerUp();
    this._onContextmenu = (e) => chatContextmenu(e);
    document.addEventListener('click', this._onClick);
    document.addEventListener('input', this._onInput);
    document.addEventListener('change', this._onChange);
    document.addEventListener('keydown', this._onKeydown);
    document.addEventListener('paste', this._onPaste);
    document.addEventListener('pointerdown', this._onPointerDown);
    document.addEventListener('pointermove', this._onPointerMove);
    document.addEventListener('pointerup', this._onPointerUp);
    document.addEventListener('contextmenu', this._onContextmenu);
  }

  _unbindEvents() {
    if (!this._onClick) return;
    document.removeEventListener('click', this._onClick);
    document.removeEventListener('input', this._onInput);
    document.removeEventListener('change', this._onChange);
    document.removeEventListener('keydown', this._onKeydown);
    document.removeEventListener('paste', this._onPaste);
    document.removeEventListener('pointerdown', this._onPointerDown);
    document.removeEventListener('pointermove', this._onPointerMove);
    document.removeEventListener('pointerup', this._onPointerUp);
    document.removeEventListener('contextmenu', this._onContextmenu);
    this._onClick = null;
  }

  _bindLayoutWatcher() {
    if (!window.matchMedia) return;
    this._mq = window.matchMedia('(max-width: 960px)');
    this._onMqChange = (e) => {
      if (e.matches) {
        // 进入移动端:左右侧边栏同时折叠为汉堡抽屉
        state.leftOpen = false;
        state.rightOpen = false;
        state.scrim = false;
      } else {
        // 回到桌面端:左栏恢复展开,右栏保持折叠
        state.leftOpen = true;
        state.scrim = false;
      }
      rerender();
    };
    if (this._mq.addEventListener) this._mq.addEventListener('change', this._onMqChange);
    else if (this._mq.addListener) this._mq.addListener(this._onMqChange);
  }

  _unbindLayoutWatcher() {
    if (this._mq && this._onMqChange) {
      if (this._mq.removeEventListener) this._mq.removeEventListener('change', this._onMqChange);
      else if (this._mq.removeListener) this._mq.removeListener(this._onMqChange);
    }
    this._mq = null;
  }
}

customElements.define('fb-chats-view', ChatsView);
