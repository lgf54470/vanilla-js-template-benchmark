/**
 * settings 大模型子页 — HTML 渲染构块（从 page-llm.js 抽出，AGENTS.md § 12 拆文件）。
 *
 * 与参考项目 settings/module.js 的 llmIntroHtml / llmSection / llmDefaultsHtml /
 * llmProvidersHtml / llmProviderCardHtml / llmProviderFormHtml / llmMcpHtml /
 * llmMcpFormHtml / llmSearchHtml 逐段对齐。纯渲染、无副作用；状态读 LLM 单例，
 * 选项点击由 page-llm.js 的 handleOpt 统一委托写回。
 */

import {
  llmComboHtml,
  llmFormatTokens,
  llmOptItem,
  llmProtoRow,
  llmSelectHtml,
  MAXTOKEN_PRESETS,
  OVERRIDE_OPTS,
  spSliderHtml,
} from './llm-tools.js';
import { escAttr, escHtml } from '../../../../shared/utils/ui.js';
import { LLM } from './llm-state.js';
export { llmSearchHtml } from './llm-search-render.js';

/** 内置供应商目录（仅展示 name 用；编辑采用 catalog 下拉自动补全）。 */
const LLM_BUILTIN = [
  { id: 'opencode-go', name: 'OpenCode Go' },
  { id: 'openai', name: 'OpenAI' },
  { id: 'anthropic', name: 'Claude (Anthropic)' },
  { id: 'gemini', name: 'Gemini (Google)' },
  { id: 'grok', name: 'Grok (xAI)' },
  { id: 'groq', name: 'Groq' },
  { id: 'huggingface', name: 'Hugging Face' },
  { id: 'cerebras', name: 'Cerebras' },
  { id: 'openrouter', name: 'OpenRouter' },
  { id: 'deepseek', name: 'DeepSeek' },
  { id: 'kimi', name: 'Kimi (Moonshot)' },
  { id: 'glm', name: 'GLM (智谱)' },
  { id: 'qwen', name: 'Qwen (通义千问)' },
  { id: 'siliconflow', name: '硅基流动 (SiliconFlow)' },
  { id: 'mistral', name: 'Mistral' },
  { id: 'perplexity', name: 'Perplexity' },
  { id: 'cohere', name: 'Cohere' },
  { id: 'together', name: 'Together AI' },
  { id: 'fireworks', name: 'Fireworks AI' },
  { id: 'ollama', name: 'Ollama (本地)' },
  { id: 'lmstudio', name: 'LM Studio (本地)' },
];

/* ---------- 解析 / 名称 ---------- */

export function llmProviderName(id) {
  const bi = LLM_BUILTIN.find((b) => b.id === id);
  if (bi) return bi.name;
  const cp = (LLM.providers || []).find((p) => p.id === id);
  return cp ? cp.name : id || '';
}

export function llmAllProviders() {
  return (LLM.providers || []).map((p) => {
    const cat = (LLM.catalog || []).find((c) => c.id === p.id) || null;
    return {
      id: p.id,
      name: (cat && cat.name) || p.name || p.id,
      builtin: !!cat,
      baseUrl: p.baseUrl || (cat && cat.baseUrl) || '',
      kind: p.kind || (cat && cat.kind) || 'openai',
      keyUrl: (cat && cat.keyUrl) || '',
      note: (cat && cat.note) || p.note || '',
      multimodal: !!(cat && cat.multimodal),
    };
  });
}

/* ---------- 段落 ---------- */

export function llmSection(t, titleKey, descKey, body) {
  return (
    '<div class="sp-section"><h3>' +
    escHtml(t(titleKey)) +
    '</h3><p class="sp-section-desc">' +
    escHtml(t(descKey)) +
    '</p><div class="sp-sep"></div><div class="sp-section-body"><div class="sp-section-inner">' +
    body +
    '</div></div></div>'
  );
}

export function llmIntroHtml(t) {
  return (
    '<div class="sp-llm-intro">' +
    `<p>${escHtml(t('settings.llm.intro1'))}</p>` +
    `<p>${escHtml(t('settings.llm.intro2'))}</p>` +
    `<p class="sp-llm-tip">${escHtml(t('settings.llm.introTip'))}</p>` +
    '</div>'
  );
}

