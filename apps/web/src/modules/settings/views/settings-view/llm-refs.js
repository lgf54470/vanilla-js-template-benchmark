/**
 * settings 大模型子页 — 共享可变更引用（page-llm.js 与 llm-events.js 之间的协约）。
 *
 * llm-events.js 只依赖 llm-state.js 与这里的 refs，避免循环依赖；page-llm.js 在
 * installLlmView 时把 host / apiClient / t / render / save / toast / parseTokens
 * 注入到这些 refs，事件委托通过它们回调渲染与持久化。
 */

export const llmRefs = {
  host: null, // settings-view 根元素
  api: null, // apiClient
  t: null, // i18n t
  render: null, // () => void，渲染当前子页
  save: null, // (next) => void，PUT /api/settings 持久化
  toast: null, // (msg, type) => void
  parseTokens: null, // (val) => number|null
  boundHost: null, // 已绑定事件委托的 host
};