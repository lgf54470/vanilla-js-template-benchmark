/**
 * chat-render-right —— 右栏（参数/MCP/Agent）+ 弹窗 + 上下文菜单 HTML 构建。
 *
 * 移植自参考项目 module.js 的「右栏 / 弹窗 / 上下文菜单」节：
 * 参数页（供应商/模型/滑杆/提示词）、MCP 服务器列表、Agent 占位、
 * provider/mcp/prompt/confirm 等弹窗、会话右键菜单。
 */import { state, esc, escAttr, icon, L, formatMaxTokens, MAXTOKEN_PRESETS,
  defaults, providerById, providerModels, providerKey, builtinProviders, customProviders,
} from './chat-state.js';
import { ddItem } from './chat-render-main.js';
import { ensureTagTree } from './chat-components.js';
import { groupPickHtml } from './chat-render-left.js';

/* ---------- 右栏 ---------- */
export function rightHtml() {
  return (
    '<aside class="chat-right' + (state.rightOpen ? '' : ' is-collapsed') + (state.rightOpen ? ' is-open' : '') + '" data-chat-right>' +
    '<div class="chat-right-head">' +
    '<div class="chat-right-title">' + L('chats.parameters', 'Parameters') + '</div>' +
    '<button type="button" class="chat-composer-btn" data-chat-right-toggle>' + icon('x') + '</button>' +
    '</div>' +
    '<div class="chat-right-tabs">' +
    rightTabBtn('params', 'sliders-horizontal', L('chats.parameters', 'Params')) +
    rightTabBtn('mcp', 'plug-zap', L('chats.mcp', 'MCP')) +
    rightTabBtn('agent', 'bot', L('chats.agent', 'Agent')) +
    '</div>' +
    '<div class="chat-right-body">' + rightBodyHtml() + '</div>' +
    '</aside>'
  );
}
function rightTabBtn(id, ic, label) {
  return (
    '<button type="button" class="chat-right-tab' + (state.rightTab === id ? ' is-active' : '') + '" data-chat-right-tab="' + id + '">' + icon(ic) + label + '</button>'
  );
}
function rightBodyHtml() {
  if (state.rightTab === 'mcp') return mcpHtml();
  if (state.rightTab === 'agent') return agentHtml();
  return paramsHtml();
}

