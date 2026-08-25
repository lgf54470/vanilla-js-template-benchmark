/**
 * chat 模块 service —— 聊天核心编排（配置/密钥存取 + 会话 CRUD + 流式代理）。
 *
 * 移植自参考项目 server/chat/index.js（createChat），按本项目分层适配：
 *   - DB 访问全部下沉到 repository（AGENTS.md § 5 红线：module 内唯一可调用 db adapter 的文件）；
 *   - 纯数据模型 / 规范化在 ./config.js，流式编排在 ./stream-chat.js（AGENTS.md § 12 拆文件）；
 *   - secrets（供应商 API Key / 搜索 Key）整块加密落库，MCP 服务器与设置页共享
 *     app_settings llm:mcp（global 作用域，参考项目 scope.js 语义）。
 *
 * 职责：
 *   1. 存取聊天配置与密钥（chat_config：config 明文 / secrets 加密，按工作空间隔离；
 *      供应商 API Key 与搜索 Key 均加密；MCP 列表同步落全局 llm:mcp）；
 *   2. 供应商解析（内置目录 + 用户自定义）+ 模型列表 / 余额 / MCP 工具发现；
 *   3. 会话 CRUD（chat_conversations，消息 JSON 内嵌，按工作空间隔离）；
 *   4. 流式补全代理（SSE 统一事件，工具调用循环），见 stream-chat.js。
 */

import { providerById, builtinProviders } from './providers.js';
import { createMcpClient } from './mcp.js';
import { webSearch } from './search.js';
import { streamChat as runStreamChat } from './stream-chat.js';
import {
  defaultConfig,
  isPlainObject,
  normalizeConfig,
  parseJson,
  validId,
  uid,
  clampNum,
} from './config.js';

/** 批量删除 ids 上限（防恶意超大请求；参考项目无上限，此处按黄金法则 13 设界）。 */
const MAX_DELETE_IDS = 200;

/**
 * @param {object} deps 依赖注入
 * @param {object} deps.repository createChatRepository(db) 的结果
 * @param {function} deps.encrypt 敏感值加密（async，core/crypto）
 * @param {function} deps.decrypt 敏感值解密（async，core/crypto）
 * @param {function} [deps.fetchImpl] fetch 实现（缺省回退全局 fetch）
 * @param {object} [deps.logger]
 */
