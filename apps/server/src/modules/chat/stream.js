/**
 * chat 模块 stream —— 上游流式补全（纯逻辑，无 DB 依赖）。
 *
 * 移植自参考项目 server/chat/index.js 的流式部分，逐行对齐。
 * 职责：
 *   - OpenAI 兼容 / Anthropic 请求体构建（含消息/工具格式翻译、thinking 预算）；
 *   - 上游 fetch + 错误归一化（fetchStream）；
 *   - 通用 SSE 行解析（createSseLineParser）+ 两种流处理（openaiStream / anthropicStream）
 *     归一化为统一事件：{type:'delta'|'thinking'|'tool_start'|'tool_arg'|'tool_end'|'tool_result'|'done'|'error'|'start'}；
 *   - streamOnce(provider, apiKey, o, onEvent, signal) 单次上游补全并累计结果。
 */

import { normalizeMessages, parseJson, uid } from './config.js';

/** thinking 预算（token）→ Anthropic thinking budget_tokens。 */
export function thinkingBudget(level) {
  if (level === 'low') return 1024;
  if (level === 'medium') return 4096;
  if (level === 'high') return 8192;
  if (level === 'max') return 16384;
  return 0;
}

/** OpenAI 兼容请求体 */
export function buildOpenAIBody(o) {
  const body = { model: o.model, messages: normalizeMessages(o.messages), stream: true };
  const p = o.params || {};
  if (p.temperature != null && p.temperature !== '') body.temperature = Number(p.temperature);
  if (p.topP != null && p.topP !== '') body.top_p = Number(p.topP);
  if (p.topK != null && Number(p.topK) > 0) body.top_k = Number(p.topK);
  if (p.maxTokens != null && Number(p.maxTokens) > 0) body.max_tokens = Math.floor(Number(p.maxTokens));
  if (p.presencePenalty != null) body.presence_penalty = Number(p.presencePenalty);
  if (p.frequencyPenalty != null) body.frequency_penalty = Number(p.frequencyPenalty);
  if (o.tools && o.tools.length) {
    body.tools = o.tools;
    body.tool_choice = 'auto';
  }
  if (o.providerId === 'openai' && o.thinking && o.thinking !== 'none') {
    body.reasoning_effort = o.thinking === 'max' ? 'high' : o.thinking;
  }
  return body;
}

/** Anthropic 消息/工具翻译：content parts → blocks */
function anthropicContent(parts, role, toolUses, toolResults) {
  const blocks = [];
  const arr = Array.isArray(parts) ? parts : [{ type: 'text', text: String(parts == null ? '' : parts) }];
  arr.forEach((p) => {
    if (p && p.type === 'image_url' && p.image_url && p.image_url.url) {
      const url = String(p.image_url.url);
      const m = /^data:([^;]+);base64,(.+)$/.exec(url);
      if (m) blocks.push({ type: 'image', source: { type: 'base64', media_type: m[1], data: m[2] } });
    } else if (p && p.type === 'text') {
      blocks.push({ type: 'text', text: String(p.text == null ? '' : p.text) });
    }
  });
  (toolUses || []).forEach((tc) => {
    // 兼容嵌套(OpenAI)与扁平两种 tool_calls 结构
    const fn = (tc && tc.function) || tc || {};
    const rawArgs = fn.arguments != null ? fn.arguments : tc.arguments;
    blocks.push({
      type: 'tool_use',
      id: tc.id || uid('toolu'),
      name: fn.name || tc.name || '',
      input: rawArgs && typeof rawArgs === 'object' ? rawArgs : parseJson(rawArgs, {}),
    });
  });
  (toolResults || []).forEach((tr) => {
    blocks.push({
      type: 'tool_result',
      tool_use_id: tr.tool_call_id || tr.id,
      content: String(tr.content == null ? '' : tr.content),
      is_error: !!tr.is_error,
    });
  });
  return blocks;
}

function anthropicMessages(messages) {
  const out = [];
  const systemParts = [];
  messages.forEach((m) => {
    if (!m || !m.role) return;
    if (m.role === 'system') {
      systemParts.push(typeof m.content === 'string' ? m.content : '');
      return;
    }
    if (m.role === 'tool') {
      out.push({ role: 'user', content: anthropicContent('', null, null, [{ tool_call_id: m.tool_call_id, content: m.content, is_error: false }]) });
      return;
    }
    const content = anthropicContent(m.content, m.role, m.tool_calls, null);
    out.push({ role: m.role === 'assistant' ? 'assistant' : 'user', content });
  });
  return { system: systemParts.join('\n\n'), messages: out };
}

