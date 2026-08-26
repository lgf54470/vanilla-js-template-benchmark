import test from 'node:test';
import assert from 'node:assert/strict';
import { negotiateLocale, translate } from '../../src/core/i18n/i18n.js';

test('negotiateLocale 按 q 值协商受支持语言', () => {
  assert.equal(negotiateLocale('zh-TW,zh;q=0.9,en;q=0.5'), 'zh-TW');
  assert.equal(negotiateLocale('en-US,en;q=0.8'), 'en');
  assert.equal(negotiateLocale('zh'), 'zh-CN');
  assert.equal(negotiateLocale('fr-FR,fr;q=0.9'), 'zh-CN', '不支持的语言回退默认值');
  assert.equal(negotiateLocale(undefined, 'en'), 'en');
  assert.equal(negotiateLocale('xx-YY', 'not-a-locale'), 'zh-CN', '非法默认值兜底 zh-CN');
});

test('translate 取对应语言文案并做参数插值', () => {
  assert.equal(translate('zh-CN', 'errors.NOTE_NOT_FOUND'), '笔记不存在');
  assert.equal(
    translate('zh-CN', 'errors.VALIDATION_ERROR', { field: 'title' }),
    '参数校验失败：title',
  );
  assert.equal(translate('en', 'errors.VALIDATION_ERROR', { field: 'title' }), 'Validation failed: title');
});

test('缺失文案逐级回退到 en 再回退到 key 本身', () => {
  assert.equal(translate('zh-TW', 'common.saved'), '已儲存');
  assert.equal(translate('zh-CN', 'errors.UNKNOWN_CODE_XYZ'), 'errors.UNKNOWN_CODE_XYZ');
});