/** 默认参数区字段包装。extraClass 用于跨列（如系统提示词占满两列）。 */
function llmField(t, labelKey, inner, desc, valText, extraClass) {
  return (
    '<div class="sp-field' + (extraClass ? ' ' + extraClass : '') + '"><label class="sp-label">' +
    escHtml(t(labelKey)) +
    (valText
      ? '<span class="sp-label-val" data-sp-label-val="' + escAttr(valText.param) + '">' + escHtml(valText.text) + '</span>'
      : '') +
    '</label>' +
    inner +
    (desc ? '<p class="sp-field-desc">' + desc + '</p>' : '') +
    '</div>'
  );
}

export function llmDefaultsHtml(t) {
  const d = LLM.defaults || {};
  const params = d.params || {};
  const provider = d.provider || 'opencode-go';
  const model = d.model || '';
  const thinking = d.thinking || 'none';
  const prompt = d.prompt || '';
  const temp = params.temperature != null ? params.temperature : 0.7;
  const topP = params.topP != null ? params.topP : 1;
  const maxTokens = params.maxTokens != null ? params.maxTokens : 8192;

  const fetched = LLM.models[provider] || [];
  const modelOpts = fetched.map((m) => llmOptItem('model:' + m, m, m === model)).join('');
  const promptName = (LLM.prompts || []).find((p) => p.content === prompt)?.name || '';

  const field = (labelKey, inner, desc, valText, extraClass) => llmField(t, labelKey, inner, desc, valText, extraClass);
  return (
    '<div class="sp-llm-grid">' +
    field(
      'settings.llm.provider',
      llmSelectHtml(
        llmProviderName(provider),
        llmAllProviders()
          .map((p) => llmOptItem('provider:' + p.id, p.name, p.id === provider))
          .join('')
      )
    ) +
    field(
      'settings.llm.model',
      '<div class="sp-llm-comborow">' +
        llmComboHtml('model', model, t('settings.llm.model'),
          fetched.length ? modelOpts : `<div class="sp-llm-dd-empty">${escHtml(t('settings.llm.fetchModelsHint'))}</div>`) +
        `<button type="button" data-llm-fetch-models="${escAttr(provider)}" class="sp-llm-btn"` +
        (LLM.fetching[provider] ? ' disabled' : '') +
        '>' +
        (LLM.fetching[provider] ? escHtml(t('settings.llm.fetching')) : escHtml(t('settings.llm.fetchModels'))) +
        '</button>' +
        '</div>'
    ) +
    field(
      'settings.llm.temperature',
      spSliderHtml('temperature', 0, 2, 0.05, temp),
      escHtml(t('settings.llm.temperatureDesc')),
      { param: 'temperature', text: Number(temp).toFixed(2) }
    ) +
    field(
      'settings.llm.topP',
      spSliderHtml('topP', 0, 1, 0.01, topP),
      escHtml(t('settings.llm.topPDesc')),
      { param: 'topP', text: Number(topP).toFixed(2) }
    ) +
    field(
      'settings.llm.maxTokens',
      llmComboHtml('maxTokens', llmFormatTokens(maxTokens), '如 8k / 0.5M',
        MAXTOKEN_PRESETS.map((m) => llmOptItem('maxtokens:' + m[0], m[1], Number(maxTokens) === m[0])).join('')) +
        `<p class="sp-field-desc">${escHtml(t('settings.llm.maxTokensHint'))}</p>`
    ) +
    field(
      'settings.llm.thinking',
      llmSelectHtml(thinking, ['none', 'low', 'medium', 'high', 'max']
        .map((v) => llmOptItem('thinking:' + v, v, v === thinking)).join(''))
    ) +
    field(
      'settings.llm.systemPrompt',
      '<div class="sp-llm-promptpick">' +
        llmSelectHtml(promptName || t('settings.llm.promptPickPh'),
          llmOptItem('promptpick:', t('settings.llm.promptDefault'), !prompt) +
            (LLM.prompts || []).map((pr) => llmOptItem('promptpick:' + pr.id, pr.name, pr.content === prompt)).join('')) +
        '</div>' +
        `<textarea class="sp-textarea" data-llm-field="prompt" rows="4" placeholder="${escAttr(t('settings.llm.systemPromptPh'))}">` +
        escHtml(prompt) +
        '</textarea>',
      escHtml(t('settings.llm.systemPromptHint')),
      null,
      'sp-llm-grid-full'
    ) +
    '</div>' +
    '<div class="sp-llm-savebar">' +
    `<button type="button" data-llm-save-defaults class="sp-llm-btn is-primary">${escHtml(t('settings.llm.save'))}</button>` +
    `<span class="sp-field-desc">${escHtml(t('settings.llm.savedDesc'))}</span>` +
    '</div>'
  );
}

