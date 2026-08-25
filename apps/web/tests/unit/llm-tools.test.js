/**
 * settings 大模型子页 — llm-tools 纯函数单元测试。
 *
 * 覆盖 token 解析/格式化（供默认参数 maxTokens 字段与 provider 覆盖下拉使用），
 * 断言与参考项目 module.js 的 llmParseTokens / llmFormatTokens 语义一致。
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { llmParseTokens, llmFormatTokens } from '../../src/modules/settings/views/settings-view/llm-tools.js';

test('llmParseTokens 解析带单位/human-friendly 的 token 值', () => {
  assert.equal(llmParseTokens('8k'), 8000);
  assert.equal(llmParseTokens('8K'), 8000);
  assert.equal(llmParseTokens('0.5M'), 500000);
  assert.equal(llmParseTokens('1m'), 1000000);
  assert.equal(llmParseTokens('16384'), 16384);
  assert.equal(llmParseTokens('1.5k'), 1500);
  assert.equal(llmParseTokens(' 2k '), 2000);
});

test('llmParseTokens 非法/空输入返回 null', () => {
  assert.equal(llmParseTokens(''), null);
  assert.equal(llmParseTokens('  '), null);
  assert.equal(llmParseTokens('abc'), null);
  assert.equal(llmParseTokens('8kk'), null);
});

test('llmFormatTokens 人类可读格式化', () => {
  // 仅整千/整百万缩位；非整千/整百万直接显示原值（避免 “8.2K” 误导）
  assert.equal(llmFormatTokens(8000), '8K');
  assert.equal(llmFormatTokens(500000), '500K');
  assert.equal(llmFormatTokens(1000000), '1M');
  assert.equal(llmFormatTokens(8192), '8192'); // 8K 预设回显原值，非 8.2K
  assert.equal(llmFormatTokens(16384), '16384');
  assert.equal(llmFormatTokens(262144), '262144');
  assert.equal(llmFormatTokens(512), '512');
  assert.equal(llmFormatTokens(0), '');
  assert.equal(llmFormatTokens(NaN), '');
});

test('format 与 parse 对整千/整百万可无损往返', () => {
  // 精确可表示的值可无损往返（整千 / 整百万）
  assert.equal(llmParseTokens(llmFormatTokens(8000)), 8000);
  assert.equal(llmParseTokens(llmFormatTokens(1000000)), 1000000);
  assert.equal(llmParseTokens(llmFormatTokens(32000)), 32000); // → '32K'
  assert.equal(llmParseTokens(llmFormatTokens(8192)), 8192); // 原值显示，parse 直接读原值
});