function paramsHtml() {
  const a = state.active || defaults();
  const p = a.params || {};
  const provider = providerById(a.provider);
  const models = providerModels(a.provider);
  const prompts = (state.config && state.config.prompts) || [];
  const curPrompt = prompts.filter((x) => x.id === a.promptId)[0];
  const modelLoading = state.models[a.provider] && state.models[a.provider].loading;

  return (
    fieldHtml(L('chats.provider', 'Provider'),
      ddMenu('provider', provider ? provider.name : L('chats.selectProvider', 'Select provider'),
        '<div class="chat-dd-label">内置供应商</div>' +
        builtinProviders().map((pr) => ddItem('provider', pr.id, pr.name, a.provider === pr.id)).join('') +
        (customProviders().length ? '<div class="chat-dd-label">自定义</div>' + customProviders().map((pr) => ddItem('provider', pr.id, pr.name, a.provider === pr.id)).join('') : '') +
        '<button type="button" class="chat-dd-item" data-chat-add-provider>' + icon('plus') + '<span>' + L('chats.addProvider', 'Add provider') + '</span></button>'
      ) +
      '<div style="margin-top:0.375rem">' +
      '<input type="password" class="chat-input" placeholder="API Key" value="' + escAttr(providerKey(a.provider)) + '" data-chat-apikey="' + escAttr(a.provider) + '">' +
      '</div>'
    ) +
    fieldHtml(L('chats.model', 'Model'),
      '<div class="chat-select-row">' +
      ddMenu('model', a.model || L('chats.selectModel', 'Select model'),
        '<div class="chat-dd-label">' + L('chats.model', 'Model') + '</div>' +
        '<button type="button" class="chat-dd-item" data-chat-input-model><span style="color:var(--muted-foreground)">手动输入模型名…</span></button>' +
        (models.length ? models.map((m) => ddItem('model', m, m, a.model === m)).join('') : '<div class="chat-dd-label">' + (provider && provider.id === 'lmstudio' ? '本地模型请手动输入' : '点击下方按钮获取模型列表') + '</div>')
      ) +
      '<button type="button" class="chat-btn" data-chat-fetch-models title="' + L('chats.fetchModels', 'Fetch models') + '">' + (modelLoading ? icon('loader-circle', 'size-4') : icon('refresh-cw', 'size-4')) + '<span>' + L('chats.fetchModels', '获取模型') + '</span></button>' +
      '</div>'
    ) +
    sliderField(L('chats.temperature', 'Temperature'), 'temperature', 0, 2, 0.05, p.temperature, (v) => Number(v).toFixed(2)) +
    sliderField(L('chats.topP', 'Top P'), 'topP', 0, 1, 0.01, p.topP, (v) => Number(v).toFixed(2)) +
    sliderField(L('chats.topK', 'Top K'), 'topK', 0, 100, 1, p.topK, (v) => String(Math.round(v))) +
    fieldHtml(L('chats.maxTokens', 'Max tokens'),
      '<div class="chat-dd chat-combo" data-chat-dd-wrap>' +
      '<input type="text" class="chat-combo-input" value="' + escAttr(formatMaxTokens(p.maxTokens)) + '" data-chat-maxtokens placeholder="' + L('chats.maxTokens', 'Max tokens') + '">' +
      '<button type="button" class="chat-combo-btn" data-chat-dd-trigger="maxtokens" aria-label="presets" tabindex="-1">' + icon('chevron-down', 'size-3') + '</button>' +
      '<div class="chat-dd-menu" data-chat-dd-menu="maxtokens">' +
      '<div class="chat-dd-label">常用值</div>' +
      MAXTOKEN_PRESETS.map(([v, label]) =>
        ddItem('maxtokens', String(v), label, Number(p.maxTokens) === Number(v))
      ).join('') +
      '</div>' +
      '</div>'
    ) +
    fieldHtml(L('chats.prompt', 'Prompt'),
      ddMenu('prompt', curPrompt ? curPrompt.name : '默认',
        '<button type="button" class="chat-dd-item' + (!a.promptId ? ' is-active' : '') + '" data-chat-set-prompt="">' + icon('message-square') + '<span>默认(无系统提示)</span>' + (!a.promptId ? '<span class="chat-dd-check">' + icon('check') + '</span>' : '') + '</button>' +
        prompts.map((pr) => ddItem('prompt', pr.id, pr.name, a.promptId === pr.id)).join('') +
        '<div class="chat-dd-sep"></div>' +
        '<button type="button" class="chat-dd-item" data-chat-add-prompt>' + icon('plus') + '<span>' + L('chats.newPrompt', 'New prompt') + '</span></button>' +
        '<button type="button" class="chat-dd-item" data-chat-manage-prompts>' + icon('list') + '<span>' + L('chats.managePrompts', 'Manage prompts') + '</span></button>'
      ) +
      '<div style="margin-top:0.375rem;font-size:0.6875rem;color:var(--muted-foreground)">' +
      (curPrompt ? esc(curPrompt.content.slice(0, 90)) + (curPrompt.content.length > 90 ? '…' : '') : '') +
      '</div>' +
      (curPrompt && curPrompt.id !== 'p-default' ? '<div class="chat-btn-row" style="margin-top:0.375rem"><button type="button" class="chat-btn" data-chat-prompt-edit="' + escAttr(curPrompt.id) + '">' + icon('pencil') + L('chats.edit', 'Edit') + '</button><button type="button" class="chat-btn is-danger" data-chat-prompt-del="' + escAttr(curPrompt.id) + '">' + icon('trash') + L('chats.delete', 'Delete') + '</button></div>' : '')
    )
  );
}

function fieldHtml(label, control) {
  return (
    '<div class="chat-field">' +
    '<div class="chat-field-label"><span>' + label + '</span></div>' +
    control +
    '</div>'
  );
}
function sliderField(label, param, min, max, step, value, fmt) {
  const pct = ((value - min) / (max - min)) * 100;
  return (
    '<div class="chat-field">' +
    '<div class="chat-field-label"><span>' + label + '</span><span class="chat-field-val">' + fmt(value) + '</span></div>' +
    '<div class="chat-range-row">' +
    '<div class="chat-slider" data-chat-slider="' + param + '" data-min="' + min + '" data-max="' + max + '" data-step="' + step + '" data-value="' + value + '">' +
    '<div class="chat-slider-track"><div class="chat-slider-fill" style="width:' + pct + '%"></div></div>' +
    '<div class="chat-slider-thumb" style="left:' + pct + '%"></div>' +
    '</div>' +
    '</div>' +
    '</div>'
  );
}

