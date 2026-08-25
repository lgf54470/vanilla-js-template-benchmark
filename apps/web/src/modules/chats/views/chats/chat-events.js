import { state, L, uid, copyText, parseMaxTokens, formatMaxTokens, customProviders, providerKey, providerModels, isMobileLayout } from './chat-state.js';
import { rerender, rerenderList, rerenderRight } from './chat-render.js';
import { ensureGroupTree, ensureTagTree } from './chat-components.js';
import { setActiveParam, setActiveParamDeep, newConversation, selectConversation, persistConfig } from './chat-ops.js';
import {
  openDialog, closeDialog, openCtx, closeCtx,
  handleCtxAction, handleMsgAction, toggleMcpEnabled, toggleMcpTool,
  fetchMcpTools, fetchModels, saveDialog,
  handleFiles, readFileAsDataUrl, autoGrow, updateSendBtn,
} from './chat-actions.js';
import { sendMessage, stopStream } from './chat-stream.js';
import { iconSvg as svg } from '../../../../shared/icons/index.js';
import { chatInput, chatChange, chatKeydown, chatPaste, chatPointerDown, chatPointerMove, chatPointerUp, chatContextmenu } from './chat-events-input.js';
import { closeDds, toggleDd } from './chat-dds.js';

/* ---------- 事件委托: click ---------- */
function chatClick(e) {
  const target = e.target;
  if (!target || !target.closest) return;

  // 下拉触发器
  const ddTrigger = target.closest('[data-chat-dd-trigger]');
  if (ddTrigger) {
    e.stopPropagation();
    toggleDd(ddTrigger);
    return;
  }

  // 上下文菜单动作
  const ctxItemEl = target.closest('[data-chat-ctx]');
  if (ctxItemEl) {
    const act = ctxItemEl.getAttribute('data-chat-ctx');
    const cid = state.ctx ? state.ctx.id : null;
    closeCtx();
    handleCtxAction(act, cid);
    return;
  }
  if (!target.closest('[data-chat-ctx]')) closeCtx();

  // 弹窗(点击遮罩本体=弹窗外区域才关闭;点击弹窗内部元素不关闭)
  const dlgBackdrop = target.closest('[data-chat-dlg-backdrop]');
  if (target.closest('[data-chat-dlg-close]') || (dlgBackdrop && !target.closest('[data-chat-dialog]'))) {
    closeDialog();
    return;
  }
  if (target.closest('[data-chat-dlg-save]')) {
    saveDialog();
    return;
  }
  if (target.closest('[data-dlg-protocol]')) {
    const pr = target.closest('[data-dlg-protocol]');
    state.dialog.protocol = pr.getAttribute('data-dlg-protocol');
    rerender();
    return;
  }
  if (target.closest('[data-dlg-enabled]')) {
    state.dialog.enabled = state.dialog.enabled === false;
    rerender();
    return;
  }
  if (target.closest('[data-dlg-add-hdr]')) {
    const hdrsWrap = document.querySelector('.chat-hdrs');
    if (hdrsWrap) {
      const hdrIdx = hdrsWrap.querySelectorAll('.chat-hdr-row').length;
      const hdrDiv = document.createElement('div');
      hdrDiv.className = 'chat-hdr-row';
      hdrDiv.innerHTML =
        '<input type="text" class="chat-input" data-dlg-hkey="' + hdrIdx + '" placeholder="Header 名">' +
        '<input type="text" class="chat-input" data-dlg-hval="' + hdrIdx + '" placeholder="值">' +
        '<button type="button" class="chat-composer-btn" data-dlg-del-hdr="' + hdrIdx + '" aria-label="remove">' + svg('x') + '</button>';
      hdrsWrap.insertBefore(hdrDiv, hdrsWrap.lastElementChild);
    }
    return;
  }
  if (target.closest('[data-dlg-del-hdr]')) {
    const hdrRow = target.closest('.chat-hdr-row');
    if (hdrRow && hdrRow.parentNode) hdrRow.parentNode.removeChild(hdrRow);
    return;
  }

  // 汉堡 / 抽屉
  if (target.closest('[data-chat-left-toggle]')) {
    state.leftOpen = !state.leftOpen;
    state.scrim = isMobileLayout() && (state.leftOpen || state.rightOpen);
    rerender();
    return;
  }
  if (target.closest('[data-chat-right-toggle]')) {
    state.rightOpen = !state.rightOpen;
    state.scrim = isMobileLayout() && (state.leftOpen || state.rightOpen);
    rerender();
    return;
  }
  if (target.closest('[data-chat-scrim]')) {
    state.leftOpen = false;
    state.rightOpen = false;
    state.scrim = false;
    rerender();
    return;
  }

  // 新对话 / 打开会话
  if (target.closest('[data-chat-new]')) {
    newConversation();
    return;
  }
  const open = target.closest('[data-chat-open]');
  if (open) {
    selectConversation(open.getAttribute('data-chat-open'));
    return;
  }
  const more = target.closest('[data-chat-conv-more]');
  if (more) {
    e.stopPropagation();
    openCtx(more.getAttribute('data-chat-conv-more'), e.clientX, e.clientY);
    return;
  }

  // 侧栏 tab / 过滤
  const st = target.closest('[data-chat-side-tab]');
  if (st) {
    state.sideTab = st.getAttribute('data-chat-side-tab');
    rerender();
    return;
  }
  const flt = target.closest('[data-chat-filter]');
  if (flt) {
    state.filter = flt.getAttribute('data-chat-filter');
    rerender();
    return;
  }

  // 右栏 tab
  const rt = target.closest('[data-chat-right-tab]');
  if (rt) {
    state.rightTab = rt.getAttribute('data-chat-right-tab');
    rerenderRight();
    return;
  }

  // 下拉选项
  const setProvider = target.closest('[data-chat-set-provider]');
  if (setProvider) {
    setActiveParam('provider', setProvider.getAttribute('data-chat-set-provider'));
    if (!state.active.model) {
      const pm = providerModels(state.active.provider);
      setActiveParam('model', pm && pm.length ? pm[0] : '');
    }
    closeDds();
    rerender();
    return;
  }
  const setModel = target.closest('[data-chat-set-model]');
  if (setModel) {
    setActiveParam('model', setModel.getAttribute('data-chat-set-model'));
    closeDds();
    rerender();
    return;
  }
  if (target.closest('[data-chat-input-model]')) {
    // 使用行内弹窗代替原生输入控件（AGENTS 禁用 alert/confirm/prompt）
    openDialog('model-input', { value: state.active.model });
    closeDds();
    return;
  }
  const setPrompt = target.closest('[data-chat-set-prompt]');
  if (setPrompt) {
    setActiveParam('promptId', setPrompt.getAttribute('data-chat-set-prompt'));
    closeDds();
    rerender();
    return;
  }
  const setWeb = target.closest('[data-chat-set-webprovider]');
  if (setWeb) {
    setActiveParam('webSearchProvider', setWeb.getAttribute('data-chat-set-webprovider'));
    setActiveParam('webSearch', true);
    closeDds();
    rerender();
    return;
  }
  const setMax = target.closest('[data-chat-set-maxtokens]');
  if (setMax) {
    setActiveParamDeep('maxTokens', parseInt(setMax.getAttribute('data-chat-set-maxtokens'), 10));
    closeDds();
    rerender();
    return;
  }
  const setThinking = target.closest('[data-chat-set-thinking]');
  if (setThinking) {
    setActiveParam('thinking', setThinking.getAttribute('data-chat-set-thinking'));
    closeDds();
    rerender();
    return;
  }
  const setDepth = target.closest('[data-chat-set-depth]');
  if (setDepth) {
    setActiveParam('thinking', setDepth.getAttribute('data-chat-set-depth'));
    closeDds();
    rerender();
    return;
  }

  // 开关
  const toggle = target.closest('[data-chat-toggle]');
  if (toggle) {
    const what = toggle.getAttribute('data-chat-toggle');
    if (what === 'mcp') setActiveParam('mcpEnabled', !state.active.mcpEnabled);
    else if (what === 'web') setActiveParam('webSearch', !state.active.webSearch);
    else if (what === 'thinking') setActiveParam('thinking', (state.active.thinking && state.active.thinking !== 'none') ? 'none' : 'medium');
    rerender();
    return;
  }

  // 获取模型
  if (target.closest('[data-chat-fetch-models]')) {
    fetchModels(state.active.provider);
    return;
  }

  // 消息动作
  const msgAct = target.closest('[data-chat-msg-act]');
  if (msgAct) {
    handleMsgAction(msgAct.getAttribute('data-chat-msg-act'), msgAct.getAttribute('data-msg-id'));
    return;
  }

  // 思维链 / 工具卡折叠
  const thinkT = target.closest('[data-chat-thinking-toggle]');
  if (thinkT) {
    const thRoot = thinkT.closest('[data-chat-thinking]');
    if (thRoot) {
      const thOpen = !thRoot.classList.contains('is-open');
      thRoot.classList.toggle('is-open');
      if (state.conv) {
        const thId = thinkT.getAttribute('data-chat-thinking-toggle');
        const thMsg = state.conv.messages.filter((m) => m.id === thId)[0];
        if (thMsg) thMsg.thinkingOpen = thOpen;
      }
    }
    return;
  }
  const toolT = target.closest('[data-chat-tool-toggle]');
  if (toolT) {
    const card = toolT.closest('[data-chat-tool-card]');
    if (card) {
      card.classList.toggle('is-open');
      const key = card.getAttribute('data-chat-tool-card');
      if (state.conv) {
        const parts = key.split(':');
        const mi = state.conv.messages.filter((m) => m.id === parts[0])[0];
        if (mi && mi.toolCalls && mi.toolCalls[+parts[1]]) mi.toolCalls[+parts[1]].open = !mi.toolCalls[+parts[1]].open;
      }
    }
    return;
  }

  // 代码复制
  const codeCopy = target.closest('[data-chat-code-copy]');
  if (codeCopy) {
    const pre = codeCopy.closest('pre');
    if (pre) copyText(pre.querySelector('code') ? pre.querySelector('code').textContent : '');
    return;
  }

  // 发送 / 停止
  if (target.closest('[data-chat-send]')) {
    sendMessage();
    return;
  }
  if (target.closest('[data-chat-stop]')) {
    stopStream();
    return;
  }

  // 附件
  const attach = target.closest('[data-chat-attach]');
  if (attach) {
    const aKind = attach.getAttribute('data-chat-attach');
    if (aKind === 'upload-image') {
      const ii = document.querySelector('[data-chat-image-input]');
      if (ii) ii.click();
    } else if (aKind === 'upload-file') {
      const fi = document.querySelector('[data-chat-file-input]');
      if (fi) fi.click();
    } else if (aKind === 'url-image') {
      openDialog('url', { urlKind: 'image' });
    } else if (aKind === 'url-file') {
      openDialog('url', { urlKind: 'file' });
    }
    closeDds();
    return;
  }
  const delAtt = target.closest('[data-chat-del-attach]');
  if (delAtt) {
    const idx = parseInt(delAtt.getAttribute('data-chat-del-attach'), 10);
    state.attachments.splice(idx, 1);
    rerender();
    return;
  }

  // MCP 开关 / 编辑 / 删除
  const mcpT = target.closest('[data-chat-mcp-toggle]');
  if (mcpT) {
    toggleMcpEnabled(mcpT.getAttribute('data-chat-mcp-toggle'));
    return;
  }
  const mcpTool = target.closest('[data-chat-mcp-tool-toggle]');
  if (mcpTool) {
    toggleMcpTool(mcpTool.getAttribute('data-chat-mcp-tool-toggle'));
    return;
  }
  const mcpFetch = target.closest('[data-chat-mcp-fetch]');
  if (mcpFetch) {
    fetchMcpTools(mcpFetch.getAttribute('data-chat-mcp-fetch'));
    return;
  }
  const mcpToolD = target.closest('[data-chat-mcp-tool-desc]');
  if (mcpToolD) {
    const mtKey = mcpToolD.getAttribute('data-chat-mcp-tool-desc');
    state.mcpToolOpen[mtKey] = state.mcpToolOpen[mtKey] ? false : true;
    rerender();
    return;
  }
  const mcpToolsT = target.closest('[data-chat-mcp-toggle-tools]');
  if (mcpToolsT) {
    const mtId = mcpToolsT.getAttribute('data-chat-mcp-toggle-tools');
    state.mcpOpen[mtId] = state.mcpOpen[mtId] === false ? true : false;
    rerender();
    return;
  }
  if (target.closest('[data-chat-add-mcp]')) {
    openDialog('mcp', { protocol: 'https', enabled: true });
    return;
  }
  const mcpEdit = target.closest('[data-chat-mcp-edit]');
  if (mcpEdit) {
    const me = (state.config.mcp || []).filter((s) => s.id === mcpEdit.getAttribute('data-chat-mcp-edit'))[0];
    if (me) openDialog('mcp', Object.assign({}, me));
    return;
  }
  const mcpDel = target.closest('[data-chat-mcp-del]');
  if (mcpDel) {
    const mdId = mcpDel.getAttribute('data-chat-mcp-del');
    state.config.mcp = (state.config.mcp || []).filter((s) => s.id !== mdId);
    persistConfig();
    rerender();
    return;
  }

  // 供应商 / 提示词 / 分组 / 标签
  if (target.closest('[data-chat-add-provider]')) {
    closeDds();
    openDialog('provider', {});
    return;
  }
  const provEdit = target.closest('[data-chat-provider-edit]');
  if (provEdit) {
    const pe = customProviders().filter((p) => p.id === provEdit.getAttribute('data-chat-provider-edit'))[0];
    if (pe) openDialog('provider', Object.assign({}, pe, { apiKey: providerKey(pe.id) }));
    return;
  }
  const provDel = target.closest('[data-chat-provider-del]');
  if (provDel) {
    const pdId = provDel.getAttribute('data-chat-provider-del');
    state.config.providers = (state.config.providers || []).filter((p) => p.id !== pdId);
    if (state.active.provider === pdId) setActiveParam('provider', 'opencode-go');
    persistConfig();
    rerender();
    return;
  }
  if (target.closest('[data-chat-add-prompt]')) {
    closeDds();
    openDialog('prompt', {});
    return;
  }
  const managePrompts = target.closest('[data-chat-manage-prompts]');
  if (managePrompts) {
    closeDds();
    openDialog('prompt-manage', {});
    return;
  }
  if (target.closest('[data-prompt-mgmt-new]')) {
    openDialog('prompt', {});
    return;
  }
  const pmEdit = target.closest('[data-prompt-mgmt-edit]');
  if (pmEdit) {
    const pme = (state.config.prompts || []).filter((p) => p.id === pmEdit.getAttribute('data-prompt-mgmt-edit'))[0];
    if (pme) openDialog('prompt', Object.assign({}, pme));
    return;
  }
  const pmDel = target.closest('[data-prompt-mgmt-del]');
  if (pmDel) {
    const pmdId = pmDel.getAttribute('data-prompt-mgmt-del');
    state.config.prompts = (state.config.prompts || []).filter((p) => p.id !== pmdId);
    if (state.active.promptId === pmdId) setActiveParam('promptId', '');
    persistConfig();
    toast(L('chats.deleted', 'Deleted'));
    openDialog('prompt-manage', {});
    return;
  }
  const promptEdit = target.closest('[data-chat-prompt-edit]');
  if (promptEdit) {
    const pr = (state.config.prompts || []).filter((p) => p.id === promptEdit.getAttribute('data-chat-prompt-edit'))[0];
    if (pr) openDialog('prompt', Object.assign({}, pr));
    return;
  }
  const promptDel = target.closest('[data-chat-prompt-del]');
  if (promptDel) {
    const prId = promptDel.getAttribute('data-chat-prompt-del');
    state.config.prompts = (state.config.prompts || []).filter((p) => p.id !== prId);
    if (state.active.promptId === prId) setActiveParam('promptId', '');
    persistConfig();
    rerender();
    return;
  }
  if (target.closest('[data-chat-group-add]')) {
    ensureGroupTree().createDialog('');
    return;
  }
  if (target.closest('[data-chat-tag-add]')) {
    ensureTagTree().openCreateDialog(target.closest('[data-chat-tag-add]'));
    return;
  }
  if (target.closest('[data-chat-group-expand]')) {
    ensureGroupTree().expandAll();
    rerenderList();
    return;
  }
  if (target.closest('[data-chat-group-collapse]')) {
    ensureGroupTree().collapseAll();
    rerenderList();
    return;
  }
  if (target.closest('[data-chat-grouppick]')) {
    const gpEl = target.closest('[data-chat-grouppick]');
    state.dialog.groupId = gpEl.getAttribute('data-chat-grouppick') || '';
    rerender();
    return;
  }

  // 点击外部关闭下拉与上下文菜单
  closeDds();
}

export { chatClick };
export { chatInput, chatChange, chatKeydown, chatPaste, chatPointerDown, chatPointerMove, chatPointerUp, chatContextmenu } from './chat-events-input.js';
