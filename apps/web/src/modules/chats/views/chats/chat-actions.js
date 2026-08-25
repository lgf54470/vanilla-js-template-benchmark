/**
 * chat-actions —— 交互动作：弹窗开关/保存、右键与消息动作、MCP 工具、
 * 模型拉取、自定义滑块、附件处理。
 *
 * 移植自参考项目 module.js 的「弹窗 / 上下文菜单」「事件节的动作函数」
 * 「自定义滑块 / 附件处理」节。
 */

import { state, uid, nowIso, L, api, toast, copyText,
  customProviders,
} from './chat-state.js';
import { rerender, rerenderRight, rerenderMain, focusComposer } from './chat-render.js';
import { findMsg, patchConv, setActiveParam, setActiveParamDeep, saveConversation, deleteConv, toggleConvFlag, persistConfig } from './chat-ops.js';
import { canSend } from './chat-render-main.js';
import { startAssistantStream } from './chat-stream.js';

/* ---------- 弹窗 ---------- */
export function openDialog(kind, payload) {
  state.dialog = Object.assign({ kind }, payload || {});
  rerender();
}
export function closeDialog() {
  state.dialog = null;
  rerender();
}
export function dlgField(name) {
  const el = document.querySelector('[data-chat-dialog] [data-dlg-field="' + name + '"]');
  return el ? el.value : '';
}

/* ---------- 上下文菜单 / 消息动作 ---------- */
export function openCtx(id, x, y) {
  // 防止菜单溢出视口
  x = Math.min(x, window.innerWidth - 200);
  y = Math.min(y, window.innerHeight - 260);
  state.ctx = { id, x, y };
  rerender();
}
export function closeCtx() {
  if (state.ctx) {
    state.ctx = null;
    rerender();
  }
}

export function handleCtxAction(act, id) {
  const conv = state.conversations.filter((c) => c.id === id)[0];
  if (!conv) return;
  if (act === 'fav' || act === 'unfav') toggleConvFlag(id, 'favorite');
  else if (act === 'pin' || act === 'unpin') toggleConvFlag(id, 'pinned');
  else if (act === 'archive' || act === 'unarchive') toggleConvFlag(id, 'archived');
  else if (act === 'rename') openDialog('rename', { id, name: conv.title });
  else if (act === 'move') openDialog('move', { id });
  else if (act === 'tag') openDialog('tagpick', { id });
  else if (act === 'delete') openDialog('confirm', {
    id,
    title: L('chats.confirmDelete', 'Confirm delete'),
    message: L('chats.deleteConfirmMsg', 'Delete this conversation?'),
    confirmLabel: L('chats.delete', 'Delete'),
  });
}

export function handleMsgAction(act, id) {
  const conv = state.conv;
  if (!conv) return;
  const hit = findMsg(conv, id);
  if (!hit) return;
  const m = hit.msg;
  if (act === 'copy') {
    let txt = m.content || '';
    if (m.toolCalls && m.toolCalls.length) {
      txt += '\n\n[工具调用]\n' + m.toolCalls.map((t) => '- ' + t.name).join('\n');
    }
    copyText(txt);
  } else if (act === 'edit') {
    if (m.role !== 'user') return;
    state.editing = { id: m.id };
    state.input = m.content || '';
    state.attachments = (m.attachments || []).slice();
    rerender();
    focusComposer();
  } else if (act === 'retry') {
    if (m.role !== 'assistant') return;
    conv.messages.splice(hit.index, 1);
    conv.updatedAt = nowIso();
    startAssistantStream(conv);
  } else if (act === 'good' || act === 'bad') {
    if (m.role !== 'assistant') return;
    const next = act === 'good' ? 1 : -1;
    m.rating = m.rating === next ? null : next;
    saveConversation(conv);
    rerender();
  }
}

/* ---------- MCP / 模型 ---------- */
export function toggleMcpEnabled(id) {
  const list = state.config.mcp || [];
  const s = list.filter((x) => x.id === id)[0];
  if (!s) return;
  s.enabled = !s.enabled;
  persistConfig();
  rerender();
}
export function toggleMcpTool(key) {
  const parts = key.split(':');
  const s = (state.config.mcp || []).filter((x) => x.id === parts[0])[0];
  if (!s || !s.enabled) return;
  const t = (s.tools || []).filter((x) => x.name === parts[1])[0];
  if (t) t.enabled = t.enabled === false;
  persistConfig();
  rerender();
}

