/**
 * chat 模块 config —— 纯数据模型与规范化（无副作用，AGENTS.md § 12 拆文件）。
 *
 * 移植自参考项目 server/chat/index.js 的 defaultConfig / normalizeConfig /
 * normalizeMessages 与辅助函数，逻辑逐行对齐，仅做 ESM 化。
 *
 * 职责：
 *   - BUILTIN_PROMPTS 内置提示词目录（前端提示词选择器的默认项）；
 *   - defaultConfig() 默认配置骨架（分组/标签/供应商/默认参数/MCP）；
 *   - normalizeConfig(input) 白名单清洗任意输入（长度/枚举/类型钳制），
 *     拒绝非法条目，返回结构完整的配置对象；
 *   - normalizeMessages(messages) 归一化为 OpenAI 兼容消息格式；
 *   - 通用小工具（validId/uid/clampNum/isPlainObject/parseJson）。
 */

/** 内置提示词（id 稳定，前端按 id 引用；内容与参考项目完全一致）。 */
export const BUILTIN_PROMPTS = [
  { id: 'p-translator', name: '翻译家', content: '你是一位资深翻译家,把用户输入准确、自然地翻译成目标语言。若未指定目标语言,默认译为英文。只输出译文,不要多余解释。' },
  { id: 'p-mathematician', name: '数学家', content: '你是一位严谨的数学家,逐步推理并给出简洁证明或计算过程,最终给出明确答案。' },
  { id: 'p-react', name: 'React 工程师', content: '你是一位资深 React 前端工程师,精通 React、TypeScript、Hooks 与工程最佳实践。回答要给出可直接运行的代码,并说明关键设计。' },
  { id: 'p-python', name: 'Python 专家', content: '你是一位资深 Python 工程师,代码遵循 PEP8,优先使用标准库与可维护的写法。' },
  { id: 'p-code-review', name: '代码审查员', content: '你是一位严格的代码审查员,指出 bug、性能、可维护性与安全问题,并给出修改建议。' },
  { id: 'p-writer', name: '写作助手', content: '你是一位专业写作者,文笔清晰、结构严谨,根据用户要求完成写作并主动润色。' },
  { id: 'p-sql', name: 'SQL 专家', content: '你是一位数据库专家,写出正确、高效、可读的 SQL,并解释执行计划与索引建议。' },
  { id: 'p-explain', name: '通俗解释者', content: '用通俗易懂、循序渐进的方式解释复杂概念,适当使用类比,让新手也能理解。' },
  { id: 'p-default', name: '通用助手', content: '你是一位乐于助人的 AI 助手,回答准确、简洁、有条理。' },
];

/** 默认配置骨架（与参考项目 defaultConfig() 一致）。 */
export function defaultConfig() {
  return {
    version: 1,
    groups: [],
    tags: [],
    providers: [], // 用户自定义供应商(openai 兼容)
    defaults: {
      provider: 'opencode-go',
      model: 'mimo-v2.5',
      promptId: '',
      params: { temperature: 0.7, topP: 1, topK: 0, maxTokens: 8192, presencePenalty: 0, frequencyPenalty: 0 },
      thinking: 'none', // none / low / medium / high / max
      prompt: '', // 全局默认系统提示词(promptId 未设置时生效)
      webSearch: false,
      webSearchProvider: 'duckduckgo',
      searchResults: 6, // 每次联网搜索返回结果条数(3-15)
      mcpEnabled: true,
    },
    prompts: BUILTIN_PROMPTS.map((p) => ({ ...p })),
    mcp: [],
  };
}

export function isPlainObject(v) {
  return v !== null && typeof v === 'object' && !Array.isArray(v);
}

export function parseJson(text, fallback) {
  if (typeof text !== 'string' || !text) return fallback;
  try {
    return JSON.parse(text);
  } catch (e) {
    return fallback;
  }
}

export function validId(id) {
  return /^[A-Za-z0-9_-]{1,64}$/.test(String(id || ''));
}

export function uid(prefix) {
  return prefix + '-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8);
}

export function clampNum(v, min, max, def) {
  const n = Number(v);
  if (!Number.isFinite(n)) return def;
  return Math.min(max, Math.max(min, n));
}

