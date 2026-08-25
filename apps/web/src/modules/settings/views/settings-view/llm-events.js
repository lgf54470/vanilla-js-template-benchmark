/**
 * settings 大模型子页 — 事件委托与动作处理（从 page-llm.js 抽出，AGENTS.md § 12 拆文件）。
 *
 * 对应参考项目 settings/module.js 的 document 级 llm 事件委托 + 供应商/MCP CRUD +
 * 滑条交互。所有状态读写共享 LLM 单例（llm-state.js），渲染与保存由 page-llm.js
 * 通过 llmRefs 注入的 renderLlmPage / llmSave 完成。
 */

import { LLM, llmClone } from './llm-state.js';
import { llmRefs } from './llm-refs.js';

/* ---------- 滑条（自研，替代原生 range） ---------- */

let llmSlider = null;
let sliderBound = false;

function spSliderFromEvent(sl, e) {
  const d = llmSlider;
  if (!d) return;
  const track = sl.querySelector('.sp-slider-track');
  if (!track) return;
  const rect = track.getBoundingClientRect();
  const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
  let val = d.min + ratio * (d.max - d.min);
  val = Math.max(d.min, Math.min(d.max, Math.round(val / d.step) * d.step));
  sl.setAttribute('data-value', val);
  const pct = ((val - d.min) / (d.max - d.min)) * 100;
  const fill = sl.querySelector('.sp-slider-fill');
  const thumb = sl.querySelector('.sp-slider-thumb');
  if (fill) fill.style.width = pct + '%';
  if (thumb) thumb.style.left = pct + '%';
  const num = document.querySelector('[data-sp-label-val="' + d.param + '"]');
  if (num) num.textContent = Number(val).toFixed(2);
  LLM.defaults = LLM.defaults || {};
  LLM.defaults.params = LLM.defaults.params || {};
  LLM.defaults.params[d.param] = val;
}

function bindSlider() {
  if (sliderBound) return;
  sliderBound = true;
  document.addEventListener('pointerdown', (e) => {
    const sl = e.target && e.target.closest ? e.target.closest('[data-sp-slider]') : null;
    if (!sl) return;
    e.preventDefault();
    llmSlider = {
      param: sl.getAttribute('data-sp-slider'),
      min: parseFloat(sl.getAttribute('data-min')),
      max: parseFloat(sl.getAttribute('data-max')),
      step: parseFloat(sl.getAttribute('data-step')),
    };
    spSliderFromEvent(sl, e);
  });
  document.addEventListener('pointermove', (e) => {
    if (!llmSlider) return;
    const sl = document.querySelector('[data-sp-slider="' + llmSlider.param + '"]');
    if (sl) spSliderFromEvent(sl, e);
  });
  document.addEventListener('pointerup', () => {
    llmSlider = null;
  });
}

/* ---------- 供应商 / MCP / 默认参数 动作 ---------- */

function llmField(name) {
  const host = llmRefs.host;
  const el = host && host.querySelector('[data-llm-f-' + name + ']');
  return el ? el.value : '';
}

function llmSaveProvider() {
  const name = llmField('name').trim();
  const baseUrl = llmField('base').trim();
  const kind = (llmField('kind').trim() || 'openai').toLowerCase();
  if (!name) {
    llmRefs.toast('名称必填', 'error');
    return;
  }
  const models = llmField('models')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  const id =
    (LLM.form && LLM.form.id) ||
    (LLM.form && LLM.form.builtinId) ||
    'cust-' + name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  const entry = { id, name, baseUrl, kind: kind === 'anthropic' ? 'anthropic' : 'openai', models };
  const next = llmClone();
  const exists = next.providers.filter((p) => p.id === id)[0];
  if (exists) next.providers = next.providers.map((p) => (p.id === id ? entry : p));
  else next.providers.push(entry);
  LLM.form = null;
  llmRefs.save(next);
}

