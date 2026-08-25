/**
 * chat-render-main —— 中栏（聊天界面）HTML 构建。
 *
 * 移植自参考项目 module.js 的「主栏 / 输入框」节：头部(汉堡/标题/停止/参数)、
 * 消息流（用户气泡 / 助手气泡 + 思维链 + 工具卡）、Claude.ai 风输入框
 * （供应商/模型下拉、思考深度、MCP、图片/文件/联网、发送）。
 */

import { md } from './chat-md.js';
import {
  state, esc, escAttr, icon, L, fmtTime, fmtBytes, prettyJson,
  defaults, providerById, providerModels, providerKey, builtinProviders, customProviders,
} from './chat-state.js';

/* ---------- 主栏 ---------- */
export function mainHtml() {
  return (
    '<section class="chat-main" data-chat-main>' +
    mainHeadHtml() +
    '<div class="chat-msgs" data-chat-msgs><div class="chat-msgs-inner">' + msgsHtml() + '</div></div>' +
    composerHtml() +
    '</section>'
  );
}

function mainHeadHtml() {
  const conv = state.conv;
  return (
    '<div class="chat-main-head">' +
    '<button type="button" class="chat-hamburger" data-chat-left-toggle data-tip="' + L('chats.toggleSidebar', 'Toggle sidebar') + '" aria-label="菜单">' + icon('menu') + '</button>' +
    '<button type="button" class="chat-main-title" data-chat-left-toggle data-tip="' + L('chats.toggleSidebar', 'Toggle sidebar') + '">' +
    '<span class="chat-main-name">' + esc(conv ? conv.title : L('chats.title', 'AI Chat')) + '</span>' +
    '<span class="chat-main-model">' +
    (state.active ? esc((providerById(state.active.provider) || {}).name || state.active.provider) : '') +
    (state.active && state.active.model ? '<span class="opacity-70">· ' + esc(state.active.model) + '</span>' : '') +
    (state.streaming ? '<span class="opacity-70">· 生成中…</span>' : '') +
    '</span>' +
    '</button>' +
    '<div class="chat-head-actions">' +
    (state.streaming
      ? '<button type="button" class="chat-composer-btn" data-chat-stop>' + icon('square', 'size-3') + '停止</button>'
      : '') +
    '<button type="button" class="chat-composer-btn' + (state.rightOpen ? ' is-on' : '') + '" data-chat-right-toggle data-tip="' + L('chats.parameters', 'Parameters') + '">' + icon('sliders-horizontal') + '</button>' +
    '</div>' +
    '</div>'
  );
}

function msgsHtml() {
  const conv = state.conv;
  if (!conv || !conv.messages.length) {
    return (
      '<div class="chat-empty">' +
      '<div class="chat-empty-icon">' + icon('sparkles', 'size-6') + '</div>' +
      '<h1>' + L('chats.emptyTitle', 'Start a new conversation') + '</h1>' +
      '<p>' + L('chats.emptyDesc', 'Pick a conversation, or just ask below.') + '</p>' +
      '</div>'
    );
  }
  return conv.messages.map(messageHtml).join('');
}

function messageHtml(m) {
  if (m.role === 'user') return userMessageHtml(m);
  return assistantMessageHtml(m);
}

function attachmentHtml(a) {
  if (a.kind === 'image') {
    const src = a.dataUrl || a.url || '';
    return src ? '<img class="chat-attach-img" src="' + escAttr(src) + '" alt="">' : '';
  }
  return (
    '<span class="chat-attach-file">' + icon('file-text') + '<span>' + esc(a.name || 'file') + '</span>' +
    (a.size ? '<span class="opacity-60">(' + fmtBytes(a.size) + ')</span>' : '') + '</span>'
  );
}

