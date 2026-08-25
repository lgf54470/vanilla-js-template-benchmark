/**
 * chat-stream —— 消息组装 / 发送 / 流式补全。
 *
 * 移植自参考项目 module.js 的「流式对话」节（含消息组装/发送的权威实现）：
 * - apiMessages：多轮消息 → 请求体（文件文本内联、图片转 image_url、回传
 *   assistant tool_calls 与 tool 结果保证工具调用上下文完整）；
 * - startAssistantStream：POST /api/chat/stream（经 chat-api rawFetch，
 *   显式携带会话令牌与 AbortSignal），逐行解析 SSE data 事件；
 * - 流式渲染：markdown 40ms 节流、思维链动态插入、工具卡实时更新。
 */

import { state, uid, nowIso, L, api, getSession } from './chat-state.js';
import { rerender, scrollMsgsToBottom, rerenderMain } from './chat-render.js';
import { md } from './chat-md.js';
import { saveConversation } from './chat-ops.js';
import { thinkingBlockHtml, toolCardHtml, canSend } from './chat-render-main.js';

/* ---------- 消息组装 / 发送(权威实现) ---------- */
export function apiMessages(conv) {
  const out = [];
  (conv.messages || []).forEach((m) => {
    if (m.role === 'user') {
      let text = m.content || '';
      const atts = m.attachments || [];
      const fileTexts = [];
      atts.forEach((a) => {
        if (a.kind === 'file' && a.text) fileTexts.push('【文件 ' + (a.name || '') + '】\n' + a.text);
        else if (a.kind === 'file' && a.url) fileTexts.push('【文件链接】' + a.url);
      });
      if (fileTexts.length) text = (text ? text + '\n\n' : '') + fileTexts.join('\n\n');
      const images = atts.filter((a) => a.kind === 'image' && (a.dataUrl || a.url));
      if (images.length) {
        const parts = [{ type: 'text', text }];
        images.forEach((a) => parts.push({ type: 'image_url', image_url: { url: a.dataUrl || a.url } }));
        out.push({ role: 'user', content: parts });
      } else {
        out.push({ role: 'user', content: text });
      }
    } else if (m.role === 'assistant') {
      if (m.streaming) return; // 跳过进行中的空占位
      const toolCalls = (m.toolCalls || []).filter((t) => t.name);
      const amsg = { role: 'assistant', content: m.content || '' };
      if (toolCalls.length) {
        amsg.tool_calls = toolCalls.map((t) => ({
          id: t.id || uid('call'),
          type: 'function',
          function: { name: t.name, arguments: typeof t.args === 'string' ? t.args : JSON.stringify(t.args || {}) },
        }));
        amsg.content = m.content || null;
      }
      out.push(amsg);
      toolCalls.forEach((t) => {
        if (t.output != null && t.output !== '') {
          out.push({
            role: 'tool',
            tool_call_id: t.id || uid('call'),
            content: typeof t.output === 'string' ? t.output : JSON.stringify(t.output),
          });
        }
      });
    }
  });
  return out;
}

