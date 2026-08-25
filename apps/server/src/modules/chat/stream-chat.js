/**
 * chat 模块 stream-chat —— 流式对话编排（工具调用循环）。
 *
 * 移植自参考项目 server/chat/index.js 的 streamChat / executeTool / 工具定义部分，
 * 逐行对齐。config / secrets 由调用方（service）注入，本文件不碰 DB。
 *
 * 统一 SSE 事件（每行 data: <json>）：
 *   {type:'start'} {type:'delta',text} {type:'thinking',text}
 *   {type:'tool_start',id,name} {type:'tool_arg',id,text}
 *   {type:'tool_end',id,name,args}
 *   {type:'tool_result',id,name,ok,output,error}
 *   {type:'done',finishReason,usage} {type:'error',message}
 */

import { clampNum, isPlainObject } from './config.js';
import { streamOnce } from './stream.js';

export const MAX_TOOL_LOOPS = 8;

const WEB_SEARCH_TOOL = {
  type: 'function',
  function: {
    name: 'web_search',
    description: 'Search the live web and return top results (titles, URLs and snippets).',
    parameters: {
      type: 'object',
      properties: { query: { type: 'string', description: 'Search query' } },
      required: ['query'],
    },
  },
};

/** 组装 MCP 请求头:自定义 headers + API Key(默认 Bearer 到 Authorization) */
export function mcpHeaders(s) {
  const h = Object.assign({}, isPlainObject(s && s.headers) ? s.headers : {});
  const key = s && typeof s.apiKey === 'string' ? s.apiKey.trim() : '';
  if (key) {
    const name = s && typeof s.authHeader === 'string' && s.authHeader.trim() ? s.authHeader.trim() : 'Authorization';
    const val = name.toLowerCase() === 'authorization' && !/^bearer\s/i.test(key) ? 'Bearer ' + key : key;
    h[name] = val;
  }
  return h;
}

/** 启用的 MCP 服务器 → 工具定义（openai tools 形状） */
export function mcpToolDefs(config, servers) {
  const defs = [];
  servers
    .slice()
    .sort((a, b) => (a.sort || 0) - (b.sort || 0))
    .forEach((s) => {
      if (!s.enabled) return;
      (s.tools || []).forEach((t) => {
        if (!t.name) return;
        if (t.enabled === false) return;
        defs.push({
          type: 'function',
          function: {
            name: t.name,
            description: t.description || t.name,
            parameters: { type: 'object', properties: {}, additionalProperties: true },
          },
        });
      });
    });
  return defs;
}

/** 执行单个工具调用(名称 → MCP 工具 / 联网搜索) */
export async function executeTool(mcp, webSearchFn, config, secrets, name, args, opts) {
  if (name === 'web_search') {
    const provider = opts.searchProvider || config.defaults.webSearchProvider || 'duckduckgo';
    const keys = secrets.searchKeys || {};
    const data = await webSearchFn({}, provider, args.query, keys, { results: opts.searchResults });
    return { ok: true, output: JSON.stringify(data.results), raw: data };
  }
  // 在启用的 MCP 服务器中查找工具
  for (const s of config.mcp) {
    if (!s.enabled) continue;
    const hit = (s.tools || []).find((t) => t.name === name && t.enabled !== false);
    if (hit) {
      const r = await mcp.callTool({ url: s.url, protocol: s.protocol, headers: mcpHeaders(s) }, name, args);
      return { ok: r.ok, output: r.ok ? r.result : (r.error || '工具调用失败'), raw: r.raw || r.result };
    }
  }
  return { ok: false, output: '未启用的工具: ' + name };
}

/**
 * 流式对话（含工具调用循环）。
 * @param {object} opts
 * @param {object} opts.config 已合并配置（loadAll 结果）
 * @param {object} opts.secrets 已解密的密钥
 * @param {object} opts.provider resolveProvider() 结果
 * @param {object} opts.payload 请求体（providerId/model/messages/params/thinking/webSearch/...）
 * @param {object} opts.mcp createMcpClient() 实例
 * @param {function} opts.webSearch webSearch 函数（与 search.js 同签名）
 * @param {function} opts.fetchImpl fetch 实现（Node ≥18 / Worker 通用）
 * @param {object} [opts.ctx] { onEvent, signal, isAborted }
 */