function userMessageHtml(m) {
  return (
    '<div class="chat-msg-row is-user" data-msg-id="' + escAttr(m.id) + '">' +
    '<div class="chat-avatar">U</div>' +
    '<div class="chat-msg-body">' +
    ((m.attachments && m.attachments.length) ? '<div class="chat-attach-row">' + m.attachments.map(attachmentHtml).join('') + '</div>' : '') +
    '<div class="chat-bubble chat-bubble-user chat-md">' + md(m.content || '') + '</div>' +
    '<div class="chat-msg-actions">' +
    msgAction('copy', 'chats.copy', 'Copy', m.id) +
    msgAction('edit', 'chats.edit', 'Edit', m.id) +
    '</div>' +
    '<div class="chat-msg-time">' + fmtTime(m.createdAt) + '</div>' +
    '</div>' +
    '</div>'
  );
}

function assistantMessageHtml(m) {
  const thinking = m.thinking || '';
  const toolCalls = m.toolCalls || [];
  const isStreaming = state.streaming && m.streaming;
  const rating = m.rating;
  const act = state.active || {};
  const thinkEnabled = !!(act.thinking && act.thinking !== 'none');
  const thinkOpen = thinkEnabled && m.thinkingOpen !== false;
  return (
    '<div class="chat-msg-row is-assistant" data-msg-id="' + escAttr(m.id) + '">' +
    '<div class="chat-avatar">AI</div>' +
    '<div class="chat-msg-body">' +
    (thinking ? thinkingBlockHtml(m.id, thinking, thinkOpen) : '') +
    (toolCalls.length ? toolCallsHtml(m.id, toolCalls) : '') +
    '<div class="chat-bubble chat-bubble-assistant' + (isStreaming ? ' is-streaming' : '') + '">' +
    '<div class="chat-md" data-chat-md>' + (m.content ? md(m.content) : (isStreaming ? '<span class="chat-caret"></span>' : '')) + '</div>' +
    (m.error ? '<div style="margin-top:0.375rem;color:var(--destructive);font-size:0.8125rem">' + esc(m.error) + '</div>' : '') +
    '</div>' +
    '<div class="chat-msg-actions">' +
    msgAction('copy', 'chats.copy', 'Copy', m.id) +
    msgAction('retry', 'chats.retry', 'Retry', m.id) +
    msgAction('good', 'chats.good', 'Good response', m.id, rating === 1) +
    msgAction('bad', 'chats.bad', 'Bad response', m.id, rating === -1) +
    '</div>' +
    '<div class="chat-msg-time">' + fmtTime(m.createdAt) + '</div>' +
    '</div>' +
    '</div>'
  );
}

function msgAction(act, labelKey, fallback, msgId, isOn) {
  let cls = 'chat-msg-act';
  if (act === 'good' && isOn) cls += ' is-on';
  if (act === 'bad' && isOn) cls += ' is-bad';
  const ic = act === 'copy' ? 'copy' : act === 'edit' ? 'pencil' : act === 'retry' ? 'refresh-cw' : act === 'good' ? 'thumbs-up' : 'thumbs-down';
  return (
    '<button type="button" class="' + cls + '" data-chat-msg-act="' + act + '" data-msg-id="' + escAttr(msgId) + '" data-tip="' + L(labelKey, fallback) + '" aria-label="' + L(labelKey, fallback) + '">' + icon(ic) + '</button>'
  );
}

function thinkingBlockHtml(msgId, text, open) {
  return (
    '<div class="chat-thinking' + (open ? ' is-open' : '') + '" data-chat-thinking="' + escAttr(msgId) + '">' +
    '<button type="button" class="chat-thinking-head" data-chat-thinking-toggle="' + escAttr(msgId) + '">' + icon('brain', 'size-3') + L('chats.thinkingLabel', 'Thinking') +
    '<span class="chat-chev">' + icon('chevron-down') + '</span></button>' +
    '<div class="chat-thinking-body">' + esc(text) + '</div>' +
    '</div>'
  );
}