function anthropicTool(t) {
  return { name: t.function.name, description: t.function.description || '', input_schema: t.function.parameters || { type: 'object', properties: {} } };
}

/** Anthropic 请求体（消息/工具/thinking 翻译） */
export function buildAnthropicBody(o) {
  const converted = anthropicMessages(o.messages);
  const maxTokens = Math.max(1, Math.floor(Number(o.params && o.params.maxTokens) || 8192));
  const budget = thinkingBudget(o.thinking);
  const body = {
    model: o.model,
    max_tokens: Math.max(maxTokens, budget + 1024),
    stream: true,
    messages: converted.messages,
  };
  if (converted.system) body.system = converted.system;
  if (o.tools && o.tools.length) body.tools = o.tools.map(anthropicTool);
  if (budget > 0) body.thinking = { type: 'enabled', budget_tokens: budget };
  const p = o.params || {};
  if (p.temperature != null && p.temperature !== '') body.temperature = Math.max(0, Math.min(1, Number(p.temperature)));
  if (p.topP != null && p.topP !== '') body.top_p = Number(p.topP);
  return body;
}

/** 上游 fetch + SSE 迭代 */
async function fetchStream(fetchImpl, url, headers, body, signal) {
  const res = await fetchImpl(url, { method: 'POST', headers, body: JSON.stringify(body), signal });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    let msg = text;
    try {
      const j = JSON.parse(text);
      msg = (j.error && j.error.message) || j.message || text;
    } catch (e) {
      /* ignore */
    }
    const err = new Error(String(msg || 'HTTP ' + res.status).slice(0, 500));
    err.status = res.status;
    throw err;
  }
  if (!res.body || typeof res.body.getReader !== 'function') {
    throw new Error('上游未返回流式响应');
  }
  return res.body.getReader();
}

/** 通用 SSE 行 → JSON 解析器 */
function createSseLineParser(onData, onDone) {
  let buffer = '';
  return function push(chunk) {
    buffer += chunk;
    let idx;
    while ((idx = buffer.indexOf('\n')) !== -1) {
      const line = buffer.slice(0, idx);
      buffer = buffer.slice(idx + 1);
      const t = line.replace(/\r$/, '');
      if (t.indexOf('data:') === 0) {
        const data = t.slice(5).trim();
        if (data === '[DONE]') {
          if (onDone) onDone();
        } else {
          onData(data);
        }
      }
    }
  };
}

/** OpenAI 兼容流处理 → 统一事件 */
export function openaiStream(onEvent) {
  let acc = { text: '', thinking: '', toolCalls: [], finishReason: null, usage: null };
  const calls = {}; // index -> {id,name,arguments}
  const started = {};
  const push = createSseLineParser((data) => {
    let obj;
    try {
      obj = JSON.parse(data);
    } catch (e) {
      return;
    }
    if (obj.usage) acc.usage = obj.usage;
    const choices = obj.choices || [];
    choices.forEach((c) => {
      const delta = c.delta || {};
      if (delta.content) {
        acc.text += delta.content;
        onEvent({ type: 'delta', text: delta.content });
      }
      const reason = delta.reasoning_content || delta.reasoning || delta.thinking || (delta.reasoning_details && delta.reasoning_details.text);
      if (reason) {
        acc.thinking += reason;
        onEvent({ type: 'thinking', text: reason });
      }
      const toolCalls = delta.tool_calls || [];
      toolCalls.forEach((tc) => {
        const idx = tc.index != null ? tc.index : 0;
        if (!calls[idx]) calls[idx] = { id: '', name: '', arguments: '' };
        if (tc.id) calls[idx].id = tc.id;
        if (tc.function) {
          if (tc.function.name) calls[idx].name = (calls[idx].name || '') + tc.function.name;
          if (tc.function.arguments) {
            calls[idx].arguments += tc.function.arguments;
            onEvent({ type: 'tool_arg', id: calls[idx].id || String(idx), text: tc.function.arguments });
          }
        }
        if (!started[idx] && (calls[idx].name || calls[idx].id)) {
          started[idx] = true;
          onEvent({ type: 'tool_start', id: calls[idx].id || String(idx), name: calls[idx].name });
        }
      });
      if (c.finish_reason) acc.finishReason = c.finish_reason;
    });
  });
  return {
    push,
    finish() {
      const list = Object.keys(calls).map((k) => {
        const c = calls[k];
        let args = {};
        try {
          args = c.arguments ? JSON.parse(c.arguments) : {};
        } catch (e) {
          args = { __raw: c.arguments };
        }
        return { id: c.id, name: c.name, arguments: c.arguments, args };
      });
      acc.toolCalls = list;
      return acc;
    },
  };
}