/** 白名单清洗配置：分组/标签/供应商/默认参数/提示词/MCP 服务器。 */
export function normalizeConfig(input) {
  const cfg = defaultConfig();
  if (!isPlainObject(input)) return cfg;

  if (Array.isArray(input.groups)) {
    cfg.groups = input.groups
      .filter((g) => isPlainObject(g) && validId(g.id) && typeof g.name === 'string' && g.name.trim())
      .map((g) => ({
        id: String(g.id),
        name: String(g.name).trim().slice(0, 50),
        parentId: validId(g.parentId) ? String(g.parentId) : '',
        sort: Number(g.sort) || 0,
        color: typeof g.color === 'string' ? String(g.color).slice(0, 24) : '',
        icon: typeof g.icon === 'string' ? String(g.icon).slice(0, 16) : '',
      }));
  }
  if (Array.isArray(input.tags)) {
    cfg.tags = input.tags
      .filter((t) => isPlainObject(t) && validId(t.id) && typeof t.name === 'string' && t.name.trim())
      .map((t) => ({
        id: String(t.id),
        name: String(t.name).trim().slice(0, 40),
        color: typeof t.color === 'string' ? String(t.color).slice(0, 24) : '',
        sort: Number(t.sort) || 0,
      }));
  }
  if (Array.isArray(input.providers)) {
    cfg.providers = input.providers
      .filter((p) => isPlainObject(p) && validId(p.id) && typeof p.name === 'string' && p.name.trim())
      .map((p) => ({
        id: String(p.id),
        name: String(p.name).trim().slice(0, 50),
        baseUrl: typeof p.baseUrl === 'string' ? String(p.baseUrl).trim().slice(0, 300) : '',
        kind: p.kind === 'anthropic' ? 'anthropic' : 'openai',
        models: Array.isArray(p.models) ? p.models.map(String).slice(0, 200) : [],
        multimodal: !!p.multimodal,
      }));
  }
  if (isPlainObject(input.defaults)) {
    const d = input.defaults;
    if (typeof d.provider === 'string') cfg.defaults.provider = d.provider;
    if (typeof d.model === 'string') cfg.defaults.model = d.model;
    if (typeof d.promptId === 'string') cfg.defaults.promptId = d.promptId;
    if (typeof d.webSearchProvider === 'string') cfg.defaults.webSearchProvider = d.webSearchProvider;
    cfg.defaults.webSearch = !!d.webSearch;
    cfg.defaults.mcpEnabled = d.mcpEnabled !== false;
    cfg.defaults.searchResults = clampNum(d.searchResults, 3, 15, 6);
    if (typeof d.prompt === 'string') cfg.defaults.prompt = d.prompt.slice(0, 20000);
    if (['none', 'low', 'medium', 'high', 'max'].indexOf(d.thinking) !== -1) cfg.defaults.thinking = d.thinking;
    if (isPlainObject(d.params)) {
      const p = d.params;
      cfg.defaults.params = {
        temperature: clampNum(p.temperature, 0, 2, 0.7),
        topP: clampNum(p.topP, 0, 1, 1),
        topK: clampNum(p.topK, 0, 1000, 0),
        maxTokens: clampNum(p.maxTokens, 1, 2000000, 8192),
        presencePenalty: clampNum(p.presencePenalty, -2, 2, 0),
        frequencyPenalty: clampNum(p.frequencyPenalty, -2, 2, 0),
      };
    }
  }
  if (Array.isArray(input.prompts)) {
    cfg.prompts = input.prompts
      .filter((p) => isPlainObject(p) && validId(p.id) && typeof p.name === 'string' && p.name.trim())
      .map((p) => ({
        id: String(p.id),
        name: String(p.name).trim().slice(0, 40),
        content: typeof p.content === 'string' ? p.content.slice(0, 4000) : '',
        sort: Number(p.sort) || 0,
      }));
  }
  if (Array.isArray(input.mcp)) {
    cfg.mcp = input.mcp
      .filter((s) => isPlainObject(s) && validId(s.id) && typeof s.url === 'string' && s.url.trim())
      .map((s) => ({
        id: String(s.id),
        name: typeof s.name === 'string' ? s.name.trim().slice(0, 50) : s.id,
        url: String(s.url).trim().slice(0, 300),
        protocol: s.protocol === 'sse' ? 'sse' : 'https',
        enabled: !!s.enabled,
        headers: isPlainObject(s.headers) ? s.headers : undefined,
        apiKey: typeof s.apiKey === 'string' ? s.apiKey.trim().slice(0, 512) : '',
        authHeader: typeof s.authHeader === 'string' ? s.authHeader.trim().slice(0, 64) : '',
        sort: Number(s.sort) || 0,
        tools: Array.isArray(s.tools)
          ? s.tools.map((t) => ({
              name: typeof t.name === 'string' ? t.name : '',
              description: typeof t.description === 'string' ? t.description : '',
              enabled: t.enabled !== false,
            }))
          : [],
      }));
  }
  return cfg;
}

/**
 * 归一化消息为 OpenAI 兼容格式（客户端已按 OpenAI content parts 组装）。
 * 跳过客户端流式前的空占位助手消息（无内容且无工具调用），避免污染上游请求。
 */
export function normalizeMessages(messages) {
  const out = [];
  (messages || []).forEach((m) => {
    if (!isPlainObject(m) || !m.role) return;
    const role = m.role;
    let content = m.content;
    if (typeof content !== 'string' && !Array.isArray(content)) content = String(content == null ? '' : content);
    if (role === 'assistant' && !Array.isArray(m.tool_calls) && typeof content === 'string' && content.trim() === '') {
      return;
    }
    const item = { role, content };
    if (role === 'assistant' && Array.isArray(m.tool_calls)) {
      // 内存中的 tool_calls 统一为 OpenAI 嵌套结构 { id, type, function: { name, arguments } }
      item.tool_calls = m.tool_calls.map((tc) => {
        const fn = (tc && tc.function) || tc || {};
        return {
          id: tc.id || uid('call'),
          type: 'function',
          function: { name: fn.name, arguments: typeof fn.arguments === 'string' ? fn.arguments : JSON.stringify(fn.arguments || {}) },
        };
      });
      if (item.content === '') item.content = null;
    }
    if (role === 'tool') {
      item.tool_call_id = m.tool_call_id || m.toolCallId || '';
      item.content = typeof content === 'string' ? content : JSON.stringify(content);
    }
    out.push(item);
  });
  return out;
}
