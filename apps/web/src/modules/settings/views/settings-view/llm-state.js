/**
 * settings 大模型子页 — 模块级状态单例 + 纯工具（与 llm-render.js / page-llm.js 共享）。
 *
 * 参考项目每进入页面在 module.js 里持有 LLM 大对象（内存态），这里同样以模块级
 * 单例保留跨挂载状态（进入/离开子页不清空，避免重拉与丢失未保存编辑）。所有
 * 并发/内存态（fetching/busy/form）在页面刷新时重置。
 */

/** 大模型页内存态（与参考项目 module.js 的 LLM 对象逐字段对齐）。 */
export const LLM = {
  providers: [], // 自定义供应商
  mcp: [], // MCP 服务器
  defaults: {}, // 全局默认参数（llm:defaults）
  keys: {}, // providerId -> API Key（llm:apikeys）
  catalog: [], // 内置供应商目录（/api/chat/providers）
  prompts: [], // 提示词库（chat 配置）
  overrides: {}, // llm:overrides — providerId -> { temperature, topP, maxTokens }
  search: {}, // llm:search — { provider, results }
  searchKeys: {}, // llm:searchKeys — 搜索提供商 -> API Key（加密存储）
  providerModels: {}, // llm:providerModels — providerId -> 默认模型
  models: {}, // llm:models — providerId -> 拉取到的模型列表
  loaded: false,
  error: null,
  form: null, // { kind: 'provider'|'mcp', id }
  fetching: {}, // providerId -> bool
  busy: {}, // providerId/mcpId -> bool
};

export function llmParseArr(s) {
  try {
    const v = JSON.parse(s || '[]');
    return Array.isArray(v) ? v : [];
  } catch (e) {
    return [];
  }
}
export function llmParseObj(s) {
  try {
    const v = JSON.parse(s || '{}');
    return v && typeof v === 'object' && !Array.isArray(v) ? v : {};
  } catch (e) {
    return {};
  }
}

export function llmUid(prefix) {
  return (prefix || 'llm') + '-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 7);
}

/** 深层克隆当前状态（保存前生成增量）。 */
export function llmClone() {
  return {
    providers: (LLM.providers || []).slice(),
    mcp: JSON.parse(JSON.stringify(LLM.mcp || [])),
    defaults: JSON.parse(JSON.stringify(LLM.defaults || {})),
    keys: Object.assign({}, LLM.keys || {}),
    overrides: JSON.parse(JSON.stringify(LLM.overrides || {})),
    search: Object.assign({}, LLM.search || {}),
    searchKeys: Object.assign({}, LLM.searchKeys || {}),
    providerModels: Object.assign({}, LLM.providerModels || {}),
    models: JSON.parse(JSON.stringify(LLM.models || {})),
  };
}