function toolCallsHtml(msgId, calls) {
  return (
    '<div class="chat-tools">' +
    calls.map((tc, i) => toolCardHtml(msgId, i, tc)).join('') +
    '</div>'
  );
}
function toolCardHtml(msgId, i, tc) {
  const status = tc.status || 'pending'; // pending / ok / err
  const statusIcon =
    status === 'ok' ? icon('circle-check', '') : status === 'err' ? icon('circle-x', '') : icon('loader-circle', '');
  return (
    '<div class="chat-tool-card' + (tc.open ? ' is-open' : '') + '" data-chat-tool-card="' + escAttr(msgId) + ':' + i + '">' +
    '<button type="button" class="chat-tool-head" data-chat-tool-toggle="' + escAttr(msgId) + ':' + i + '">' +
    '<span class="chat-tool-status is-' + status + '">' + statusIcon + '</span>' +
    '<span class="chat-tool-name">' + esc(tc.name || 'tool') + '</span>' +
    '<span class="chat-chev">' + icon('chevron-down') + '</span>' +
    '</button>' +
    '<div class="chat-tool-body">' +
    '<div class="chat-tool-label">Args</div><pre class="chat-tool-pre">' + esc(prettyJson(tc.args)) + '</pre>' +
    '<div class="chat-tool-label">Result</div><pre class="chat-tool-pre">' + esc(prettyJson(tc.output)) + '</pre>' +
    '</div>' +
    '</div>'
  );
}

/* ---------- 输入框(Claude.ai 风格) ---------- */
function composerHtml() {
  const active = state.active || defaults();
  const provider = providerById(active.provider);
  const models = providerModels(active.provider);
  return (
    '<div class="chat-composer-wrap">' +
    '<div class="chat-composer" data-chat-composer>' +
    (state.attachments.length ? '<div class="chat-composer-attach">' + state.attachments.map(composerAttachmentHtml).join('') + '</div>' : '') +
    '<textarea class="chat-composer-textarea" data-chat-textarea rows="1" placeholder="' + L('chats.typeMessage', 'Type a message…') + '">' + esc(state.input) + '</textarea>' +
    '<div class="chat-composer-bar">' +
    '<div class="chat-composer-left">' +
    composerDd('provider', provider ? esc(provider.name) : L('chats.selectProvider', 'Provider'), composerProviderMenu(active)) +
    composerDd('model', active.model ? esc(active.model) : L('chats.selectModel', 'Model'), composerModelMenu(active, models)) +
    thinkingDepthHtml(active) +
    '<button type="button" class="chat-composer-btn' + (thinkingOn(active) ? ' is-on' : '') + '" data-chat-toggle="thinking" data-tip="' + L('chats.thinkingLabel', 'Thinking') + '">' + icon('brain') + '</button>' +
    mcpComposerHtml(active) +
    '</div>' +
    '<div class="chat-composer-right">' +
    imageAttachHtml() +
    fileAttachHtml() +
    webComposerHtml(active) +
    '<button type="button" class="chat-send-btn" data-chat-send ' + (canSend() ? '' : 'disabled') + ' aria-label="' + L('chats.send', 'Send') + '">' +
    (state.streaming ? icon('loader-circle', 'size-4') : icon('arrow-up', 'size-4')) +
    '</button>' +
    '</div>' +
    '</div>' +
    '</div>' +
    '<input type="file" hidden accept="image/*" data-chat-image-input>' +
    '<input type="file" hidden multiple data-chat-file-input>' +
    '</div>'
  );
}

function composerAttachmentHtml(a, idx) {
  const inner =
    a.kind === 'image' && (a.dataUrl || a.url)
      ? '<img src="' + escAttr(a.dataUrl || a.url) + '" alt="">'
      : icon('file-text');
  return (
    '<span class="chat-attach-chip">' + inner + '<span>' + esc(a.name || '') + '</span>' +
    '<button type="button" class="chat-attach-x" data-chat-del-attach="' + idx + '" aria-label="remove">' + icon('x') + '</button>' +
    '</span>'
  );
}

function thinkingOn(active) {
  return !!(active.thinking && active.thinking !== 'none');
}