/* ---------- 供应商 ---------- */

export function llmProvidersHtml(t) {
  const all = llmAllProviders();
  const defProvider = (LLM.defaults && LLM.defaults.provider) || '';
  const cards = all.map((p) => llmProviderCardHtml(t, p, p.id === defProvider)).join('');
  let form = '';
  if (LLM.form && LLM.form.kind === 'provider') {
    const editing = (LLM.providers || []).filter((x) => x.id === LLM.form.id)[0] || {};
    form = llmProviderFormHtml(t, editing);
  }
  return (
    '<div class="sp-llm-head">' +
    `<h4>${escHtml(t('settings.llm.providerCount'))} (${all.length})</h4>` +
    (form ? '' : `<button type="button" data-llm-add-provider class="sp-llm-btn is-primary">${escHtml(t('settings.llm.addProvider'))}</button>`) +
    '</div>' +
    '<div class="sp-llm-cards">' +
    cards +
    '</div>' +
    form
  );
}

function llmProviderCardHtml(t, p, isDefault) {
  const key = LLM.keys[p.id] || '';
  const keySet = !!key;
  const model = LLM.providerModels[p.id] || '';
  const fetched = LLM.models[p.id] || [];
  const ov = LLM.overrides[p.id] || {};
  const fetching = LLM.fetching[p.id];
  const busy = LLM.busy[p.id];
  const modelOpts = fetched.map((m) => llmOptItem('pmodel:' + p.id + ':' + m, m, m === model)).join('');
  function overSelect(pid, param, caption, opts, current) {
    const o = opts.find((x) => x[0] === String(current));
    const value = current != null && current !== '' && o ? o[1] : t('settings.llm.useGlobal');
    return (
      '<div class="sp-llm-over-field">' +
      `<span class="sp-llm-over-label">${escHtml(caption)}</span>` +
      llmSelectHtml(value,
        opts.map((x) => llmOptItem('override:' + pid + ':' + param + ':' + x[0], x[1], x[0] === String(current))).join('')) +
      '</div>'
    );
  }
  return (
    '<div class="sp-llm-card' + (isDefault ? ' is-default' : '') + '">' +
    '<div class="sp-llm-card-head">' +
    '<span class="sp-llm-card-name">' + escHtml(p.name) + '</span>' +
    (p.builtin
      ? `<span class="sp-llm-badge">${escHtml(t('settings.llm.builtin'))}</span>`
      : `<span class="sp-llm-badge is-custom">${escHtml(t('settings.llm.custom'))}</span>`) +
    (isDefault ? `<span class="sp-llm-badge is-active">${escHtml(t('settings.llm.active'))}</span>` : '') +
    (p.multimodal ? `<span class="sp-llm-badge is-mm">${escHtml(t('settings.llm.multimodal'))}</span>` : '') +
    '<span class="sp-llm-card-x">' +
    `<button type="button" class="sp-llm-btn is-ghost" data-llm-edit-provider="${escAttr(p.id)}">${escHtml(t('settings.llm.edit'))}</button>` +
    `<button type="button" class="sp-llm-btn is-danger is-ghost" data-llm-del-provider="${escAttr(p.id)}">${escHtml(t('settings.llm.delete'))}</button>` +
    '</span>' +
    '</div>' +
    '<div class="sp-llm-card-body">' +
    '<div class="sp-llm-card-row">' +
    `<span class="sp-llm-card-label">${escHtml(t('settings.llm.apiKey'))}</span>` +
    `<input type="password" class="sp-input is-mono" data-llm-key="${escAttr(p.id)}" placeholder="sk-…" autocomplete="off" value="${escAttr(key)}">` +
    `<span class="sp-llm-key-state${keySet ? ' is-set' : ''}">${keySet ? escHtml(t('settings.llm.keySet')) : escHtml(t('settings.llm.keyMissing'))}</span>` +
    (p.keyUrl ? `<a class="sp-llm-link" href="${escAttr(p.keyUrl)}" target="_blank" rel="noreferrer">${escHtml(t('settings.llm.getKey'))}</a>` : '') +
    '</div>' +
    '<div class="sp-llm-card-row">' +
    '<span class="sp-llm-card-label">Base URL</span>' +
    `<code class="sp-llm-url">${escHtml(p.baseUrl || t('settings.llm.noBaseUrl'))}</code>` +
    '</div>' +
    '<div class="sp-llm-card-row">' +
    `<span class="sp-llm-card-label">${escHtml(t('settings.llm.defaultModel'))}</span>` +
    `<input class="sp-input is-mono" data-llm-pmodel="${escAttr(p.id)}" value="${escAttr(model)}" placeholder="${escAttr(t('settings.llm.model'))}">` +
    `<button type="button" data-llm-fetch-models="${escAttr(p.id)}" class="sp-llm-btn"` +
    (fetching ? ' disabled' : '') +
    '>' +
    (fetching ? t('settings.llm.fetching') : t('settings.llm.fetchModels')) +
    '</button>' +
    (modelOpts ? '<div style="min-width:9rem">' + llmSelectHtml(model || t('settings.llm.chooseModel'), modelOpts) + '</div>' : '') +
    '</div>' +
    '<div class="sp-llm-card-over">' +
    `<span class="sp-llm-card-label">${escHtml(t('settings.llm.overrides'))}</span>` +
    '<div class="sp-llm-over-row">' +
    overSelect(p.id, 'temperature', t('settings.llm.temperature'), OVERRIDE_OPTS.temperature, ov.temperature) +
    overSelect(p.id, 'topP', t('settings.llm.topP'), OVERRIDE_OPTS.topP, ov.topP) +
    overSelect(p.id, 'maxTokens', t('settings.llm.maxTokens'), OVERRIDE_OPTS.maxTokens, ov.maxTokens) +
    '</div>' +
    '</div>' +
    '<div class="sp-llm-card-foot">' +
    `<button type="button" class="sp-llm-btn" data-llm-balance="${escAttr(p.id)}"` +
    (busy ? ' disabled' : '') +
    '>' +
    (busy ? t('settings.llm.querying') : t('settings.llm.balance')) +
    '</button>' +
    (p.note ? `<span class="sp-field-desc">${escHtml(p.note)}</span>` : '') +
    '</div>' +
    '</div>' +
    '</div>'
  );
}