export async function streamChat({ config, secrets, provider, payload, mcp, webSearch, fetchImpl }, ctx) {
  ctx = ctx || {};
  const onEvent = ctx.onEvent || (() => {});
  const signal = ctx.signal || null;
  const isAborted = ctx.isAborted || (() => false);

  const apiKey = (secrets.providerKeys && secrets.providerKeys[provider.id]) || payload.apiKey || '';
  if (provider.kind !== 'anthropic' && provider.id !== 'ollama' && provider.id !== 'lmstudio' && !apiKey) {
    // 仅本地供应商允许无 Key；其余给出明确提示
    onEvent({ type: 'error', message: '供应商 ' + provider.name + ' 未配置 API Key,请在参数面板填写' });
    return { text: '', thinking: '' };
  }

  const providerOverrides = (config.providerOverrides && config.providerOverrides[provider.id]) || {};
  const params = Object.assign(
    {},
    config.defaults.params,
    isPlainObject(providerOverrides) ? providerOverrides : {},
    isPlainObject(payload.params) ? payload.params : {}
  );
  const thinking = payload.thinking || config.defaults.thinking || 'none';
  const webSearchOn = payload.webSearch !== undefined ? !!payload.webSearch : !!config.defaults.webSearch;
  const searchResults = payload.searchResults != null ? clampNum(payload.searchResults, 3, 15, 6) : config.defaults.searchResults;
  const mcpOn = payload.mcpEnabled !== undefined ? !!payload.mcpEnabled : config.defaults.mcpEnabled !== false;

  const toolDefs = [];
  if (mcpOn) toolDefs.push.apply(toolDefs, mcpToolDefs(config, config.mcp));
  if (webSearchOn) toolDefs.push(WEB_SEARCH_TOOL);

  const promptId = payload.promptId || config.defaults.promptId;
  const messages = [];
  let systemPrompt = '';
  if (promptId) {
    const prompt = (config.prompts || []).find((p) => p.id === promptId);
    if (prompt && prompt.content) systemPrompt = prompt.content;
  } else if (typeof config.defaults.prompt === 'string' && config.defaults.prompt.trim()) {
    systemPrompt = config.defaults.prompt;
  }
  if (systemPrompt) messages.push({ role: 'system', content: systemPrompt });
  (payload.messages || []).forEach((m) => messages.push(m));

  onEvent({ type: 'start' });
  let accText = '';
  let accThinking = '';

  for (let loop = 0; loop < MAX_TOOL_LOOPS; loop++) {
    if (isAborted()) break;
    const res = await streamOnce(fetchImpl, provider, apiKey, {
      providerId: provider.id,
      model: payload.model || config.defaults.model,
      messages,
      params,
      thinking,
      tools: toolDefs.length ? toolDefs : undefined,
    }, onEvent, signal);

    accText += res.text;
    accThinking += res.thinking;
    const hasTools = res.toolCalls && res.toolCalls.length;
    const isToolFinish =
      res.finishReason === 'tool_calls' || res.finishReason === 'tool_use' || (hasTools && res.finishReason !== 'stop');

    if (!hasTools || !isToolFinish) {
      onEvent({ type: 'done', finishReason: res.finishReason, usage: res.usage });
      return { text: accText, thinking: accThinking, finishReason: res.finishReason };
    }

    // 工具调用循环:先回填 assistant tool_calls 消息,再执行并回填结果
    const assistantMsg = {
      role: 'assistant',
      content: res.text || null,
      tool_calls: res.toolCalls.map((tc) => ({ id: tc.id, type: 'function', function: { name: tc.name, arguments: tc.arguments || '{}' } })),
    };
    messages.push(assistantMsg);

    for (const tc of res.toolCalls) {
      if (isAborted()) break;
      let args = tc.args;
      if (tc.arguments && typeof tc.arguments === 'string') {
        try {
          args = JSON.parse(tc.arguments);
        } catch (e) {
          args = { __raw: tc.arguments };
        }
      }
      onEvent({ type: 'tool_end', id: tc.id, name: tc.name, args });
      const r = await executeTool(mcp, webSearch, config, secrets, tc.name, args || {}, {
        searchProvider: payload.webSearchProvider,
        searchResults,
      });
      onEvent({
        type: 'tool_result',
        id: tc.id,
        name: tc.name,
        ok: r.ok,
        output: r.output,
        error: r.error,
      });
      messages.push({
        role: 'tool',
        tool_call_id: tc.id,
        content: r.ok ? r.output : 'ERROR: ' + (r.error || r.output),
      });
    }
  }
  onEvent({ type: 'done', finishReason: 'max_loops' });
  return { text: accText, thinking: accThinking, finishReason: 'max_loops' };
}