export function fetchMcpTools(id) {
  const entry = (state.config.mcp || []).filter((s) => s.id === id)[0];
  if (!entry) return;
  state.mcpBusy = id;
  rerender();
  api()
    .fetchMcpTools({
      url: entry.url,
      protocol: entry.protocol,
      headers: entry.headers,
      apiKey: entry.apiKey,
      authHeader: entry.authHeader,
    })
    .then((data) => {
      const tools = (data && data.tools) || [];
      state.config.mcp = (state.config.mcp || []).map((s) => {
        if (s.id !== id) return s;
        return Object.assign({}, s, {
          tools: tools.map((tt) => {
            const old = (s.tools || []).filter((x) => x.name === tt.name)[0];
            return { name: tt.name, description: tt.description || '', enabled: old ? old.enabled !== false : true };
          }),
        });
      });
      state.mcpBusy = null;
      state.mcpOpen[id] = true;
      persistConfig();
      rerender();
      toast(L('chats.toolsFetched', '已获取工具') + ': ' + tools.length);
    })
    .catch((e) => {
      state.mcpBusy = null;
      rerender();
      toast(L('chats.toolsFetchFailed', '获取工具失败') + ': ' + ((e && e.message) || e), 'error');
    });
}

export function fetchModels(providerId) {
  state.models[providerId] = { loading: true };
  rerenderRight();
  if (!state.dialog) rerender(); // 更新输入框中的模型下拉
  api()
    .fetchModels(providerId)
    .then((data) => {
      state.models[providerId] = { loading: false, list: data.models || [] };
      // 若当前未选模型,自动选第一个
      if (!state.active.model && data.models && data.models.length) {
        setActiveParam('model', data.models[0]);
      }
      rerenderRight();
      rerender();
    })
    .catch((e) => {
      state.models[providerId] = { loading: false, list: state.models[providerId] ? state.models[providerId].list : [] };
      toast(L('chats.modelFetchFailed', 'Failed to fetch models') + ': ' + (e && e.message), 'error');
      rerenderRight();
    });
}

/* ---------- 弹窗保存 ---------- */
export function saveDialog() {
  const d = state.dialog;
  if (!d) return;
  if (d.kind === 'provider') {
    const name = dlgField('name').trim();
    const baseUrl = dlgField('baseUrl').trim();
    const apiKey = dlgField('apiKey').trim();
    const models = dlgField('models').split(',').map((s) => s.trim()).filter(Boolean);
    if (!name || !baseUrl) {
      toast('名称与 Base URL 必填', 'error');
      return;
    }
    const id = d.id || 'cust-' + name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    const exists = customProviders().filter((p) => p.id === id)[0];
    const entry = { id, name, baseUrl, kind: 'openai', models, multimodal: true };
    if (exists) {
      state.config.providers = state.config.providers.map((p) => (p.id === id ? entry : p));
    } else {
      state.config.providers.push(entry);
    }
    if (apiKey) {
      state.secrets.providerKeys = state.secrets.providerKeys || {};
      state.secrets.providerKeys[id] = apiKey;
    }
    setActiveParam('provider', id);
    persistConfig();
    toast(L('chats.saved', 'Saved'));
    closeDialog();
  } else if (d.kind === 'mcp') {
    const mn = dlgField('name').trim();
    const mu = dlgField('url').trim();
    if (!mu) {
      toast('URL 必填', 'error');
      return;
    }
    const mcpId = d.id || uid('mcp');
    const mcpKey = dlgField('apiKey').trim();
    const mcpAuthHdr = dlgField('authHeader').trim();
    let mcpSort = parseInt(dlgField('sort') || '0', 10);
    if (!isFinite(mcpSort)) mcpSort = 0;
    const mcpHdrs = {};
    document.querySelectorAll('[data-chat-dialog] .chat-hdr-row').forEach((r) => {
      const hk = r.querySelector('[data-dlg-hkey]');
      const hv = r.querySelector('[data-dlg-hval]');
      if (hk && hv && hk.value.trim()) mcpHdrs[hk.value.trim()] = hv.value;
    });
    const entryM = { id: mcpId, name: mn || mcpId, url: mu, protocol: d.protocol || 'https', enabled: d.enabled !== false, apiKey: mcpKey, authHeader: mcpAuthHdr, sort: mcpSort, headers: mcpHdrs, tools: d.tools || [] };
    const mExists = (state.config.mcp || []).filter((s) => s.id === mcpId)[0];
    if (mExists) {
      state.config.mcp = state.config.mcp.map((s) => (s.id === mcpId ? Object.assign({}, s, entryM, { tools: s.tools || [] }) : s));
    } else {
      state.config.mcp = (state.config.mcp || []).concat([entryM]);
    }
    persistConfig();
    toast(L('chats.saved', 'Saved'));
    closeDialog();
    // 异步拉取工具列表
    refreshMcpTools(mcpId, mu, d.protocol || 'https');
  } else if (d.kind === 'prompt') {
    const pn = dlgField('name').trim();
    const pc = dlgField('content').trim();
    if (!pn) {
      toast('名称必填', 'error');
      return;
    }
    const pid = d.id || uid('p');
    const pe = { id: pid, name: pn, content: pc, sort: 0 };
    const pExists = (state.config.prompts || []).filter((p) => p.id === pid)[0];
    if (pExists) state.config.prompts = state.config.prompts.map((p) => (p.id === pid ? pe : p));
    else state.config.prompts = (state.config.prompts || []).concat([pe]);
    persistConfig();
    toast(L('chats.saved', 'Saved'));
    closeDialog();
  } else if (d.kind === 'move') {
    patchConv(d.id, { groupId: d.groupId || '' });
    toast(L('chats.saved', 'Saved'));
    closeDialog();
  } else if (d.kind === 'tagpick') {
    // 标签选择在选择器内即时生效(onToggle),此处仅关闭
    closeDialog();
  } else if (d.kind === 'url') {
    const u = dlgField('url').trim();
    if (!u) return;
    if (d.urlKind === 'image') {
      state.attachments.push({ id: uid('a'), kind: 'image', name: u.slice(0, 40), url: u, mime: 'image/*', size: 0 });
    } else {
      state.attachments.push({ id: uid('a'), kind: 'file', name: u.slice(0, 40), url: u, mime: '', size: 0 });
    }
    closeDialog();
    rerender();
    focusComposer();
  } else if (d.kind === 'rename') {
    const rn = dlgField('name').trim();
    if (!rn) return;
    patchConv(d.id, { title: rn });
    toast(L('chats.saved', 'Saved'));
    closeDialog();
  } else if (d.kind === 'confirm') {
    closeDialog();
    deleteConv([d.id]);
  } else if (d.kind === 'model-input') {
    const mv = dlgField('model').trim();
    if (mv) setActiveParam('model', mv);
    closeDialog();
  }
}

