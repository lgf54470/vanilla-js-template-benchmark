/**
 * settings 大模型子页 — 联网搜索区块渲染。
 *
 * 从 llm-render.js 抽出（AGENTS.md § 12 拆文件，避免单文件超 500 行）。
 * 含 SEARCH_ENGINES 目录与 llmSearchHtml：每个搜索卡片可选择 provider，
 * 需 API Key 的引擎（serper/tavily/bing/google）内联指示输入框，duckduckgo 免费无需 Key。
 * 纯渲染、无副作用；点击由 page-llm.js / llm-events.js 委托写回。
 */

import { escAttr, escHtml } from '../../../../shared/utils/ui.js';
import { LLM } from './llm-state.js';

export const SEARCH_ENGINES = [
  { id: 'duckduckgo', name: 'DuckDuckGo' },
  { id: 'serper', name: 'Serper' },
  { id: 'tavily', name: 'Tavily' },
  { id: 'bing', name: 'Bing Search' },
  { id: 'google', name: 'Google Custom Search' },
];

export function llmSearchHtml(t) {
  const search = LLM.search || {};
  const provider = search.provider || 'duckduckgo';
  const results = Math.max(3, Math.min(15, Number(search.results) || 6));
  // 需要 API Key 的搜索提供商（duckduckgo 免费无需 Key）
  const NEEDS_KEY = { serper: true, tavily: true, bing: true, google: true };
  const cards = SEARCH_ENGINES.map((se) => {
    const l10n = { duckduckgo: 'Ddg', serper: 'Serper', tavily: 'Tavily', bing: 'Bing', google: 'Google' }[se.id];
    const keyUrl = {
      serper: 'https://serper.dev',
      tavily: 'https://tavily.com',
      bing: 'https://www.microsoft.com/en-us/bing/apis/bing-web-search-api',
      google: 'https://developers.google.com/custom-search/v1/overview',
    }[se.id];
    const needsKey = !!NEEDS_KEY[se.id];
    const key = needsKey ? (LLM.searchKeys[se.id] || '') : '';
    const keySet = needsKey && !!key;
    const active = se.id === provider;
    return (
      '<div class="sp-llm-search-card' + (active ? ' is-active' : '') + '" data-llm-search-card="' + se.id + '">' +
      '<div class="sp-llm-search-head">' +
      '<button type="button" class="sp-llm-search-pick" data-llm-search-provider="' + se.id + '">' +
      '<span class="sp-llm-search-name">' + escHtml(se.name) + '</span>' +
      (active ? `<span class="sp-llm-badge is-active">${escHtml(t('settings.llm.searchSelected'))}</span>` : '') +
      '</button>' +
      '<span class="flex-1"></span>' +
      (keyUrl ? `<a class="sp-llm-link" href="${escAttr(keyUrl)}" target="_blank" rel="noreferrer">${escHtml(t('settings.llm.searchApply'))}</a>` : '') +
      '</div>' +
      `<span class="sp-field-desc">${escHtml(t('settings.llm.search' + l10n))}</span>` +
      (needsKey
        ? '<div class="sp-llm-search-key">' +
          `<input type="password" class="sp-input is-mono" data-llm-search-key="${se.id}" value="${escAttr(key)}" placeholder="${escAttr(t('settings.llm.searchApiKeyPh'))}" autocomplete="off" spellcheck="false">` +
          `<span class="sp-llm-key-state${keySet ? ' is-set' : ''}" data-llm-search-key-state="${se.id}">${keySet ? escHtml(t('settings.llm.keySet')) : escHtml(t('settings.llm.keyMissing'))}</span>` +
          '</div>'
        : `<span class="sp-field-desc sp-llm-search-nokey">${escHtml(t('settings.llm.searchNoKey'))}</span>`) +
      '</div>'
    );
  }).join('');
  return (
    '<div class="sp-llm-search-grid">' +
    cards +
    '</div>' +
    '<div class="sp-llm-searchbar">' +
    `<span class="sp-label">${escHtml(t('settings.llm.searchResults'))}</span>` +
    '<div class="sp-llm-stepper">' +
    '<button type="button" class="sp-llm-btn" data-llm-search-dec aria-label="−">−</button>' +
    `<span class="sp-llm-stepper-val">${results} ${escHtml(t('settings.llm.searchItems'))}</span>` +
    '<button type="button" class="sp-llm-btn" data-llm-search-inc aria-label="+">+</button>' +
    '</div>' +
    '<span class="sp-field-desc">3–15</span>' +
    '</div>'
  );
}