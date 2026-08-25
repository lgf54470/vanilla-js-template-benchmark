/**
 * chats 三级参数继承 — defaults(providerId) 单元测试。
 *
 * 验证 settings 大模型页设置的「全局默认 → 供应商覆盖」层在聊天端正确合成：
 *   1. 无 overrides：返回全局默认（llm:defaults.params）；
 *   2. 指定供应商有 overrides：temperature/topP/maxTokens 被覆盖（高于全局）；
 *   3. 缺省 providerId：按全局默认供应商的 overrides 生效；
 *   4. 未匹配供应商：保持全局默认，不受其他供应商 overrides 影响。
 * 会话层（conv.params，最高优先）不在本函数内，由 activeFromConv 叠加。
 */
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { state, defaults, bindHub } from '../../src/modules/chats/views/chats/chat-state.js';

beforeEach(() => {
  // 空依赖（defaults 不触碰 t/toast/api），清空共享状态
  bindHub({ t: (k) => k, toast: () => {}, api: null, logger: null });
  state.config = null;
});

test('无供应商覆盖时返回全局默认参数', () => {
  state.config = {
    defaults: { provider: 'opencode-go', model: 'mimo-v2.5', params: { temperature: 0.9, topP: 0.8, maxTokens: 16384 } },
    providerOverrides: {},
  };
  const a = defaults('opencode-go');
  assert.equal(a.provider, 'opencode-go');
  assert.equal(a.model, 'mimo-v2.5');
  assert.equal(a.params.temperature, 0.9);
  assert.equal(a.params.topP, 0.8);
  assert.equal(a.params.maxTokens, 16384);
});

test('指定供应商的 overrides 覆盖全局默认', () => {
  state.config = {
    defaults: { provider: 'opencode-go', params: { temperature: 0.7, topP: 1, maxTokens: 8192 } },
    providerOverrides: {
      'opencode-go': { temperature: 1.1, topP: 0.6, maxTokens: 32768 },
    },
  };
  const a = defaults('opencode-go');
  assert.equal(a.params.temperature, 1.1, '温度被供应商覆盖');
  assert.equal(a.params.topP, 0.6, 'topP 被供应商覆盖');
  assert.equal(a.params.maxTokens, 32768, 'maxTokens 被供应商覆盖');
});

test('缺省 providerId 时按全局默认供应商的 overrides 生效', () => {
  state.config = {
    defaults: { provider: 'openai', params: { temperature: 0.7, topP: 1, maxTokens: 8192 } },
    providerOverrides: { openai: { temperature: 1.5 } },
  };
  const a = defaults(); // 不传 provider → 用全局默认供应商 openai
  assert.equal(a.provider, 'openai');
  assert.equal(a.params.temperature, 1.5, '全局默认供应商覆盖生效');
  assert.equal(a.params.topP, 1, '未覆盖的维度沿用全局');
});

test('未匹配供应商 overrides 时保持全局默认（不影响其它供应商覆盖）', () => {
  state.config = {
    defaults: { provider: 'openai', params: { temperature: 0.7, maxTokens: 8192 } },
    providerOverrides: { anthropic: { temperature: 2, maxTokens: 262144 } },
  };
  const a = defaults('openai'); // openai 无 overrides
  assert.equal(a.params.temperature, 0.7);
  assert.equal(a.params.maxTokens, 8192);
});

test('全局默认缺省 params 时用内置默认值兜底', () => {
  state.config = {
    defaults: { provider: 'openai' },
    providerOverrides: {},
  };
  const a = defaults('openai');
  assert.equal(a.params.temperature, 0.7);
  assert.equal(a.params.topP, 1);
  assert.equal(a.params.maxTokens, 8192);
  assert.equal(a.provider, 'openai');
});