export function sendMessage() {
  if (!canSend()) return;
  const text = state.input;
  const atts = state.attachments.slice();
  const editing = state.editing;
  state.input = '';
  state.attachments = [];
  state.editing = null;

  let conv = state.conv;
  if (!conv) {
    conv = {
      id: uid('conv'),
      title: text.slice(0, 40) || '新对话',
      groupId: state.groupFilter || '',
      tagIds: state.tagFilter ? [state.tagFilter] : [],
      favorite: false, pinned: false, archived: false,
      provider: state.active.provider, model: state.active.model,
      promptId: state.active.promptId, params: Object.assign({}, state.active.params),
      messages: [], createdAt: nowIso(), updatedAt: nowIso(),
    };
    state.conv = conv;
    state.selectedId = conv.id;
    state.conversations.unshift({
      id: conv.id, title: conv.title, groupId: conv.groupId, tagIds: conv.tagIds,
      favorite: false, pinned: false, archived: false, preview: text.slice(0, 80),
      messageCount: 0, provider: conv.provider, model: conv.model, createdAt: conv.createdAt, updatedAt: conv.updatedAt,
    });
  }
  if (editing && editing.id) {
    // 编辑:替换原用户消息并截断其后所有内容,再触发新响应
    let idx = -1;
    for (let i = 0; i < conv.messages.length; i++) {
      if (conv.messages[i].id === editing.id) { idx = i; break; }
    }
    if (idx !== -1) {
      conv.messages[idx].content = text;
      conv.messages[idx].attachments = atts;
      conv.messages[idx].updatedAt = nowIso();
      conv.messages = conv.messages.slice(0, idx + 1);
    } else {
      conv.messages.push({ id: uid('m'), role: 'user', content: text, attachments: atts, createdAt: nowIso() });
    }
  } else {
    conv.messages.push({ id: uid('m'), role: 'user', content: text, attachments: atts, createdAt: nowIso() });
  }
  conv.updatedAt = nowIso();
  conv.title = conv.title || text.slice(0, 40);
  startAssistantStream(conv);
}

export function startAssistantStream(conv) {
  const asst = { id: uid('m'), role: 'assistant', content: '', thinking: '', toolCalls: [], createdAt: nowIso(), streaming: true };
  conv.messages.push(asst);
  state.streaming = true;
  state.streamConvId = conv.id;
  state.abortCtrl = new AbortController();
  rerender();
  scrollMsgsToBottom();
  const payload = {
    providerId: state.active.provider,
    model: state.active.model,
    promptId: state.active.promptId,
    params: state.active.params,
    thinking: state.active.thinking,
    webSearch: state.active.webSearch,
    webSearchProvider: state.active.webSearchProvider,
    mcpEnabled: state.active.mcpEnabled,
    messages: apiMessages(conv),
  };
  const token = getSession() ? getSession().token : '';
  api()
    .stream(payload, { token, signal: state.abortCtrl.signal })
    .then((res) => {
      if (!res.ok) {
        return res.text().then((txt) => {
          let msg = txt;
          try {
            const j = JSON.parse(txt);
            msg = j.message || j.error || txt;
          } catch (e) {}
          throw new Error(msg || 'HTTP ' + res.status);
        });
      }
      return res.body.getReader();
    })
    .then((reader) => {
      const decoder = new TextDecoder();
      let buf = '';
      function pump() {
        return reader.read().then((r) => {
          if (r.done) {
            finalizeStream(conv, asst);
            return;
          }
          buf += decoder.decode(r.value, { stream: true });
          let idx;
          while ((idx = buf.indexOf('\n\n')) !== -1) {
            const raw = buf.slice(0, idx);
            buf = buf.slice(idx + 2);
            const data = raw
              .split('\n')
              .filter((l) => l.indexOf('data:') === 0)
              .map((l) => l.slice(5).trim())
              .join('');
            if (!data) continue;
            let ev;
            try { ev = JSON.parse(data); } catch (e) { continue; }
            handleStreamEvent(ev, conv, asst);
          }
          return pump();
        });
      }
      return pump();
    })
    .catch((e) => {
      if (e && e.name === 'AbortError') {
        asst.content = asst.content || '';
        finalizeStream(conv, asst, true);
        return;
      }
      asst.error = (e && e.message) || String(e);
      finalizeStream(conv, asst);
    });
}