const THINK_LEVELS = ['low', 'medium', 'high', 'max'];
function thinkLevelLabel(level) {
  const map = { low: '低', medium: '中', high: '高', max: '最高' };
  const en = { low: 'Low', medium: 'Medium', high: 'High', max: 'Max' };
  return map[level] || en[level] || level;
}
function thinkingDepthHtml(active) {
  if (!thinkingOn(active)) return '';
  const cur = active.thinking || 'medium';
  const items = THINK_LEVELS.map((lv) => ddItem('depth', lv, thinkLevelLabel(lv), lv === cur)).join('');
  return composerDd('depth', thinkLevelLabel(cur), items);
}

function composerDd(kind, label, menuHtml) {
  return (
    '<div class="chat-dd">' +
    '<button type="button" class="chat-composer-btn" data-chat-dd-trigger="' + kind + '" data-tip="' + escAttr(label) + '">' +
    '<span class="chat-btn-value">' + label + '</span>' + icon('chevron-down', 'size-3') +
    '</button>' +
    '<div class="chat-dd-menu" data-chat-dd-menu="' + kind + '">' + menuHtml + '</div>' +
    '</div>'
  );
}

function composerProviderMenu(active) {
  return (
    '<div class="chat-dd-label">内置供应商</div>' +
    builtinProviders().map((pr) => ddItem('provider', pr.id, pr.name, active.provider === pr.id)).join('') +
    (customProviders().length
      ? '<div class="chat-dd-label">自定义</div>' + customProviders().map((pr) => ddItem('provider', pr.id, pr.name, active.provider === pr.id)).join('')
      : '')
  );
}

function composerModelMenu(active, models) {
  return (
    '<button type="button" class="chat-dd-item" data-chat-input-model><span style="color:var(--muted-foreground)">手动输入模型名…</span></button>' +
    (models.length
      ? models.map((m) => ddItem('model', m, m, active.model === m)).join('')
      : '<div class="chat-dd-label">' + L('chats.modelHint', '在右侧参数面板点「获取模型」') + '</div>')
  );
}

function mcpComposerHtml(active) {
  const mcp = (state.config && state.config.mcp) || [];
  return (
    '<div class="chat-dd">' +
    '<button type="button" class="chat-composer-btn' + (active.mcpEnabled ? ' is-on' : '') + '" data-chat-dd-trigger="mcp" data-tip="' + L('chats.mcp', 'MCP tools') + '">' + icon('plug-zap') + '</button>' +
    '<div class="chat-dd-menu" data-chat-dd-menu="mcp" style="min-width:16rem;max-width:20rem">' +
    '<div class="chat-dd-label">' + L('chats.mcp', 'MCP tools') + '</div>' +
    '<button type="button" class="chat-dd-item" data-chat-toggle="mcp"><span>' + L('chats.mcpEnabled', 'Enable MCP') + '</span>' + (active.mcpEnabled ? '<span class="chat-dd-check">' + icon('check') + '</span>' : '') + '</button>' +
    (mcp.length ? mcp.map(mcpComposerServerHtml).join('') : '<div class="chat-dd-label">' + L('chats.noMcp', '暂无 MCP,请在设置中添加') + '</div>') +
    '</div>' +
    '</div>'
  );
}

function mcpComposerServerHtml(s) {
  return (
    '<div class="chat-mcp-pop">' +
    '<div class="chat-mcp-pop-server">' +
    '<span class="chat-switch' + (s.enabled ? ' is-on' : '') + '" data-chat-mcp-toggle="' + escAttr(s.id) + '"></span>' +
    '<span class="chat-mcp-pop-name">' + esc(s.name || s.id) + '</span>' +
    '<span class="chat-mcp-badge">' + esc(s.protocol === 'sse' ? 'sse' : 'http') + '</span>' +
    '</div>' +
    ((s.tools && s.tools.length)
      ? s.tools.map((t) => {
          const disabled = !s.enabled;
          return (
            '<div class="chat-mcp-pop-tool' + (disabled ? ' is-disabled' : '') + '">' +
            '<span class="chat-switch' + (t.enabled && !disabled ? ' is-on' : '') + '" data-chat-mcp-tool-toggle="' + escAttr(s.id) + ':' + escAttr(t.name) + '"></span>' +
            '<span class="chat-mcp-pop-toolname">' + esc(t.name || 'tool') + '</span>' +
            '</div>'
          );
        }).join('')
      : '<div class="chat-mcp-pop-tool is-empty">' + (s.enabled ? '发送时自动发现工具' : '未启用') + '</div>') +
    '</div>'
  );
}