function ddMenu(kind, label, items) {
  return (
    '<div class="chat-dd" data-chat-dd-wrap>' +
    '<button type="button" class="chat-select" data-chat-dd-trigger="' + kind + '">' +
    '<span class="chat-select-val">' + label + '</span><span class="chat-chev">' + icon('chevron-down', 'size-3') + '</span>' +
    '</button>' +
    '<div class="chat-dd-menu" data-chat-dd-menu="' + kind + '">' + items + '</div>' +
    '</div>'
  );
}

/* ---------- MCP ---------- */
function mcpHtml() {
  const list = (state.config && state.config.mcp) || [];
  return (
    '<div class="chat-mcp-hint">' + L('chats.mcpHint', '') + '</div>' +
    (list.length
      ? list.map(mcpItemHtml).join('')
      : '<div class="chat-mcp-empty">' + L('chats.noMcp', '暂无 MCP 服务器') + '</div>') +
    '<button type="button" class="chat-btn chat-btn-block" data-chat-add-mcp>' + icon('plus') + L('chats.addMcp', 'Add MCP') + '</button>'
  );
}

function mcpItemHtml(s) {
  const tools = (s.tools || []).filter((t) => t && t.name);
  const open = state.mcpOpen[s.id] !== false;
  const busy = state.mcpBusy === s.id;
  return (
    '<div class="chat-mcp-item' + (s.enabled ? '' : ' is-off') + '">' +
    '<div class="chat-mcp-head">' +
    '<div class="chat-mcp-title">' +
    '<span class="chat-mcp-name">' + esc(s.name || s.id) + '</span>' +
    '<span class="chat-mcp-badge">' + esc(s.protocol === 'sse' ? 'sse' : 'http') + '</span>' +
    '</div>' +
    '<button type="button" class="chat-switch' + (s.enabled ? ' is-on' : '') + '" data-chat-mcp-toggle="' + escAttr(s.id) + '" aria-label="toggle"></button>' +
    '</div>' +
    '<div class="chat-mcp-url">' + esc(s.url || '') + '</div>' +
    '<div class="chat-mcp-actions">' +
    '<button type="button" class="chat-btn chat-btn-sm" data-chat-mcp-fetch="' + escAttr(s.id) + '">' + (busy ? '<span class="chat-spin">' + icon('refresh-cw') + '</span>' : icon('refresh-cw')) + L('chats.fetchTools', '拉取工具列表') + '</button>' +
    '<button type="button" class="chat-btn chat-btn-sm" data-chat-mcp-edit="' + escAttr(s.id) + '">' + icon('pencil') + L('chats.edit', '编辑') + '</button>' +
    '<button type="button" class="chat-btn chat-btn-sm is-danger" data-chat-mcp-del="' + escAttr(s.id) + '">' + icon('trash') + L('chats.delete', '删除') + '</button>' +
    '</div>' +
    '<button type="button" class="chat-mcp-tools-head' + (open ? ' is-open' : '') + '" data-chat-mcp-toggle-tools="' + escAttr(s.id) + '">' +
    '<span class="chat-mcp-chevron">' + icon('chevron-right') + '</span>' +
    '<span>' + L('chats.availableTools', '可用工具') + '（' + tools.length + '）</span>' +
    '</button>' +
    (open
      ? '<div class="chat-mcp-tools">' +
        (tools.length
          ? tools.map((t) => {
              const disabled = !s.enabled;
              const tOpen = state.mcpToolOpen[s.id + ':' + t.name] === true;
              return (
                '<div class="chat-mcp-tool' + (disabled ? ' is-disabled' : '') + '">' +
                '<div class="chat-mcp-tool-row">' +
                '<button type="button" class="chat-mcp-tool-toggle' + (tOpen ? ' is-open' : '') + '" data-chat-mcp-tool-desc="' + escAttr(s.id) + ':' + escAttr(t.name) + '">' +
                '<span class="chat-mcp-chevron">' + icon('chevron-right') + '</span>' +
                '<span class="chat-mcp-tool-name">' + esc(t.name || 'tool') + '</span>' +
                '</button>' +
                '<button type="button" class="chat-switch' + (t.enabled && !disabled ? ' is-on' : '') + '" ' + (disabled ? 'disabled' : '') + ' data-chat-mcp-tool-toggle="' + escAttr(s.id) + ':' + escAttr(t.name) + '" aria-label="tool"></button>' +
                '</div>' +
                (tOpen && t.description ? '<div class="chat-mcp-tool-desc">' + esc(t.description) + '</div>' : '') +
                '</div>'
              );
            }).join('')
          : '<div class="chat-mcp-tool is-empty">' + (s.enabled ? L('chats.fetchToolsHint', '点击「拉取工具列表」获取该服务器的工具') : L('chats.disabled', '未启用')) + '</div>') +
        '</div>'
      : '') +
    '</div>'
  );
}