function handleStreamEvent(ev, conv, asst) {
  if (ev.type === 'delta') {
    asst.content = (asst.content || '') + ev.text;
    scheduleMdRender(asst.id, asst.content);
  } else if (ev.type === 'thinking') {
    asst.thinking = (asst.thinking || '') + ev.text;
    updateThinking(asst.id, asst.thinking);
  } else if (ev.type === 'tool_start') {
    const tc = { id: ev.id, name: ev.name, args: {}, output: '', status: 'pending' };
    asst.toolCalls.push(tc);
    appendToolCard(asst.id, asst.toolCalls.length - 1, tc);
  } else if (ev.type === 'tool_arg') {
    // 参数实时追加(可忽略,args 在 tool_end 补齐)
  } else if (ev.type === 'tool_end') {
    const t2 = asst.toolCalls.filter((x) => x.id === ev.id)[0];
    if (t2) {
      t2.name = ev.name || t2.name;
      t2.args = ev.args || {};
      updateToolCard(asst.id, t2);
    }
  } else if (ev.type === 'tool_result') {
    const t3 = asst.toolCalls.filter((x) => x.id === ev.id)[0];
    if (t3) {
      t3.status = ev.ok ? 'ok' : 'err';
      t3.output = ev.output != null ? ev.output : ev.error;
      updateToolCard(asst.id, t3);
    }
  } else if (ev.type === 'error') {
    asst.error = ev.message;
  }
  scrollMsgsToBottom();
}

function finalizeStream(conv, asst, aborted) {
  asst.streaming = false;
  delete asst.streaming;
  if (aborted && !asst.content && !asst.thinking) {
    asst.content = '已停止。';
  }
  if (!asst.content && !asst.thinking && !asst.toolCalls.length && !asst.error) {
    asst.error = asst.error || '无响应内容';
  }
  conv.updatedAt = nowIso();
  state.streaming = false;
  state.streamConvId = null;
  if (state.abortCtrl) {
    try { state.abortCtrl = null; } catch (e) {}
  }
  saveConversation(conv);
  rerender();
  scrollMsgsToBottom();
}

function scheduleMdRender(msgId, text) {
  const el = document.querySelector('[data-msg-id="' + msgId + '"] [data-chat-md]');
  if (!el) return;
  el._pendingText = text;
  if (el._timer) return;
  const now = Date.now();
  if (now - (el._last || 0) < 40) {
    el._timer = setTimeout(() => {
      el._timer = null;
      doMdRender(el);
    }, 40);
  } else {
    doMdRender(el);
  }
}
function doMdRender(el) {
  el._last = Date.now();
  el.innerHTML = md(el._pendingText || '') + '<span class="chat-caret"></span>';
}
function updateThinking(msgId, text) {
  const root = document.querySelector('[data-msg-id="' + msgId + '"]');
  if (!root) return;
  let block = root.querySelector('[data-chat-thinking]');
  if (!block) {
    // 思维链块动态插入到气泡之前
    const bubble = root.querySelector('.chat-bubble');
    const tmp = document.createElement('div');
    tmp.innerHTML = thinkingBlockHtml(msgId, text, true);
    bubble.parentNode.insertBefore(tmp.firstChild, bubble);
  } else {
    block.classList.add('is-open');
    const body = block.querySelector('.chat-thinking-body');
    if (body) body.textContent = text;
  }
}
function appendToolCard(msgId, index, tc) {
  const root = document.querySelector('[data-msg-id="' + msgId + '"]');
  if (!root) return;
  let tools = root.querySelector('.chat-tools');
  if (!tools) {
    const bubble = root.querySelector('.chat-bubble');
    const tmp = document.createElement('div');
    tmp.innerHTML = '<div class="chat-tools"></div>';
    tools = tmp.firstChild;
    bubble.parentNode.insertBefore(tools, bubble);
  }
  const card = document.createElement('div');
  card.innerHTML = toolCardHtml(msgId, index, tc);
  tools.appendChild(card.firstChild);
}
function updateToolCard(msgId, tc) {
  const root = document.querySelector('[data-msg-id="' + msgId + '"]');
  if (!root) return;
  const cards = root.querySelectorAll('[data-chat-tool-card]');
  for (let i = 0; i < cards.length; i++) {
    const card = cards[i];
    const nameEl = card.querySelector('.chat-tool-name');
    if (nameEl && nameEl.textContent === tc.name) {
      card.innerHTML = toolCardHtml(msgId, i, tc);
      return;
    }
  }
  // 名字可能尚未匹配到(工具名空)→ 重绘整块
  rerenderMain();
}

export function stopStream() {
  if (state.abortCtrl) {
    try { state.abortCtrl.abort(); } catch (e) {}
  }
}