/** Anthropic 流处理 → 统一事件 */
export function anthropicStream(onEvent) {
  let acc = { text: '', thinking: '', toolCalls: [], finishReason: null, usage: null };
  let currentBlock = null;
  const calls = {}; // index -> {id,name,arguments}
  const started = {};
  const push = createSseLineParser((data) => {
    let ev;
    try {
      ev = JSON.parse(data);
    } catch (e) {
      return;
    }
    const type = ev.type;
    if (type === 'message_start') {
      if (ev.message && ev.message.usage) acc.usage = ev.message.usage;
      return;
    }
    if (type === 'content_block_start') {
      const block = ev.content_block || {};
      currentBlock = block;
      if (block.type === 'tool_use') {
        const idx = ev.index != null ? ev.index : 0;
        calls[idx] = { id: block.id || uid('toolu'), name: block.name || '', arguments: '' };
        if (!started[idx]) {
          started[idx] = true;
          onEvent({ type: 'tool_start', id: calls[idx].id, name: calls[idx].name });
        }
      }
      return;
    }
    if (type === 'content_block_delta') {
      const delta = ev.delta || {};
      if (delta.type === 'text_delta' && delta.text) {
        acc.text += delta.text;
        onEvent({ type: 'delta', text: delta.text });
      } else if (delta.type === 'thinking_delta' && delta.thinking) {
        acc.thinking += delta.thinking;
        onEvent({ type: 'thinking', text: delta.thinking });
      } else if (delta.type === 'input_json_delta' && delta.partial_json) {
        const idx = ev.index != null ? ev.index : 0;
        if (calls[idx]) {
          calls[idx].arguments += delta.partial_json;
          onEvent({ type: 'tool_arg', id: calls[idx].id, text: delta.partial_json });
        }
      }
      return;
    }
    if (type === 'message_delta') {
      const d = ev.delta || {};
      if (d.stop_reason) acc.finishReason = d.stop_reason;
      if (d.usage) acc.usage = d.usage;
    }
  });
  return {
    push,
    finish() {
      const list = Object.keys(calls).map((k) => {
        const c = calls[k];
        let args = {};
        try {
          args = c.arguments ? JSON.parse(c.arguments) : {};
        } catch (e) {
          args = { __raw: c.arguments };
        }
        return { id: c.id, name: c.name, arguments: c.arguments, args };
      });
      acc.toolCalls = list;
      return acc;
    },
  };
}

/** 单次上游补全(流式)→ 返回累计结果 */
export async function streamOnce(fetchImpl, provider, apiKey, o, onEvent, signal) {
  const base = (provider.baseUrl || '').replace(/\/+$/, '');
  const isAnthropic = provider.kind === 'anthropic';
  const url = isAnthropic ? base + '/messages' : base + '/chat/completions';
  const headers = {};
  if (isAnthropic) {
    headers['x-api-key'] = apiKey;
    headers['anthropic-version'] = '2023-06-01';
  } else if (apiKey) {
    headers['Authorization'] = 'Bearer ' + apiKey;
  }
  headers['Content-Type'] = 'application/json';
  headers['Accept'] = 'text/event-stream';
  const body = isAnthropic ? buildAnthropicBody(o) : buildOpenAIBody(o);

  const reader = await fetchStream(fetchImpl, url, headers, body, signal);
  const handler = isAnthropic ? anthropicStream(onEvent) : openaiStream(onEvent);
  const decoder = new TextDecoder();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    const chunk = typeof value === 'string' ? value : decoder.decode(value, { stream: true });
    handler.push(chunk);
  }
  return handler.finish();
}
