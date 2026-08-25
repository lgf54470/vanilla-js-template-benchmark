import { state, uid, formatMaxTokens, parseMaxTokens } from './chat-state.js';
import { rerender, rerenderList } from './chat-render.js';
import { setActiveParamDeep, persistConfig } from './chat-ops.js';
import { handleFiles, readFileAsDataUrl, autoGrow, updateSendBtn, sliderFromEvent, openCtx, closeCtx } from './chat-actions.js';
import { sendMessage } from './chat-stream.js';
import { closeDds } from './chat-dds.js';

/* ---------- 事件委托: input / change / keydown / paste / pointer / contextmenu ---------- */
function chatInput(e) {
  const target = e.target;
  if (!target || !target.getAttribute) return;
  if (target.hasAttribute('data-chat-list-search')) {
    state.listSearch = target.value;
    rerenderList();
    return;
  }
  if (target.hasAttribute('data-chat-textarea')) {
    state.input = target.value;
    autoGrow(target);
    updateSendBtn();
    return;
  }
  if (target.hasAttribute('data-chat-maxtokens')) {
    const v = parseMaxTokens(target.value);
    if (v != null) {
      setActiveParamDeep('maxTokens', v);
      // 与设置页一致：输入框回显紧凑值（8192），预设标签只在下拉里显示（8K (8,192)）
      target.value = formatMaxTokens(v);
    }
    return;
  }
  if (target.hasAttribute('data-chat-apikey')) {
    const prov = target.getAttribute('data-chat-apikey');
    const key = target.value.trim();
    state.secrets.providerKeys = state.secrets.providerKeys || {};
    if (key) state.secrets.providerKeys[prov] = key;
    else delete state.secrets.providerKeys[prov];
    persistConfig();
    return;
  }
}

function chatChange(e) {
  const target = e.target;
  if (!target || !target.getAttribute) return;
  if (target.hasAttribute('data-chat-file-input') || target.hasAttribute('data-chat-image-input')) {
    handleFiles(target.files);
    target.value = '';
  }
}

function chatKeydown(e) {
  const target = e.target;
  if (!target || !target.hasAttribute) return;
  if (e.key === 'Escape') {
    closeCtx();
    closeDds();
    return;
  }
  if (target.hasAttribute('data-chat-textarea')) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      sendMessage();
    }
  }
}

function chatPaste(e) {
  const target = e.target;
  if (!target || !target.hasAttribute || !target.hasAttribute('data-chat-textarea')) return;
  const items = (e.clipboardData && e.clipboardData.items) || [];
  const images = [];
  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    if (it.type && it.type.indexOf('image/') === 0 && it.getAsFile) {
      const f = it.getAsFile();
      if (f) images.push(f);
    }
  }
  if (!images.length) {
    // 文本过长自动生成 txt 附件
    const text = (e.clipboardData && e.clipboardData.getData('text/plain')) || '';
    if (text.length > 4000) {
      e.preventDefault();
      state.attachments.push({
        id: uid('a'), kind: 'file', name: 'pasted-' + Date.now() + '.txt', mime: 'text/plain',
        size: text.length, text,
      });
      rerender();
    }
    return;
  }
  e.preventDefault();
  images.forEach((f) => {
    readFileAsDataUrl(f, (dataUrl) => {
      state.attachments.push({ id: uid('a'), kind: 'image', name: f.name || 'pasted.png', mime: f.type, size: f.size, dataUrl });
      rerender();
    });
  });
}

/* 自定义滑块(替代原生 range) */
function chatPointerDown(e) {
  const sl = e.target.closest ? e.target.closest('[data-chat-slider]') : null;
  if (!sl) return;
  e.preventDefault();
  state.dragSlider = {
    param: sl.getAttribute('data-chat-slider'),
    min: parseFloat(sl.getAttribute('data-min')),
    max: parseFloat(sl.getAttribute('data-max')),
    step: parseFloat(sl.getAttribute('data-step')),
  };
  sliderFromEvent(sl, e);
}
function chatPointerMove(e) {
  if (!state.dragSlider) return;
  const sl = document.querySelector('[data-chat-slider="' + state.dragSlider.param + '"]');
  if (sl) sliderFromEvent(sl, e);
}
function chatPointerUp() {
  state.dragSlider = null;
}

/* 右键菜单(会话) */
function chatContextmenu(e) {
  const target = e.target;
  if (!target || !target.closest) return;
  const item = target.closest('[data-chat-open]');
  if (!item) return;
  e.preventDefault();
  openCtx(item.getAttribute('data-chat-open'), e.clientX, e.clientY);
}

export { chatInput, chatChange, chatKeydown, chatPaste, chatPointerDown, chatPointerMove, chatPointerUp, chatContextmenu };