function llmSaveMcp() {
  const name = llmField('name').trim();
  const url = llmField('url').trim();
  const protocol = String((LLM.form && LLM.form.protocol) || llmField('protocol') || 'https').toLowerCase();
  if (!url) {
    llmRefs.toast('URL 必填', 'error');
    return;
  }
  const id = (LLM.form && LLM.form.id) || 'mcp-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 7);
  const apiKey = llmField('apikey').trim();
  const authHeader = llmField('authheader').trim();
  let sort = parseInt(llmField('sort') || '0', 10);
  if (!isFinite(sort)) sort = 0;
  const hdrs = {};
  const host = llmRefs.host;
  if (host) {
    host.querySelectorAll('[data-llm-hkey]').forEach((el) => {
      const k = el.value.trim();
      const row = el.closest('.sp-llm-hdr-row');
      const v = row ? ((row.querySelector('[data-llm-hval]') || {}).value || '') : '';
      if (k) hdrs[k] = v;
    });
  }
  let entry = {
    id,
    name: name || id,
    url,
    protocol: protocol === 'sse' ? 'sse' : 'https',
    enabled: (LLM.form && LLM.form.enabled) !== false,
    apiKey,
    authHeader,
    sort,
    headers: hdrs,
    tools: [],
  };
  const next = llmClone();
  const exists = next.mcp.filter((s) => s.id === id)[0];
  if (exists) entry = Object.assign({}, exists, entry);
  if (exists) next.mcp = next.mcp.map((s) => (s.id === id ? entry : s));
  else next.mcp.push(entry);
  LLM.form = null;
  llmRefs.save(next);
}

/** 把默认参数区正在编辑的输入同步回内存（下拉/重渲染前调用）。 */
function llmSyncDefaultsFromDom() {
  const host = llmRefs.host;
  const d = LLM.defaults || {};
  LLM.defaults = d;
  const modelEl = host && host.querySelector('[data-llm-field="model"]');
  if (modelEl) d.model = modelEl.value.trim();
  const promptEl = host && host.querySelector('[data-llm-field="prompt"]');
  if (promptEl) d.prompt = promptEl.value;
  d.params = d.params || {};
  const mt = host && host.querySelector('[data-llm-field="maxTokens"]');
  if (mt && mt.value.trim() !== '') {
    const parsed = llmRefs.parseTokens(mt.value);
    if (parsed != null) d.params.maxTokens = parsed;
  }
}

function llmSaveDefaults() {
  llmSyncDefaultsFromDom();
  llmRefs.save(llmClone());
}

function llmFetchModelsFor(pid) {
  llmSyncDefaultsFromDom();
  const key = LLM.keys[pid] || '';
  LLM.fetching[pid] = true;
  llmRefs.render();
  llmRefs.api
    .post('/api/chat/models', { providerId: pid, apiKey: key })
    .then((data) => {
      const list = (data && data.models) || [];
      const next = llmClone();
      next.models[pid] = list;
      if (LLM.defaults.provider === pid && list.length && !LLM.defaults.model) next.defaults.model = list[0];
      LLM.fetching[pid] = false;
      llmRefs.save(next);
    })
    .catch((e) => {
      LLM.fetching[pid] = false;
      LLM.models = Object.assign({}, LLM.models || {});
      LLM.models[pid] = [];
      llmRefs.toast((e && e.message) || '获取模型失败', 'error');
      llmRefs.render();
    });
}

function llmCheckBalance(pid) {
  const key = LLM.keys[pid] || '';
  LLM.busy[pid] = true;
  llmRefs.render();
  llmRefs.api
    .post('/api/chat/balance', { providerId: pid, apiKey: key })
    .then((data) => {
      LLM.busy[pid] = false;
      const bal = data && data.balance;
      const cur = (data && data.currency) || '';
      const text = '余额: ' + (Number.isFinite(Number(bal)) ? Number(bal).toLocaleString() : bal || '-') + (cur ? ' ' + cur : '');
      llmRefs.toast(text);
      llmRefs.render();
    })
    .catch((e) => {
      LLM.busy[pid] = false;
      llmRefs.toast((e && e.message) || '查询余额失败', 'error');
      llmRefs.render();
    });
}