function llmProviderFormHtml(t, p) {
  const isNew = !p.id;
  const draft = (isNew && LLM.form && LLM.form.draft) || {};
  const name = p.name || draft.name || '';
  const baseUrl = p.baseUrl || draft.baseUrl || '';
  const kind = p.kind || draft.kind || 'openai';
  const models = (p.models || draft.models || []).join(', ');
  let picker = '';
  if (isNew) {
    let bid = (LLM.form && LLM.form.builtinId) || '';
    let bidLabel = t('settings.llm.customFill');
    const opts = [llmOptItem('builtin:', t('settings.llm.customFill'), !bid)];
    (LLM.catalog || []).forEach((c) => {
      const label = c.name + (c.baseUrl ? ' · ' + c.baseUrl : '');
      if (bid === c.id) bidLabel = c.name;
      opts.push(llmOptItem('builtin:' + c.id, label, bid === c.id));
    });
    picker =
      '<div class="sp-llm-field">' +
      '<div class="sp-llm-field-label"><span>' + escHtml(t('settings.llm.builtinPick')) + '</span></div>' +
      llmSelectHtml(bid ? bidLabel : t('settings.llm.builtinPickPh'), opts.join('')) +
      '</div>';
  }
  return (
    '<div class="sp-llm-form">' +
    picker +
    '<div class="sp-llm-field">' +
    '<div class="sp-llm-field-label"><span>' + escHtml(t('settings.llm.name')) + '</span></div>' +
    `<input class="sp-input" data-llm-f-name placeholder="${escAttr(t('settings.llm.name'))}" value="${escAttr(name)}">` +
    '</div>' +
    '<div class="sp-llm-field">' +
    '<div class="sp-llm-field-label"><span>' + escHtml(t('settings.llm.baseUrl')) + '</span></div>' +
    `<input class="sp-input" data-llm-f-base placeholder="https://api.example.com/v1" value="${escAttr(baseUrl)}">` +
    '</div>' +
    '<div class="sp-llm-field">' +
    '<div class="sp-llm-field-label"><span>' + escHtml(t('settings.llm.kind')) + '</span></div>' +
    `<input class="sp-input" data-llm-f-kind placeholder="openai / anthropic" value="${escAttr(kind)}">` +
    '</div>' +
    '<div class="sp-llm-field">' +
    '<div class="sp-llm-field-label"><span>' + escHtml(t('settings.llm.models')) + '</span></div>' +
    `<input class="sp-input" data-llm-f-models placeholder="model-a, model-b" value="${escAttr(models)}">` +
    '</div>' +
    '<div class="sp-llm-form-actions">' +
    `<button type="button" data-llm-save-provider class="sp-llm-btn is-primary">${escHtml(t('settings.llm.save'))}</button>` +
    `<button type="button" data-llm-cancel-form class="sp-llm-btn">${escHtml(t('settings.llm.cancel'))}</button>` +
    '</div></div>'
  );
}