function agentHtml() {
  return (
    '<div class="chat-empty" style="margin-top:4rem">' +
    '<div class="chat-empty-icon">' + icon('bot', 'size-6') + '</div>' +
    '<p style="color:var(--muted-foreground)">' + L('chats.agentPlaceholder', 'Agent placeholder') + '</p>' +
    '</div>'
  );
}

/* ---------- 弹窗 ---------- */
export function dialogHtml() {
  if (!state.dialog) return '';
  const d = state.dialog;
  let title = '';
  let body = '';
  let footExtra = '';
  if (d.kind === 'provider') {
    title = d.id ? '编辑供应商' : L('chats.customProvider', 'Custom provider');
    body =
      fieldHtml('名称', '<input type="text" class="chat-input" data-dlg-field="name" value="' + escAttr(d.name || '') + '" placeholder="My Provider">') +
      fieldHtml('Base URL', '<input type="text" class="chat-input" data-dlg-field="baseUrl" value="' + escAttr(d.baseUrl || '') + '" placeholder="https://api.example.com/v1">') +
      fieldHtml('API Key', '<input type="password" class="chat-input" data-dlg-field="apiKey" value="' + escAttr(d.apiKey || '') + '" placeholder="sk-…(兼容 chat/completions)">') +
      fieldHtml('默认模型(逗号分隔)', '<input type="text" class="chat-input" data-dlg-field="models" value="' + escAttr((d.models || []).join(', ')) + '" placeholder="model-a, model-b">');
  } else if (d.kind === 'mcp') {
    title = d.id ? '编辑 MCP' : L('chats.addMcp', 'Add MCP');
    const mcpProto = d.protocol || 'https';
    const mcpEnabled = d.enabled !== false;
    body =
      fieldHtml(L('chats.name', 'Name'), '<input type="text" class="chat-input" data-dlg-field="name" value="' + escAttr(d.name || '') + '" placeholder="context7">') +
      fieldHtml(L('chats.protocol', 'Transport'),
        '<div class="chat-select-row">' +
        '<button type="button" class="chat-select" data-dlg-protocol="https"><span class="chat-select-val">Streamable HTTP</span>' + (mcpProto !== 'sse' ? '<span class="chat-chev">' + icon('check', 'size-3') + '</span>' : '') + '</button>' +
        '<button type="button" class="chat-select" data-dlg-protocol="sse"><span class="chat-select-val">SSE (HTTP+SSE)</span>' + (mcpProto === 'sse' ? '<span class="chat-chev">' + icon('check', 'size-3') + '</span>' : '') + '</button>' +
        '</div>') +
      fieldHtml(L('chats.url', 'Server URL'), '<input type="text" class="chat-input" data-dlg-field="url" value="' + escAttr(d.url || '') + '" placeholder="https://…/mcp">') +
      fieldHtml(L('chats.apiKeyOptional', 'API Key (optional)'),
        '<input type="password" class="chat-input" data-dlg-field="apiKey" value="' + escAttr(d.apiKey || '') + '" placeholder="' + L('chats.apiKeyEmpty', 'Leave empty for no auth') + '" autocomplete="off">' +
        '<div class="chat-field-desc">' + L('chats.apiKeyHint', 'Sent as Bearer token in the Authorization header') + '</div>') +
      fieldHtml(L('chats.authHeader', 'Auth header'),
        '<input type="text" class="chat-input" data-dlg-field="authHeader" value="' + escAttr(d.authHeader || '') + '" placeholder="Authorization">' +
        '<div class="chat-field-desc">' + L('chats.authHeaderHint', 'Leave empty to use Authorization; or set a custom header name (e.g. x-api-key)') + '</div>') +
      fieldHtml(L('chats.customHeaders', 'Custom headers'),
        '<div class="chat-hdrs">' +
        mcpHeaderRowsHtml(d) +
        '<button type="button" class="chat-btn" data-dlg-add-hdr>' + icon('plus', 'size-3') + L('chats.addHeader', 'Add header') + '</button>' +
        '</div>') +
      fieldHtml(L('chats.sort', 'Sort weight'), '<input type="number" class="chat-input" data-dlg-field="sort" value="' + escAttr(d.sort != null ? d.sort : 0) + '" placeholder="0">') +
      fieldHtml(L('chats.enableServer', 'Enable this server'),
        '<span role="switch" aria-checked="' + mcpEnabled + '" class="chat-switch' + (mcpEnabled ? ' is-on' : '') + '" data-dlg-enabled></span>');
  } else if (d.kind === 'prompt') {
    title = d.id ? L('chats.editPrompt', 'Edit prompt') : L('chats.newPrompt', 'New prompt');
    body =
      fieldHtml(L('chats.name', 'Name'), '<input type="text" class="chat-input" data-dlg-field="name" value="' + escAttr(d.name || '') + '" placeholder="React 工程师">') +
      fieldHtml(L('chats.content', 'Content'), '<textarea class="chat-textarea" data-dlg-field="content" placeholder="系统提示词…">' + esc(d.content || '') + '</textarea>');
  } else if (d.kind === 'prompt-manage') {
    title = L('chats.managePrompts', 'Manage prompts');
    const pmList = (state.config.prompts || []).map((p) =>
      '<div class="chat-pm-row">' +
      '<div class="chat-pm-main"><div class="chat-pm-name">' + esc(p.name || p.id) + '</div>' +
      '<div class="chat-pm-desc">' + esc((p.content || '').slice(0, 80)) + '</div></div>' +
      '<div class="chat-pm-acts">' +
      '<button type="button" class="chat-btn" data-prompt-mgmt-edit="' + escAttr(p.id) + '">' + icon('pencil', 'size-3') + L('chats.edit', 'Edit') + '</button>' +
      '<button type="button" class="chat-btn is-danger" data-prompt-mgmt-del="' + escAttr(p.id) + '">' + icon('trash', 'size-3') + L('chats.delete', 'Delete') + '</button>' +
      '</div></div>'
    ).join('');
    body = pmList || '<p class="sp-field-desc" style="color:var(--muted-foreground)">' + L('chats.noPrompts', 'No prompts yet') + '</p>';
    footExtra =
      '<button type="button" class="chat-btn is-primary" data-prompt-mgmt-new>' + icon('plus', 'size-3') + L('chats.newPrompt', 'New prompt') + '</button>';
  } else if (d.kind === 'move') {
    title = L('chats.moveTo', 'Move to group');
    const moveConv = state.conversations.filter((c) => c.id === d.id)[0];
    body = groupPickHtml(moveConv ? moveConv.groupId || '' : '');
  } else if (d.kind === 'tagpick') {
    title = L('chats.addTag', 'Add tag');
    const tagConv = state.conversations.filter((c) => c.id === d.id)[0];
    body = '<div data-chat-tagpick>' + ensureTagTree().pickerHtml((tagConv && tagConv.tagIds) || []) + '</div>';
  } else if (d.kind === 'url') {
    title = d.urlKind === 'image' ? '远程图片 URL' : '远程文件 URL';
    body = fieldHtml('URL', '<input type="text" class="chat-input" data-dlg-field="url" placeholder="https://…">');
  } else if (d.kind === 'rename') {
    title = L('chats.rename', 'Rename');
    body = fieldHtml(L('chats.name', 'Name'), '<input type="text" class="chat-input" data-dlg-field="name" value="' + escAttr(d.name || '') + '">');
  } else if (d.kind === 'confirm') {
    title = d.title || L('chats.confirmDelete', 'Confirm');
    body = '<p style="font-size:0.875rem;color:var(--muted-foreground)">' + esc(d.message || '') + '</p>';
  } else if (d.kind === 'model-input') {
    title = L('chats.model', 'Model');
    body = fieldHtml(L('chats.model', 'Model name'), '<input type="text" class="chat-input" data-dlg-field="model" value="' + escAttr(d.value || '') + '" placeholder="model-name">');
  }
  return (
    '<div class="chat-overlay" data-chat-dlg-backdrop>' +
    '<div class="chat-dialog" data-chat-dialog>' +
    '<div class="chat-dialog-head"><h2>' + esc(title) + '</h2><button type="button" class="chat-composer-btn" data-chat-dlg-close>' + icon('x') + '</button></div>' +
    '<div class="chat-dialog-body">' + body + '</div>' +
    '<div class="chat-dialog-foot">' +
    (footExtra || '') +
    '<button type="button" class="chat-btn" data-chat-dlg-close>' + L('chats.cancel', 'Cancel') + '</button>' +
    (d.kind === 'prompt-manage' ? '' : '<button type="button" class="chat-btn is-primary" data-chat-dlg-save>' + (d.kind === 'confirm' ? (d.confirmLabel || L('chats.delete', 'Delete')) : L('chats.save', 'Save')) + '</button>') +
    '</div>' +
    '</div>' +
    '</div>'
  );
}