function imageAttachHtml() {
  return (
    '<div class="chat-dd">' +
    '<button type="button" class="chat-composer-btn" data-chat-dd-trigger="image" data-tip="' + L('chats.insertImage', 'Insert image') + '">' + icon('image') + '</button>' +
    '<div class="chat-dd-menu" data-chat-dd-menu="image" style="min-width:12rem">' +
    '<button type="button" class="chat-dd-item" data-chat-attach="upload-image">' + icon('upload') + '<span>上传本地图片</span></button>' +
    '<button type="button" class="chat-dd-item" data-chat-attach="url-image">' + icon('link') + '<span>远程图片 URL</span></button>' +
    '</div>' +
    '</div>'
  );
}

function fileAttachHtml() {
  return (
    '<div class="chat-dd">' +
    '<button type="button" class="chat-composer-btn" data-chat-dd-trigger="file" data-tip="' + L('chats.insertFile', 'Insert file') + '">' + icon('paperclip') + '</button>' +
    '<div class="chat-dd-menu" data-chat-dd-menu="file" style="min-width:12rem">' +
    '<button type="button" class="chat-dd-item" data-chat-attach="upload-file">' + icon('upload') + '<span>上传本地文件</span></button>' +
    '<button type="button" class="chat-dd-item" data-chat-attach="url-file">' + icon('link') + '<span>远程文件 URL</span></button>' +
    '</div>' +
    '</div>'
  );
}

function webComposerHtml(active) {
  return (
    '<div class="chat-dd">' +
    '<button type="button" class="chat-composer-btn' + (active.webSearch ? ' is-on' : '') + '" data-chat-dd-trigger="web" data-tip="' + L('chats.webSearch', 'Web search') + '">' + icon('globe') + '</button>' +
    '<div class="chat-dd-menu" data-chat-dd-menu="web" style="min-width:13rem">' +
    '<div class="chat-dd-label">' + L('chats.searchProvider', 'Search provider') + '</div>' +
    '<button type="button" class="chat-dd-item" data-chat-toggle="web"><span>' + L('chats.webSearch', 'Enable web search') + '</span>' + (active.webSearch ? '<span class="chat-dd-check">' + icon('check') + '</span>' : '') + '</button>' +
    ['duckduckgo', 'serper', 'tavily', 'bing', 'google'].map((sp) =>
      '<button type="button" class="chat-dd-item' + (active.webSearchProvider === sp ? ' is-active' : '') + '" data-chat-set-webprovider="' + sp + '">' +
      '<span>' + esc(sp) + '</span>' + (active.webSearchProvider === sp ? '<span class="chat-dd-check">' + icon('check') + '</span>' : '') + '</button>'
    ).join('') +
    '</div>' +
    '</div>'
  );
}

function canSend() {
  return !state.streaming && !!(state.input.trim() || state.attachments.length);
}

function ddItem(kind, value, label, active) {
  return (
    '<button type="button" class="chat-dd-item' + (active ? ' is-active' : '') + '" data-chat-set-' + kind + '="' + escAttr(value) + '">' +
    '<span>' + esc(label) + '</span>' + (active ? '<span class="chat-dd-check">' + icon('check') + '</span>' : '') +
    '</button>'
  );
}

export { canSend, ddItem, thinkingBlockHtml, toolCardHtml };