function llmFetchMcpTools(id) {
  const entry = (LLM.mcp || []).filter((s) => s.id === id)[0];
  if (!entry) return;
  LLM.busy[id] = true;
  llmRefs.render();
  llmRefs.api
    .post('/api/chat/mcp/tools', {
      url: entry.url,
      protocol: entry.protocol,
      headers: entry.headers,
      apiKey: entry.apiKey,
      authHeader: entry.authHeader,
    })
    .then((data) => {
      const list = (data && data.tools) || [];
      const next = llmClone();
      next.mcp = next.mcp.map((s) => {
        if (s.id !== id) return s;
        return Object.assign({}, s, {
          tools: list.map((tt) => ({ name: tt.name, description: tt.description || '', enabled: true })),
        });
      });
      LLM.busy[id] = false;
      llmRefs.toast('已获取 ' + list.length + ' 个工具');
      llmRefs.save(next);
    })
    .catch((e) => {
      LLM.busy[id] = false;
      llmRefs.toast('获取工具失败: ' + ((e && e.message) || ''), 'error');
      llmRefs.render();
    });
}

/* ---------- 下拉选项统一处理 ---------- */

function handleOpt(opt) {
  const raw = opt.getAttribute('data-llm-opt') || '';
  const parts = raw.split(':');
  const kind = parts.shift();
  if (kind === 'provider') {
    llmSyncDefaultsFromDom();
    LLM.defaults.provider = parts.join(':');
    llmRefs.render();
  } else if (kind === 'thinking') {
    llmSyncDefaultsFromDom();
    LLM.defaults.thinking = parts[0];
    llmRefs.render();
  } else if (kind === 'promptpick') {
    const ppv = parts.join(':');
    let pp = null;
    for (let i = 0; i < (LLM.prompts || []).length; i++) if (LLM.prompts[i].id === ppv) { pp = LLM.prompts[i]; break; }
    llmSyncDefaultsFromDom();
    LLM.defaults = LLM.defaults || {};
    LLM.defaults.prompt = pp ? pp.content : '';
    llmRefs.render();
  } else if (kind === 'maxtokens') {
    llmSyncDefaultsFromDom();
    LLM.defaults.params = LLM.defaults.params || {};
    LLM.defaults.params.maxTokens = parseInt(parts[0], 10);
    llmRefs.render();
  } else if (kind === 'model') {
    llmSyncDefaultsFromDom();
    LLM.defaults.model = parts.join(':');
    llmRefs.render();
  } else if (kind === 'pmodel') {
    const ppid = parts[0];
    const pmodel = parts.slice(1).join(':');
    const nextPm = llmClone();
    if (pmodel) nextPm.providerModels[ppid] = pmodel;
    else delete nextPm.providerModels[ppid];
    if (nextPm.defaults.provider === ppid) nextPm.defaults.model = pmodel || '';
    llmRefs.save(nextPm);
  } else if (kind === 'override') {
    const opid = parts[0];
    const oparam = parts[1];
    const oval = parts.slice(2).join(':');
    const nextOv = llmClone();
    nextOv.overrides[opid] = nextOv.overrides[opid] || {};
    if (oval === '') delete nextOv.overrides[opid][oparam];
    else nextOv.overrides[opid][oparam] = Number(oval);
    if (!Object.keys(nextOv.overrides[opid]).length) delete nextOv.overrides[opid];
    llmRefs.save(nextOv);
  } else if (kind === 'builtin') {
    const bval = parts.join(':');
    let bcat = null;
    for (let bi = 0; bi < (LLM.catalog || []).length; bi++) if (LLM.catalog[bi].id === bval) { bcat = LLM.catalog[bi]; break; }
    if (LLM.form) {
      LLM.form.builtinId = bval || null;
      LLM.form.draft = bcat
        ? { name: bcat.name, baseUrl: bcat.baseUrl || '', kind: bcat.kind || 'openai', models: bcat.models || [] }
        : {};
    }
    llmRefs.render();
  }
}