function mcpHeaderRowsHtml(d) {
  const hdrs = {};
  const h = d.headers && typeof d.headers === 'object' ? d.headers : {};
  Object.keys(h).forEach((k) => {
    if (k.toLowerCase() === 'authorization') return; // Authorization 由 API Key 字段管理
    hdrs[k] = h[k];
  });
  let keys = Object.keys(hdrs);
  if (!keys.length) keys = [''];
  return keys.map((k, i) =>
    '<div class="chat-hdr-row">' +
    '<input type="text" class="chat-input" data-dlg-hkey="' + i + '" value="' + escAttr(k) + '" placeholder="Header 名">' +
    '<input type="text" class="chat-input" data-dlg-hval="' + i + '" value="' + escAttr(hdrs[k] || '') + '" placeholder="值">' +
    '<button type="button" class="chat-composer-btn" data-dlg-del-hdr="' + i + '" aria-label="remove">' + icon('x') + '</button>' +
    '</div>'
  ).join('');
}

/* ---------- 上下文菜单 ---------- */
export function ctxHtml() {
  if (!state.ctx) return '';
  const c = state.ctx;
  const conv = state.conversations.filter((x) => x.id === c.id)[0];
  if (!conv) return '';
  const items = [];
  if (conv.favorite) items.push(ctxItem('unfav', icon('star'), L('chats.unfavorite', 'Unfavorite')));
  else items.push(ctxItem('fav', icon('star'), L('chats.favorite', 'Favorite')));
  if (conv.pinned) items.push(ctxItem('unpin', icon('pin'), L('chats.unpin', 'Unpin')));
  else items.push(ctxItem('pin', icon('pin'), L('chats.pin', 'Pin')));
  if (conv.archived) items.push(ctxItem('unarchive', icon('archive'), L('chats.unarchive', 'Unarchive')));
  else items.push(ctxItem('archive', icon('archive'), L('chats.archive', 'Archive')));
  items.push(ctxItem('rename', icon('pencil'), L('chats.rename', 'Rename')));
  items.push(ctxItem('move', icon('folder'), L('chats.moveTo', 'Move to group')));
  items.push(ctxItem('tag', icon('hash'), L('chats.addTag', 'Add tag')));
  items.push('<div class="chat-ctx-sep"></div>');
  items.push(ctxItem('delete', icon('trash'), L('chats.delete', 'Delete'), 'is-danger'));
  return (
    '<div class="chat-ctx" style="left:' + c.x + 'px;top:' + c.y + 'px" data-chat-ctx>' +
    items.join('') +
    '</div>'
  );
}
function ctxItem(action, ic, label, extra) {
  return (
    '<button type="button" class="chat-dd-item' + (extra ? ' ' + extra : '') + '" data-chat-ctx="' + action + '">' + ic + '<span>' + label + '</span></button>'
  );
}