export function createChatService(deps) {
  const { repository, encrypt, decrypt } = deps;
  const fetchImpl = deps.fetchImpl || (typeof fetch === 'function' ? fetch : null);
  if (!fetchImpl) throw new Error('chat 需要 fetch 实现');
  const log = deps.logger || { info() {}, warn() {}, error() {} };
  const mcp = createMcpClient({ fetchImpl });

  /* ---------- 配置存取 ---------- */

  /** 读取全局大模型设置（app_settings llm:* 前缀，global 作用域，敏感键解密）。 */
  async function loadGlobalLlm() {
    const global = await repository.loadGlobalLlm();
    const out = {};
    for (const key of Object.keys(global)) {
      const entry = global[key];
      out[key] = entry.isEncrypted ? ((await entry.reveal()) || '') : entry.value;
    }
    return out;
  }

  /** 全量状态：合并全局 llm:* 与模块级 chat_config，返回 { config, secrets }。 */
  async function loadAll() {
    const ws = await repository.resolveWorkspaceId();
    const global = await loadGlobalLlm();
    const row = await repository.loadConfig(ws);
    const local = parseJson(row && row.config, null);

    // 合并:全局 llm:* 作为供应商 / MCP / 默认参数 / API Key 的权威来源,
    // 聊天模块级 config(chat_config)只保留分组/标签/提示词,并可覆盖默认参数。
    const gProviders = parseJson(global['llm:providers'], null);
    const gMcp = parseJson(global['llm:mcp'], null);
    const gDefaults = parseJson(global['llm:defaults'], null);
    const gKeys = parseJson(global['llm:apikeys'], null);
    const gOverrides = parseJson(global['llm:overrides'], null);
    const gSearch = parseJson(global['llm:search'], null);
    const gSearchKeys = parseJson(global['llm:searchKeys'], null);
    const merged = isPlainObject(local) ? Object.assign({}, local) : defaultConfig();
    if (Array.isArray(gProviders)) merged.providers = gProviders;
    if (Array.isArray(gMcp)) merged.mcp = gMcp;
    if (isPlainObject(gDefaults)) {
      // 模块级 defaults 优先,全局仅在模块未设置时作为默认继承;
      // 会话级覆盖仍按会话保存在 chat_conversations 中,优先级最高。
      merged.defaults = Object.assign({}, gDefaults, merged.defaults || {});
    }
    const config = normalizeConfig(merged);
    if (isPlainObject(gOverrides)) config.providerOverrides = gOverrides;
    if (isPlainObject(gSearch)) {
      if (typeof gSearch.provider === 'string' && gSearch.provider) {
        config.defaults.webSearchProvider = gSearch.provider;
        merged.defaults.webSearchProvider = gSearch.provider;
      }
      if (Number(gSearch.results)) {
        config.defaults.searchResults = clampNum(gSearch.results, 3, 15, 6);
        merged.defaults.searchResults = config.defaults.searchResults;
      }
    }

    let secrets = row && row.secrets ? parseJson(await decrypt(row.secrets), {}) : {};
    if (!isPlainObject(secrets)) secrets = {};
    if (!isPlainObject(secrets.providerKeys)) secrets.providerKeys = {};
    if (!isPlainObject(secrets.searchKeys)) secrets.searchKeys = {};
    if (isPlainObject(gKeys)) secrets.providerKeys = Object.assign({}, secrets.providerKeys, gKeys);
    // 联网搜索全局 API Key（设置页「联网搜索」写入，加密存储）合并进 secrets.searchKeys
    if (isPlainObject(gSearchKeys)) secrets.searchKeys = Object.assign({}, secrets.searchKeys, gSearchKeys);

    // MCP 服务器 apiKey 不落明文 config（AGENTS.md § 8/§ 9：大模型 API Key 必须加密）：
    // 保存时拆入加密 secrets.mcpKeys，加载时按服务器 id 回填，线协议与参考项目完全一致
    // （config.mcp[].apiKey 在 /api/chat/state 返回中保持可见，编辑弹窗可回显）。
    if (!isPlainObject(secrets.mcpKeys)) secrets.mcpKeys = {};
    (config.mcp || []).forEach((s) => {
      // 落库时 config.mcp[].apiKey 已被剔除（见 saveAll），此处按服务器 id 回填密文密钥
      if (secrets.mcpKeys[s.id]) s.apiKey = secrets.mcpKeys[s.id];
    });
    return { config, secrets };
  }

  /** 保存配置与密钥（config 规范化 + secrets 清洗加密落库 + llm:mcp 落全局）。 */
  async function saveAll(payload) {
    if (!isPlainObject(payload)) throw new Error('需要 { config, secrets }');
    const config = normalizeConfig(payload.config);
    const secrets = isPlainObject(payload.secrets) ? payload.secrets : {};
    const providerKeys = isPlainObject(secrets.providerKeys) ? secrets.providerKeys : {};
    const searchKeys = isPlainObject(secrets.searchKeys) ? secrets.searchKeys : {};
    const cleanProviderKeys = {};
    Object.keys(providerKeys).forEach((k) => {
      if (typeof providerKeys[k] === 'string' && providerKeys[k]) cleanProviderKeys[k] = providerKeys[k].slice(0, 512);
    });
    const cleanSearchKeys = {};
    Object.keys(searchKeys).forEach((k) => {
      if (typeof searchKeys[k] === 'string' && searchKeys[k]) cleanSearchKeys[k] = searchKeys[k].slice(0, 512);
    });
    // MCP 服务器 apiKey 拆入加密 secrets（AGENTS.md § 8/§ 9），明文 config 不含任何密钥；
    // 落库前从 config.mcp 剔除 apiKey，加载时按 id 回填（见 loadAll）。
    const mcpKeys = {};
    (config.mcp || []).forEach((s) => {
      if (typeof s.apiKey === 'string' && s.apiKey) mcpKeys[s.id] = s.apiKey.slice(0, 512);
      delete s.apiKey;
    });
    const cleanSecrets = { providerKeys: cleanProviderKeys, searchKeys: cleanSearchKeys, mcpKeys };
    const ws = await repository.resolveWorkspaceId();
    await repository.upsertConfig(ws, JSON.stringify(config), await encrypt(JSON.stringify(cleanSecrets)), new Date().toISOString());
    // MCP 服务器及其启用状态(含每个工具的开关)是全局设置(app_settings llm:mcp,
    // 与设置页共享同一份数据)。聊天模块通过 /api/chat/config 保存时必须同样落全局,
    // 否则 loadAll 会用全局 llm:mcp(可能是空数组)覆盖 chat_config 里的 MCP,刷新即丢失。
    await repository.upsertGlobalSetting('llm:mcp', JSON.stringify(config.mcp || []));
    // 响应侧回填 apiKey（与参考项目响应一致：config.mcp[].apiKey 可见）；落库已是密文。
    (config.mcp || []).forEach((s) => {
      if (mcpKeys[s.id]) s.apiKey = mcpKeys[s.id];
    });
    log.info('chat config saved', { workspace: ws });
    return { config, secrets: cleanSecrets };
  }

  /* ---------- 供应商解析 ---------- */

  function resolveProvider(config, providerId) {
    const builtin = providerById(providerId);
    if (builtin) return builtin;
    const customs = config.providers || [];
    for (let i = 0; i < customs.length; i++) {
      if (customs[i].id === providerId) return customs[i];
    }
    return null;
  }

  /** 供应商目录（内置，供前端选择器渲染）。 */
  function listCatalog() {
    return builtinProviders();
  }

  /** 查询供应商余额（OpenAI 兼容 /user/balance 或 billing credit_grants 端点）。 */
  async function checkBalance(providerId, apiKey) {
    const { config } = await loadAll();
    const provider = resolveProvider(config, providerId);
    if (!provider) throw new Error('未知供应商: ' + providerId);
    const key = apiKey || '';
    const base = (provider.baseUrl || '').replace(/\/+$/, '');
    if (provider.kind === 'anthropic') {
      throw new Error('该供应商暂不支持公开余额查询');
    }
    if (!key) throw new Error('未配置 API Key,无法查询余额');
    const attempts = [
      { url: base + '/user/balance', kind: 'balance' },
      { url: base + '/dashboard/billing/credit_grants', kind: 'grants' },
    ];
    let lastErr = '';
    for (const a of attempts) {
      try {
        const res = await fetchImpl(a.url, { headers: { Authorization: 'Bearer ' + key } });
        if (!res.ok) {
          lastErr = 'HTTP ' + res.status;
          continue;
        }
        const data = await res.json();
        if (a.kind === 'balance') {
          const infos = data.balance_infos || [];
          const total = infos
            .map((i) => Number(i.total_balance) || 0)
            .reduce((x, y) => x + y, 0);
          const currency = (infos[0] && infos[0].currency) || '';
          if (infos.length || data.is_available != null) {
            return { providerId, balance: total, currency, raw: data };
          }
          lastErr = '未知响应结构';
          continue;
        }
        const avail = data.total_available != null ? data.total_available : data.total_granted;
        if (avail != null) {
          return { providerId, balance: Number(avail), currency: 'USD', raw: data };
        }
        lastErr = '未知响应结构';
      } catch (e) {
        lastErr = (e && e.message) || String(e);
      }
    }
    throw new Error('查询余额失败: ' + lastErr);
  }

  /** 拉取 MCP 服务器工具列表（tools/list）。 */
  async function listMcpTools(input) {
    const server = {
      url: String((input && input.url) || '').trim(),
      protocol: (input && input.protocol === 'sse') ? 'sse' : 'https',
      headers: (input && isPlainObject(input.headers)) ? input.headers : undefined,
      apiKey: (input && typeof input.apiKey === 'string') ? input.apiKey : '',
      authHeader: (input && typeof input.authHeader === 'string') ? input.authHeader : '',
    };
    if (!server.url) throw new Error('MCP URL 必填');
    server.headers = mcpHeaders(server);
    return mcp.listTools(server);
  }

  /** 获取供应商模型列表（/models）。 */
  async function listModels(providerId, apiKey) {
    const { config } = await loadAll();
    const provider = resolveProvider(config, providerId);
    if (!provider) throw new Error('未知供应商: ' + providerId);
    const key = apiKey || '';
    let url = (provider.baseUrl || '').replace(/\/+$/, '');
    const headers = {};
    if (provider.kind === 'anthropic') {
      url += '/models';
      headers['x-api-key'] = key;
      headers['anthropic-version'] = '2023-06-01';
    } else {
      url += '/models';
      if (key) headers['Authorization'] = 'Bearer ' + key;
    }
    const res = await fetchImpl(url, { headers });
    if (!res.ok) {
      const text = await res.text().catch(() => '');
      let msg = text;
      try {
        msg = (JSON.parse(text) && JSON.parse(text).error && JSON.parse(text).error.message) || text;
      } catch (e) {
        /* ignore */
      }
      throw new Error('获取模型列表失败(' + res.status + '): ' + String(msg || '').slice(0, 200));
    }
    const data = await res.json();
    const list = (data && data.data) || [];
    const models = list
      .map((m) => String(m.id || m.name || ''))
      .filter(Boolean)
      .sort();
    return { providerId, models };
  }

  /* ---------- 会话 CRUD ---------- */

  function rowToConversation(row) {
    if (!row) return null;
    return {
      id: row.id,
      title: row.title || '',
      groupId: row.group_id || '',
      tagIds: parseJson(row.tag_ids, []),
      favorite: !!row.favorite,
      pinned: !!row.pinned,
      archived: !!row.archived,
      provider: row.provider || '',
      model: row.model || '',
      promptId: row.prompt_id || '',
      params: parseJson(row.params, {}),
      messages: parseJson(row.messages, []),
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
  }

  function previewOf(conv) {
    const msgs = conv.messages || [];
    for (let i = msgs.length - 1; i >= 0; i--) {
      const m = msgs[i];
      let text = '';
      if (typeof m.content === 'string') text = m.content;
      else if (Array.isArray(m.content)) {
        text = m.content
          .map((p) => (p && p.text ? p.text : (p && p.type === 'image_url' ? '[图片]' : '')))
          .join(' ');
      } else if (m.toolCalls && m.toolCalls.length) {
        text = '[工具调用] ' + m.toolCalls.map((t) => t.name).join(', ');
      }
      if (text) return { text: String(text).slice(0, 120), role: m.role, updatedAt: m.createdAt || conv.updatedAt };
    }
    return { text: '', role: '', updatedAt: conv.updatedAt };
  }

  function countMessages(messagesJson) {
    const list = parseJson(messagesJson, []);
    return Array.isArray(list) ? list.length : 0;
  }

  /** 会话列表（不含 messages，附预览/计数/角色）。 */
  async function listConversations() {
    const ws = await repository.resolveWorkspaceId();
    const rows = await repository.listConversations(ws);
    return (rows || []).map((row) => {
      const conv = rowToConversation(row);
      const preview = previewOf(conv);
      delete conv.messages;
      conv.preview = preview.text;
      conv.previewRole = preview.role;
      conv.messageCount = countMessages(row.messages);
      return conv;
    });
  }

  /** 单个会话（含 messages）。 */
  async function getConversation(id) {
    const ws = await repository.resolveWorkspaceId();
    const row = await repository.getConversation(ws, id);
    return rowToConversation(row);
  }

  function normalizeConversation(input, existing) {
    const base = existing || {};
    return {
      id: validId(input && input.id) ? String(input.id) : (base.id || uid('conv')),
      title: typeof input.title === 'string' ? input.title.slice(0, 200) : base.title || '',
      groupId: typeof input.groupId === 'string' ? input.groupId : base.groupId || '',
      tagIds: Array.isArray(input.tagIds) ? input.tagIds.filter(validId).map(String) : base.tagIds || [],
      favorite: input.favorite !== undefined ? !!input.favorite : !!base.favorite,
      pinned: input.pinned !== undefined ? !!input.pinned : !!base.pinned,
      archived: input.archived !== undefined ? !!input.archived : !!base.archived,
      provider: typeof input.provider === 'string' ? input.provider : base.provider || '',
      model: typeof input.model === 'string' ? input.model : base.model || '',
      promptId: typeof input.promptId === 'string' ? input.promptId : base.promptId || '',
      params: isPlainObject(input.params) ? input.params : (base.params || {}),
      messages: Array.isArray(input.messages) ? input.messages : base.messages || [],
    };
  }

  /** 新建/更新会话（upsert；id 未提供时生成，保留既有 created_at）。 */
  async function upsertConversation(input) {
    if (!isPlainObject(input)) throw new Error('需要 conversation 对象');
    const existing = validId(input.id) ? await getConversation(input.id) : null;
    const c = normalizeConversation(input, existing);
    const ws = await repository.resolveWorkspaceId();
    const now = new Date().toISOString();
    await repository.upsertConversation(ws, c, existing ? existing.createdAt : now, now);
    log.info('conversation saved', { conversationId: c.id, workspace: ws });
    return getConversation(c.id);
  }

  /** 批量删除会话（ids 上限 200，黄金法则 13）。 */
  async function deleteConversations(ids) {
    if (!Array.isArray(ids) || !ids.length) throw new Error('需要 ids 数组');
    const clean = ids.filter(validId).slice(0, MAX_DELETE_IDS);
    const ws = await repository.resolveWorkspaceId();
    const result = await repository.deleteConversations(ws, clean);
    log.info('conversations deleted', { removed: result.removed, workspace: ws });
    return { removed: result.removed };
  }

  /* ---------- 流式对话 ---------- */

  /** 流式补全代理（SSE 统一事件，工具调用循环在 stream-chat.js）。 */
  async function streamChat(payload, ctx) {
    ctx = ctx || {};
    const onEvent = ctx.onEvent || (() => {});
    const { config, secrets } = await loadAll();
    const provider = resolveProvider(config, payload.providerId || config.defaults.provider);
    if (!provider) {
      onEvent({ type: 'error', message: '未知供应商,请在右侧参数面板选择或新增供应商' });
      return { text: '', thinking: '' };
    }
    return runStreamChat({ config, secrets, provider, payload, mcp, webSearch, fetchImpl }, ctx);
  }

  return {
    defaultConfig,
    loadAll,
    saveAll,
    resolveProvider,
    listCatalog,
    listModels,
    checkBalance,
    listMcpTools,
    listConversations,
    getConversation,
    upsertConversation,
    deleteConversations,
    streamChat,
  };
}

/** 组装 MCP 请求头（供 listMcpTools 使用；与 stream-chat.js 共用实现）。 */
function mcpHeaders(s) {
  const h = Object.assign({}, isPlainObject(s && s.headers) ? s.headers : {});
  const key = s && typeof s.apiKey === 'string' ? s.apiKey.trim() : '';
  if (key) {
    const name = s && typeof s.authHeader === 'string' && s.authHeader.trim() ? s.authHeader.trim() : 'Authorization';
    const val = name.toLowerCase() === 'authorization' && !/^bearer\s/i.test(key) ? 'Bearer ' + key : key;
    h[name] = val;
  }
  return h;
}