/* ---------- 事件委托 ---------- */

function onHostClick(e) {
  const target = e.target;
  if (!target || !target.closest) return;

  if (target.closest('[data-llm-add-provider]')) { LLM.form = { kind: 'provider', id: null }; llmRefs.render(); return; }
  const editProvider = target.closest('[data-llm-edit-provider]');
  if (editProvider) {
    LLM.form = { kind: 'provider', id: editProvider.getAttribute('data-llm-edit-provider') };
    llmRefs.render();
    return;
  }
  const delProvider = target.closest('[data-llm-del-provider]');
  if (delProvider) {
    const pid = delProvider.getAttribute('data-llm-del-provider');
    const nextP = llmClone();
    nextP.providers = nextP.providers.filter((p) => p.id !== pid);
    llmRefs.save(nextP);
    return;
  }
  if (target.closest('[data-llm-save-provider]')) { llmSaveProvider(); return; }

  if (target.closest('[data-llm-add-mcp]')) { LLM.form = { kind: 'mcp', id: null }; llmRefs.render(); return; }
  const editMcp = target.closest('[data-llm-edit-mcp]');
  if (editMcp) {
    LLM.form = { kind: 'mcp', id: editMcp.getAttribute('data-llm-edit-mcp') };
    llmRefs.render();
    return;
  }
  const delMcp = target.closest('[data-llm-del-mcp]');
  if (delMcp) {
    const mid = delMcp.getAttribute('data-llm-del-mcp');
    const nextM = llmClone();
    nextM.mcp = nextM.mcp.filter((s) => s.id !== mid);
    llmRefs.save(nextM);
    return;
  }
  if (target.closest('[data-llm-save-mcp]')) { llmSaveMcp(); return; }
  const protoBtn = target.closest('[data-llm-f-protocol]');
  if (protoBtn) {
    if (LLM.form) LLM.form.protocol = protoBtn.getAttribute('data-llm-f-protocol');
    llmRefs.render();
    return;
  }
  if (target.closest('[data-llm-f-enabled]')) {
    if (LLM.form) LLM.form.enabled = LLM.form.enabled === false;
    llmRefs.render();
    return;
  }
  if (target.closest('[data-llm-add-hdr]')) {
    const hdrsWrap = llmRefs.host && llmRefs.host.querySelector('.sp-llm-hdrs');
    if (hdrsWrap) {
      const hdrIdx = hdrsWrap.querySelectorAll('.sp-llm-hdr-row').length;
      const div = document.createElement('div');
      div.className = 'sp-llm-hdr-row';
      div.innerHTML =
        '<input class="sp-input" data-llm-hkey="' + hdrIdx + '" placeholder="Header 名">' +
        '<input class="sp-input" data-llm-hval="' + hdrIdx + '" placeholder="值">' +
        '<button type="button" class="sp-llm-btn is-ghost" data-llm-del-hdr="' + hdrIdx + '">' +
        '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="size-4"><path d="M18 6 6 18M6 6l12 12"></path></svg></button>';
      hdrsWrap.insertBefore(div, hdrsWrap.lastElementChild);
    }
    return;
  }
  if (target.closest('[data-llm-del-hdr]')) {
    const row = target.closest('[data-llm-del-hdr]').closest('.sp-llm-hdr-row');
    if (row && row.parentNode) row.parentNode.removeChild(row);
    return;
  }
  if (target.closest('[data-llm-mcp-toggle]')) {
    const mtid = target.closest('[data-llm-mcp-toggle]').getAttribute('data-llm-mcp-toggle');
    const nextT = llmClone();
    nextT.mcp = nextT.mcp.map((s) => (s.id === mtid ? Object.assign({}, s, { enabled: !s.enabled }) : s));
    llmRefs.save(nextT);
    return;
  }
  if (target.closest('[data-llm-cancel-form]')) { LLM.form = null; llmRefs.render(); return; }

  const fetchModels = target.closest('[data-llm-fetch-models]');
  if (fetchModels) { llmFetchModelsFor(fetchModels.getAttribute('data-llm-fetch-models')); return; }
  if (target.closest('[data-llm-save-defaults]')) { llmSaveDefaults(); return; }

  const balance = target.closest('[data-llm-balance]');
  if (balance) { llmCheckBalance(balance.getAttribute('data-llm-balance')); return; }
  const mcpTools = target.closest('[data-llm-mcp-tools]');
  if (mcpTools) { llmFetchMcpTools(mcpTools.getAttribute('data-llm-mcp-tools')); return; }

  // 点击搜索卡片任意位置选中该 provider（API Key 输入框与外链「申请 API Key」除外）
  const searchCard = target.closest('[data-llm-search-card]');
  if (searchCard) {
    if (target.closest('[data-llm-search-key]') || target.closest('a.sp-llm-link')) return;
    const nextS = llmClone();
    nextS.search = Object.assign({}, nextS.search, { provider: searchCard.getAttribute('data-llm-search-card') });
    llmRefs.save(nextS);
    return;
  }
  if (target.closest('[data-llm-search-dec]')) {
    const nextD = llmClone();
    nextD.search = Object.assign({}, nextD.search, { results: Math.max(3, (Number(nextD.search.results) || 6) - 1) });
    llmRefs.save(nextD);
    return;
  }
  if (target.closest('[data-llm-search-inc]')) {
    const nextI = llmClone();
    nextI.search = Object.assign({}, nextI.search, { results: Math.min(15, (Number(nextI.search.results) || 6) + 1) });
    llmRefs.save(nextI);
    return;
  }

  const opt = target.closest('[data-llm-opt]');
  if (opt) handleOpt(opt);
}