/* ---------- MCP ---------- */

export function llmMcpHtml(t) {
  const rows = (LLM.mcp || []).map((s) => {
    const tools = s.tools || [];
    const busy = LLM.busy[s.id];
    return (
      '<div class="sp-llm-card">' +
      '<div class="sp-llm-card-head">' +
      `<span class="sp-llm-badge is-proto">${escHtml(s.protocol || 'https')}</span>` +
      '<span class="sp-llm-card-name">' + escHtml(s.name || s.id) + '</span>' +
      (s.apiKey ? `<span class="sp-llm-badge is-key">${escHtml(t('settings.llm.keySet'))}</span>` : '') +
      (tools.length ? `<span class="sp-llm-badge">${tools.length} ${escHtml(t('settings.llm.tools'))}</span>` : '') +
      '<span class="sp-llm-card-x">' +
      `<span role="switch" aria-checked="${!!s.enabled}" class="sp-switch${s.enabled ? ' is-on' : ''}" data-llm-mcp-toggle="${escAttr(s.id)}"></span>` +
      `<button type="button" class="sp-llm-btn" data-llm-mcp-tools="${escAttr(s.id)}"${busy ? ' disabled' : ''}>` +
      (busy ? escHtml(t('settings.llm.fetching')) : escHtml(t('settings.llm.fetchTools'))) +
      '</button>' +
      `<button type="button" class="sp-llm-btn is-ghost" data-llm-edit-mcp="${escAttr(s.id)}">${escHtml(t('settings.llm.edit'))}</button>` +
      `<button type="button" class="sp-llm-btn is-danger is-ghost" data-llm-del-mcp="${escAttr(s.id)}">${escHtml(t('settings.llm.delete'))}</button>` +
      '</span>' +
      '</div>' +
      '<div class="sp-llm-card-body">' +
      '<div class="sp-llm-card-row"><span class="sp-llm-card-label">URL</span><code class="sp-llm-url">' + escHtml(s.url) + '</code></div>' +
      (tools.length
        ? '<div class="sp-llm-tools">' + tools.slice(0, 6).map((tt) => '<span class="sp-llm-tool-chip">' + escHtml(tt.name) + '</span>').join('') +
          (tools.length > 6 ? '<span class="sp-field-desc">+ ' + (tools.length - 6) + '</span>' : '') + '</div>'
        : '') +
      '</div>' +
      '</div>'
    );
  }).join('');
  let listHtml = rows || `<p class="sp-field-desc">${escHtml(t('settings.llm.mcp.desc'))}</p>`;
  let form = '';
  if (LLM.form && LLM.form.kind === 'mcp') {
    const editing = (LLM.mcp || []).filter((x) => x.id === LLM.form.id)[0] || {};
    form = llmMcpFormHtml(t, editing);
  }
  return (
    '<div class="sp-llm-list">' +
    listHtml +
    '</div>' +
    (form || `<button type="button" data-llm-add-mcp class="sp-llm-btn is-primary">${escHtml(t('settings.llm.addMcp'))}</button>`)
  );
}

