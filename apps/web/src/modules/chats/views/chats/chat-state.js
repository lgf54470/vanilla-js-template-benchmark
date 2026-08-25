/**
 * chat-state —— chats 模块状态单例 + 通用工具 + 供应商目录。
 *
 * 移植自参考项目 js/modules/chats/module.js 的「状态 / 工具 / 供应商」节。
 * state 为模块级单例（跨挂载保留：再次进入 /chats 直接展示缓存数据，
 * 与参考「app:afterRender 仅首次加载」行为一致）；依赖（t/toast/api/
 * getSession/logger）由 chat-view 挂载时经 bindHub 注入。
 */

import { iconSvg } from '../../../../shared/icons/index.js';

/* ---------- 依赖注入 ---------- */
let deps = { t: (k) => k, toast: () => {}, api: null, getSession: () => null, logger: null };
export function bindHub(d) {
  deps = { ...deps, ...d };
}
export const t = (key) => deps.t(key);
export const toast = (msg, type) => deps.toast(msg, type);
export const api = () => deps.api;
export const getSession = () => deps.getSession();
export const logger = () => deps.logger;

/** 图标（与参考 App.icon.iconSvg 对应）。 */
export function icon(name, cls) {
  return iconSvg(name, { class: cls || 'size-4' });
}

/** 缺键回退（与参考 L() 一致：词典优先，缺键回退 fallback/原键）。 */
export function L(key, fallback) {
  const v = t(key);
  return v === key ? (fallback != null ? fallback : key) : v;
}

/* ---------- 工具 ---------- */
export function esc(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}
export function escAttr(s) {
  return esc(s);
}
export function uid(prefix) {
  return prefix + '-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 7);
}
export function nowIso() {
  return new Date().toISOString();
}
export function fmtTime(iso) {
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '';
  const p = (n) => (n < 10 ? '0' + n : '' + n);
  return (
    d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + ' ' +
    p(d.getHours()) + ':' + p(d.getMinutes()) + ':' + p(d.getSeconds())
  );
}
export function fmtAgo(iso) {
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '';
  const diff = Date.now() - d.getTime();
  const m = Math.floor(diff / 60000);
  if (m < 1) return '刚刚';
  if (m < 60) return m + ' 分钟前';
  const h = Math.floor(m / 60);
  if (h < 24) return h + ' 小时前';
  const days = Math.floor(h / 24);
  if (days < 7) return days + ' 天前';
  return fmtTime(iso).slice(0, 10);
}
export function fmtBytes(n) {
  n = Number(n) || 0;
  if (n < 1024) return n + ' B';
  if (n < 1048576) return (n / 1024).toFixed(1) + ' KB';
  return (n / 1048576).toFixed(1) + ' MB';
}
export function prettyJson(v) {
  if (v == null) return '';
  try {
    if (typeof v === 'string') return v;
    return JSON.stringify(v, null, 2);
  } catch (e) {
    return String(v);
  }
}

export function copyText(text) {
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(text).then(
      () => toast('已复制'),
      () => fallbackCopy(text)
    );
  } else {
    fallbackCopy(text);
  }
}
function fallbackCopy(text) {
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.style.position = 'fixed';
  ta.style.opacity = '0';
  document.body.appendChild(ta);
  ta.select();
  try {
    document.execCommand('copy');
    toast('已复制');
  } catch (e) {
    /* ignore */
  }
  document.body.removeChild(ta);
}

export function parseMaxTokens(s) {
  // 容忍展示后缀："8K (8,192)" → 去括号与逗号后按 "8k" 解析
  const v = String(s == null ? '' : s)
    .replace(/\([^)]*\)/g, '')
    .trim().toLowerCase().replace(/,/g, '');
  if (!v) return null;
  const m = /^([0-9]*\.?[0-9]+)\s*(m|k)?$/.exec(v);
  if (!m) return null;
  let n = parseFloat(m[1]);
  if (!isFinite(n)) return null;
  if (m[2] === 'm') n *= 1000000;
  else if (m[2] === 'k') n *= 1000;
  return Math.max(1, Math.floor(n));
}
export function formatMaxTokens(n) {
  n = Number(n);
  if (!isFinite(n)) return '';
  if (n >= 1000000 && n % 1000000 === 0) return n / 1000000 + 'M';
  if (n >= 1000 && n % 1000 === 0) return n / 1000 + 'K';
  return String(n);
}

/** 与设置页大模型「默认参数」一致的 token 快捷预设（label 形如 "8K (8,192)"）。 */
export const MAXTOKEN_PRESETS = [
  [2048, '2K (2,048)'],
  [4096, '4K (4,096)'],
  [8192, '8K (8,192)'],
  [16384, '16K (16,384)'],
  [32768, '32K (32,768)'],
  [65536, '64K (65,536)'],
  [131072, '128K (131,072)'],
  [262144, '256K (262,144)'],
  [393216, '384K (393,216)'],
  [524288, '512K (524,288)'],
  [1048576, '1M (1,048,576)'],
  [2097152, '2M (2,097,152)'],
];

/** 移动端判定（与 CSS 断点 960px 一致）：移动端左右侧边栏为汉堡抽屉。 */
export function isMobileLayout() {
  return !!(window.matchMedia && window.matchMedia('(max-width: 960px)').matches);
}