function onHostChange(e) {
  const el = e.target;
  if (!el || !el.matches) return;
  if (el.matches('[data-llm-key]')) {
    const kid = el.getAttribute('data-llm-key');
    const v = el.value.trim();
    const nextK = llmClone();
    if (v) nextK.keys[kid] = v;
    else delete nextK.keys[kid];
    llmRefs.save(nextK);
    return;
  }
  if (el.matches('[data-llm-search-key]')) {
    const sid = el.getAttribute('data-llm-search-key');
    const v = el.value.trim();
    const nextSK = llmClone();
    if (v) nextSK.searchKeys[sid] = v;
    else delete nextSK.searchKeys[sid];
    llmRefs.save(nextSK);
    return;
  }
  if (el.matches('[data-llm-pmodel]')) {
    const pmId = el.getAttribute('data-llm-pmodel');
    const pmVal = el.value.trim();
    const nextPM = llmClone();
    if (pmVal) nextPM.providerModels[pmId] = pmVal;
    else delete nextPM.providerModels[pmId];
    if (nextPM.defaults.provider === pmId) nextPM.defaults.model = pmVal || '';
    llmRefs.save(nextPM);
    return;
  }
}

/** 安装事件委托（host 上 click/change + document 滑条）。设置 host/api/t 后调用一次。 */
export function installLlmEvents(host) {
  const boundHost = llmRefs.boundHost;
  if (boundHost) {
    boundHost.removeEventListener('click', onHostClick);
    boundHost.removeEventListener('change', onHostChange);
  }
  host.addEventListener('click', onHostClick);
  host.addEventListener('change', onHostChange);
  llmRefs.boundHost = host;
  bindSlider();
}