export function refreshMcpTools(id, url, protocol) {
  // 后端没有独立 MCP 工具列表接口时,通过临时调用:这里使用本地 tools/list 代理
  // 为保持简单,直接重新加载配置(服务端已存 tools 由编辑时保留)
  // 真正的工具发现发生在流式调用时(服务端 MCP 客户端按需 listTools)
  toast('MCP 已保存(工具在发送消息时自动发现)');
}

/* ---------- 自定义滑块(替代原生 range) ---------- */
export function sliderFromEvent(sl, e) {
  const d = state.dragSlider;
  if (!d) return;
  const track = sl.querySelector('.chat-slider-track');
  if (!track) return;
  const rect = track.getBoundingClientRect();
  let ratio = (e.clientX - rect.left) / rect.width;
  ratio = Math.max(0, Math.min(1, ratio));
  let val = d.min + ratio * (d.max - d.min);
  val = Math.round(val / d.step) * d.step;
  val = Math.max(d.min, Math.min(d.max, val));
  sl.setAttribute('data-value', val);
  const pct = ((val - d.min) / (d.max - d.min)) * 100;
  const fill = sl.querySelector('.chat-slider-fill');
  const thumb = sl.querySelector('.chat-slider-thumb');
  if (fill) fill.style.width = pct + '%';
  if (thumb) thumb.style.left = pct + '%';
  setActiveParamDeep(d.param, val);
  const label = sl.closest('.chat-field');
  if (label) {
    const num = label.querySelector('.chat-field-val');
    if (num) num.textContent = d.param === 'temperature' || d.param === 'topP' ? Number(val).toFixed(2) : String(Math.round(val));
  }
}

/* ---------- 附件处理 ---------- */
export function handleFiles(files) {
  Array.prototype.forEach.call(files || [], (f) => {
    if (f.type && f.type.indexOf('image/') === 0) {
      readFileAsDataUrl(f, (dataUrl) => {
        state.attachments.push({ id: uid('a'), kind: 'image', name: f.name, mime: f.type, size: f.size, dataUrl });
        rerender();
      });
    } else if (f.type && (f.type.indexOf('text/') === 0 || /\.(txt|md|json|js|ts|css|html|xml|csv|py|log)$/i.test(f.name))) {
      const reader = new FileReader();
      reader.onload = () => {
        state.attachments.push({ id: uid('a'), kind: 'file', name: f.name, mime: f.type, size: f.size, text: String(reader.result || '') });
        rerender();
      };
      reader.readAsText(f);
    } else {
      state.attachments.push({ id: uid('a'), kind: 'file', name: f.name, mime: f.type || '', size: f.size, text: '' });
      rerender();
    }
  });
}
export function readFileAsDataUrl(f, cb) {
  const reader = new FileReader();
  reader.onload = () => cb(String(reader.result || ''));
  reader.readAsDataURL(f);
}

/* ---------- 输入框辅助 ---------- */
export function autoGrow(ta) {
  ta.style.height = 'auto';
  const lh = parseFloat(window.getComputedStyle(ta).lineHeight) || 22;
  const max = lh * 6;
  ta.style.height = Math.min(max, ta.scrollHeight) + 'px';
  ta.style.overflowY = ta.scrollHeight > max ? 'auto' : 'hidden';
}
export function updateSendBtn() {
  const btn = document.querySelector('[data-chat-send]');
  if (btn) btn.disabled = !canSend();
}