/* ---------- 状态 ---------- */
export const state = {
  loaded: false,
  error: null,
  config: null,
  secrets: null,
  conversations: [], // 列表元数据
  selectedId: null,
  conv: null, // 当前会话(含 messages)
  active: null, // 当前生效参数(provider/model/params/promptId/thinking/…)
  sideTab: 'groups',
  listSearch: '',
  groupFilter: null,
  tagFilter: null,
  filter: 'all', // all / fav / pin / archive
  rightTab: 'params',
  rightOpen: false,
  leftOpen: true,
  scrim: false,
  input: '',
  attachments: [],
  editing: null, // { id }
  streaming: false,
  streamConvId: null,
  abortCtrl: null,
  models: {}, // providerId -> { loading, list }
  dialog: null,
  ctx: null, // { id, x, y }
  dragSlider: null,
  mcpOpen: {}, // MCP 卡片: 工具列表展开状态
  mcpToolOpen: {}, // MCP 卡片: 单个工具描述展开状态
  mcpBusy: null, // MCP 卡片: 正在拉取工具的服务器 id
};

/**
 * 计算激活参数的基础层（三级继承：全局默认 → 供应商覆盖 → 会话覆盖）。
 *
 * 层序（覆盖方向：会话 > 供应商 > 全局）：
 *   1. 全局默认 `llm:defaults.params`（settings 大模型页「默认参数」）；
 *   2. 供应商覆盖 `llm:overrides[providerId].{temperature,topP,maxTokens}`
 *      （settings 大模型页每个供应商卡片的「高级覆盖」，优先级高于全局）；
 *   3. 会话覆盖 `conv.params`（聊天参数面板改后写入会话，优先级最高）。
 *
 * 本函数产出 1+2 两层；会话层由调用方（activeFromConv / setActiveParamDeep）叠加。
 * @param {string} [providerId] 供应商 id；缺省用全局默认供应商。传入后会把该供应商的
 *   overrides 覆盖到全局默认之上。
 */
export function defaults(providerId) {
  const c = state.config || {};
  const d = (c.defaults && c.defaults.defaults) || c.defaults || {};
  const params = Object.assign(
    { temperature: 0.7, topP: 1, topK: 0, maxTokens: 8192, presencePenalty: 0, frequencyPenalty: 0 },
    d.params || {}
  );
  // 供应商层级覆盖（来源 llm:overrides，settings 大模型页写入；loadAll 已挂到 config.providerOverrides）
  const ov = (c.providerOverrides || {})[providerId || d.provider || ''];
  if (ov) {
    if (ov.temperature != null) params.temperature = Number(ov.temperature);
    if (ov.topP != null) params.topP = Number(ov.topP);
    if (ov.maxTokens != null) params.maxTokens = Number(ov.maxTokens);
  }
  return {
    provider: d.provider || 'opencode-go',
    model: d.model || '',
    params,
    promptId: d.promptId || '',
    thinking: d.thinking || 'none',
    webSearch: !!d.webSearch,
    webSearchProvider: d.webSearchProvider || 'duckduckgo',
    mcpEnabled: d.mcpEnabled !== false,
  };
}

/* ---------- 供应商 / 模型 ---------- */
export function builtinProviders() {
  // 与 server/chat/providers.js 保持一致的目录(前端冗余一份用于即时渲染)
  return [
    { id: 'opencode-go', name: 'OpenCode Go', kind: 'openai', multimodal: true },
    { id: 'openai', name: 'OpenAI', kind: 'openai', multimodal: true },
    { id: 'anthropic', name: 'Claude (Anthropic)', kind: 'anthropic', multimodal: true },
    { id: 'gemini', name: 'Gemini (Google)', kind: 'openai', multimodal: true },
    { id: 'grok', name: 'Grok (xAI)', kind: 'openai', multimodal: true },
    { id: 'groq', name: 'Groq', kind: 'openai', multimodal: false },
    { id: 'huggingface', name: 'Hugging Face', kind: 'openai', multimodal: false },
    { id: 'cerebras', name: 'Cerebras', kind: 'openai', multimodal: false },
    { id: 'openrouter', name: 'OpenRouter', kind: 'openai', multimodal: true },
    { id: 'deepseek', name: 'DeepSeek', kind: 'openai', multimodal: false },
    { id: 'kimi', name: 'Kimi (Moonshot)', kind: 'openai', multimodal: true },
    { id: 'glm', name: 'GLM (智谱)', kind: 'openai', multimodal: true },
    { id: 'qwen', name: 'Qwen (通义千问)', kind: 'openai', multimodal: true },
    { id: 'siliconflow', name: '硅基流动 (SiliconFlow)', kind: 'openai', multimodal: true },
    { id: 'mistral', name: 'Mistral', kind: 'openai', multimodal: false },
    { id: 'perplexity', name: 'Perplexity', kind: 'openai', multimodal: false },
    { id: 'cohere', name: 'Cohere', kind: 'openai', multimodal: false },
    { id: 'together', name: 'Together AI', kind: 'openai', multimodal: false },
    { id: 'fireworks', name: 'Fireworks AI', kind: 'openai', multimodal: false },
    { id: 'ollama', name: 'Ollama (本地)', kind: 'openai', multimodal: false, local: true },
    { id: 'lmstudio', name: 'LM Studio (本地)', kind: 'openai', multimodal: false, local: true },
  ];
}
export function customProviders() {
  return (state.config && state.config.providers) || [];
}
export function allProviders() {
  return builtinProviders().concat(
    customProviders().map((p) => ({
      id: p.id, name: p.name, kind: p.kind, multimodal: p.multimodal, custom: true,
    }))
  );
}
export function providerById(id) {
  const list = allProviders();
  for (let i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
  return null;
}
export function providerModels(providerId) {
  let models = (state.models[providerId] && state.models[providerId].list) || [];
  if (!models.length && state.config && state.config.providers) {
    const c = customProviders().filter((p) => p.id === providerId)[0];
    if (c && c.models) models = c.models;
  }
  return models;
}
export function providerKey(id) {
  return (state.secrets && state.secrets.providerKeys && state.secrets.providerKeys[id]) || '';
}