function llmMcpFormHtml(t, s) {
  const protocol = s.protocol || 'https';
  const enabled = s.enabled !== false;
  const h = s.headers && typeof s.headers === 'object' ? s.headers : {};
  const hdrs = {};
  Object.keys(h).forEach((k) => {
    if (k.toLowerCase() === 'authorization') return;
    hdrs[k] = h[k];
  });
  let hKeys = Object.keys(hdrs);
  if (!hKeys.length) hKeys = [''];
  const hdrRows = hKeys.map((k, i) => {
    return (
      '<div class="sp-llm-hdr-row">' +
      `<input class="sp-input" data-llm-hkey="${i}" value="${escAttr(k)}" placeholder="Header 名">` +
      `<input class="sp-input" data-llm-hval="${i}" value="${escAttr(hdrs[k] || '')}" placeholder="值">` +
      `<button type="button" class="sp-llm-btn is-ghost" data-llm-del-hdr="${i}">` +
      '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="size-4"><path d="M18 6 6 18M6 6l12 12"></path></svg></button>' +
      '</div>'
    );
  }).join('');
  return (
    '<div class="sp-llm-form">' +
    '<div class="sp-llm-field">' +
    '<div class="sp-llm-field-label"><span>' + escHtml(t('settings.llm.name')) + '</span></div>' +
    `<input class="sp-input" data-llm-f-name placeholder="context7" value="${escAttr(s.name)}">` +
    '</div>' +
    '<div class="sp-llm-field">' +
    '<div class="sp-llm-field-label"><span>' + escHtml(t('settings.llm.protocol')) + '</span></div>' +
    llmProtoRow(protocol) +
    '</div>' +
    '<div class="sp-llm-field">' +
    '<div class="sp-llm-field-label"><span>' + escHtml(t('settings.llm.url')) + '</span></div>' +
    `<input class="sp-input" data-llm-f-url placeholder="https://…/mcp" value="${escAttr(s.url)}">` +
    '</div>' +
    '<div class="sp-llm-field">' +
    '<div class="sp-llm-field-label"><span>' + escHtml(t('settings.llm.mcpApiKeyLabel')) + '</span></div>' +
    `<input type="password" class="sp-input" data-llm-f-apikey placeholder="${escAttr(t('settings.llm.mcpApiKeyEmpty'))}" value="${escAttr(s.apiKey || '')}" autocomplete="off">` +
    `<div class="sp-llm-field-desc">${escHtml(t('settings.llm.mcpApiKeyHint'))}</div>` +
    '</div>' +
    '<div class="sp-llm-field">' +
    '<div class="sp-llm-field-label"><span>' + escHtml(t('settings.llm.authHeader')) + '</span></div>' +
    `<input class="sp-input" data-llm-f-authheader placeholder="Authorization" value="${escAttr(s.authHeader || '')}">` +
    `<div class="sp-llm-field-desc">${escHtml(t('settings.llm.authHeaderHint'))}</div>` +
    '</div>' +
    '<div class="sp-llm-field">' +
    '<div class="sp-llm-field-label"><span>' + escHtml(t('settings.llm.customHeaders')) + '</span></div>' +
    '<div class="sp-llm-hdrs">' + hdrRows +
    '<button type="button" class="sp-llm-btn" data-llm-add-hdr>' +
    '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="size-4"><path d="M5 12h14M12 5v14"></path></svg>' +
    escHtml(t('settings.llm.addHeader')) +
    '</button></div></div>' +
    '<div class="sp-llm-field">' +
    '<div class="sp-llm-field-label"><span>' + escHtml(t('settings.llm.sort')) + '</span></div>' +
    `<input type="number" class="sp-input" data-llm-f-sort placeholder="0" value="${escAttr(s.sort || 0)}">` +
    '</div>' +
    '<div class="sp-llm-field">' +
    '<div class="sp-llm-field-label"><span>' + escHtml(t('settings.llm.enableServer')) + '</span></div>' +
    `<span role="switch" aria-checked="${enabled}" class="sp-switch${enabled ? ' is-on' : ''}" data-llm-f-enabled></span>` +
    '</div>' +
    '<div class="sp-llm-form-actions">' +
    `<button type="button" data-llm-save-mcp class="sp-llm-btn is-primary">${escHtml(t('settings.llm.save'))}</button>` +
    `<button type="button" data-llm-cancel-form class="sp-llm-btn">${escHtml(t('settings.llm.cancel'))}</button>` +
    '</div>' +
    '</div>'
  );
}
