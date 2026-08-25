/**
 * settings 子页 — 大模型（三级参数继承管理，移植自 html-template settings/module.js 的
 * pageLlm + renderLlmPage + 全部 llm 事件委托）。
 *
 * 三级继承数据契约（覆盖方向：会话 > 供应商 > 全局）：
 *   1. 全局层级 = llm:defaults（默认参数）+ llm:providers（供应商目录）
 *   2. 供应商层级 = llm:overrides[providerId]（temperature/topP/maxTokens）+ llm:providerModels[providerId]
 *   3. 会话层级 = chat_conversations 会话内 params（chats 侧保存，优先级最高）
 *
 * 本页管理前两级，并一次性经 PUT /api/settings 把 8 个 llm:* 键写回全局（与参考项目
 * llmSave 一致）。会话层级由 chats 模块消费 —— providers 覆盖已在 chat-state.defaults
 * 中真正生效。文件拆分（AGENTS.md § 12）：渲染在 llm-render.js，工具在 llm-tools.js，
 * 状态单例在 llm-state.js，事件与动作在 llm-events.js，本文件仅做编排。
 */

import { escHtml, toast } from '../../../../shared/utils/ui.js';
import { LLM, llmClone, llmParseArr, llmParseObj } from './llm-state.js';
import { llmParseTokens } from './llm-tools.js';
import {
  llmDefaultsHtml,
  llmIntroHtml,
  llmMcpHtml,
  llmProvidersHtml,
  llmSearchHtml,
  llmSection,
} from './llm-render.js';
import { installLlmEvents } from './llm-events.js';
import { llmRefs } from './llm-refs.js';
import { contentSection } from './page-profile.js';

/* ---------- i18n ---------- */

function lt(key) {
  return llmRefs.t ? llmRefs.t('settings.llm.' + key) : key;
}

/* ---------- 渲染入口 ---------- */

function renderLlmPage() {
  const el = llmRefs.host && llmRefs.host.querySelector('[data-llm-page]');
  if (!el) return;
  if (LLM.error) {
    el.innerHTML = `<p class="sp-field-desc" style="color:var(--destructive)">${escHtml(LLM.error)}</p>`;
    return;
  }
  if (!LLM.loaded) {
    el.innerHTML = '<p class="sp-field-desc">加载中…</p>';
    return;
  }
  const t = llmRefs.t;
  el.innerHTML =
    llmIntroHtml(t) +
    llmSection(t, 'settings.llm.defaults.title', 'settings.llm.defaults.desc', llmDefaultsHtml(t)) +
    llmSection(t, 'settings.llm.providers.title', 'settings.llm.providers.desc', llmProvidersHtml(t)) +
    llmSection(t, 'settings.llm.mcp.title', 'settings.llm.mcp.desc', llmMcpHtml(t)) +
    llmSection(t, 'settings.llm.search.title', 'settings.llm.search.desc', llmSearchHtml(t));
}

/** 页面主体（settings-view 渲染 body 时调用；异步数据经 installLlmView 加载后填充）。 */
export function pageLlm(ctx) {
  llmRefs.t = ctx.t;
  return contentSection(
    ctx.t,
    'settings.llm.title',
    'settings.llm.description',
    '<div data-llm-page class="sp-llm">' + (LLM.loaded ? '' : '<p class="sp-field-desc">加载中…</p>') + '</div>'
  );
}

/* ---------- 数据加载 / 保存 ---------- */

function loadLlmPage() {
  const api = llmRefs.api;
  api
    .get('/api/chat/providers')
    .then((catData) => {
      LLM.catalog = (catData && catData.providers) || [];
      return api.get('/api/settings');
    })
    .catch(() => {
      LLM.catalog = [];
      return api.get('/api/settings');
    })
    .then((raw) => {
      LLM.providers = llmParseArr(raw['llm:providers']);
      LLM.mcp = llmParseArr(raw['llm:mcp']);
      LLM.defaults = llmParseObj(raw['llm:defaults']);
      LLM.keys = llmParseObj(raw['llm:apikeys']);
      LLM.overrides = llmParseObj(raw['llm:overrides']);
      LLM.search = llmParseObj(raw['llm:search']);
      LLM.searchKeys = llmParseObj(raw['llm:searchKeys']);
      LLM.providerModels = llmParseObj(raw['llm:providerModels']);
      LLM.models = llmParseObj(raw['llm:models']);
      return api.get('/api/chat/state');
    })
    .then((cs) => {
      LLM.prompts = cs && cs.config && Array.isArray(cs.config.prompts) ? cs.config.prompts : [];
      if (cs && cs.config && cs.config.defaults) {
        // 用 chat state 的 defaults 回填全局默认供应商（含模块级覆盖后的最终值）
        LLM.defaults = Object.assign({}, LLM.defaults, cs.config.defaults);
      }
      LLM.loaded = true;
      LLM.error = null;
      renderLlmPage();
    })
    .catch((e) => {
      LLM.prompts = LLM.prompts || [];
      LLM.loaded = true;
      LLM.error = (e && e.message) || '加载失败';
      renderLlmPage();
    });
}

function llmSave(next) {
  const payload = {
    'llm:providers': JSON.stringify(next.providers || []),
    'llm:mcp': JSON.stringify(next.mcp || []),
    'llm:defaults': JSON.stringify(next.defaults || {}),
    'llm:apikeys': JSON.stringify(next.keys || {}),
    'llm:overrides': JSON.stringify(next.overrides || {}),
    'llm:search': JSON.stringify(next.search || {}),
    'llm:searchKeys': JSON.stringify(next.searchKeys || {}),
    'llm:providerModels': JSON.stringify(next.providerModels || {}),
    'llm:models': JSON.stringify(next.models || {}),
  };
  llmRefs.api
    .put('/api/settings', { settings: payload })
    .then(() => {
      LLM.providers = next.providers || [];
      LLM.mcp = next.mcp || [];
      LLM.defaults = next.defaults || {};
      LLM.keys = next.keys || {};
      LLM.overrides = next.overrides || {};
      LLM.search = next.search || {};
      LLM.searchKeys = next.searchKeys || {};
      LLM.providerModels = next.providerModels || {};
      LLM.models = next.models || {};
      toast(lt('saved'));
      renderLlmPage();
    })
    .catch((e) => {
      toast('保存失败: ' + ((e && e.message) || ''), 'error');
    });
}

/**
 * 安装大模型页：绑定事件 + 数据加载/重渲染。host 为 settings-view 根元素，
 * ctx 需含 apiClient / t / logger。进入该子页时由 settings-view 调用。
 */
export function installLlmView(host, ctx) {
  if (!ctx || !ctx.apiClient) return;
  llmRefs.host = host;
  llmRefs.api = ctx.apiClient;
  llmRefs.t = ctx.t;
  llmRefs.render = renderLlmPage;
  llmRefs.save = llmSave;
  llmRefs.toast = toast;
  llmRefs.parseTokens = llmParseTokens;

  // 每次进入该子页（路由 re-mount 新 host）重置临时并存（与参考项目 app:afterRender 一致）；
  // 已加载的持久数据（providers/defaults/mcp 等）仍保留在模块级单例，不重拉。
  LLM.form = null;
  LLM.fetching = {};
  LLM.busy = {};
  const alreadyBound = llmRefs.boundHost === host;
  if (!alreadyBound) installLlmEvents(host);

  if (!LLM.loaded && !LLM.error) {
    loadLlmPage();
  } else {
    renderLlmPage();
  }
}

/** 大模型页内存态（供其它子页/卸载时复位用）。 */
export const llmState = LLM;
export { llmClone };