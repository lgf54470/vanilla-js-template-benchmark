/**
 * core/i18n 单元测试（注入 loader，不依赖网络/DOM）。
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createI18n } from '../../src/core/i18n/index.js';

const coreMessages = {
  'zh-CN': { common: { save: '保存', loading: '加载中…' }, greeting: '你好，{name}' },
  en: { common: { save: 'Save', loading: 'Loading…' }, greeting: 'Hello, {name}' },
};

function makeI18n(opts = {}) {
  const loader = async (url) => {
    const m = url.match(/\/(zh-CN|zh-TW|en)\.json$/);
    const key = m ? m[1] : 'zh-CN';
    if (url.includes('/modules/')) {
      return {
        menu: {
          title: key === 'zh-CN' ? '笔记' : key === 'zh-TW' ? '筆記' : 'Notes',
        },
      };
    }
    return coreMessages[key] ?? {};
  };
  return createI18n({ loader, logger: { warn: () => {} }, ...opts });
}

test('loadLocale 后 t 返回翻译', async () => {
  const i18n = makeI18n({ defaultLocale: 'zh-CN' });
  await i18n.loadLocale('zh-CN');
  assert.equal(i18n.t('common.save'), '保存');
});

test('切换语言后 t 返回新语言', async () => {
  const i18n = makeI18n({ defaultLocale: 'zh-CN' });
  await i18n.loadLocale('zh-CN');
  await i18n.loadLocale('en');
  assert.equal(i18n.t('common.save'), 'Save');
});

test('t 支持 {name} 插值', async () => {
  const i18n = makeI18n({ defaultLocale: 'zh-CN' });
  await i18n.loadLocale('zh-CN');
  assert.equal(i18n.t('greeting', { name: 'Buffy' }), '你好，Buffy');
});

test('缺失 key 回退原 key', async () => {
  const i18n = makeI18n({ defaultLocale: 'zh-CN' });
  await i18n.loadLocale('zh-CN');
  assert.equal(i18n.t('no.such.key'), 'no.such.key');
});

test('模块语言文件加载后嵌套到模块名下（t 用 notes.menu.title 前缀）', async () => {
  const i18n = makeI18n({ defaultLocale: 'zh-CN' });
  await i18n.loadLocale('zh-CN');
  await i18n.loadModule('notes');
  assert.equal(i18n.t('notes.menu.title'), '笔记');
  assert.equal(i18n.t('common.save'), '保存');
});

test('setLocale 广播 i18n:locale-changed 事件（含新旧语言）', async () => {
  const emitted = [];
  const eventBus = { emit: (name, payload) => emitted.push({ name, payload }) };
  const i18n = makeI18n({ defaultLocale: 'zh-CN', eventBus });
  await i18n.loadLocale('zh-CN');
  await i18n.setLocale('en');
  assert.equal(emitted.length, 1);
  assert.equal(emitted[0].name, 'i18n:locale-changed');
  assert.equal(emitted[0].payload.locale, 'en');
  assert.equal(emitted[0].payload.previous, 'zh-CN');
  assert.equal(i18n.t('common.save'), 'Save');
});

test('模块词典按语言隔离：切换语言后模块标签不再停留旧语言（回归）', async () => {
  const i18n = makeI18n({ defaultLocale: 'zh-CN' });
  await i18n.loadLocale('zh-CN');
  // 先缓存 zh-CN 模块词典（启动时），再缓存 zh-TW（切换时）——插入顺序正是此前串词的根因
  await i18n.loadModule('notes');
  await i18n.loadModule('notes', 'zh-TW');
  await i18n.setLocale('zh-TW');
  assert.equal(i18n.t('notes.menu.title'), '筆記');
  // 再切 en：即使 zh-CN 词典最先缓存，也必须返回 en 值
  await i18n.loadModule('notes', 'en');
  await i18n.setLocale('en');
  assert.equal(i18n.t('notes.menu.title'), 'Notes');
  // 切回 zh-TW 仍是 zh-TW 值
  await i18n.setLocale('zh-TW');
  assert.equal(i18n.t('notes.menu.title'), '筆記');
});

test('locale getter 返回当前语言', async () => {
  const i18n = makeI18n({ defaultLocale: 'en' });
  await i18n.loadLocale('en');
  assert.equal(i18n.locale, 'en');
});

test('formatNumber/formatDate 委托 Intl', async () => {
  const i18n = makeI18n({ defaultLocale: 'zh-CN' });
  await i18n.loadLocale('zh-CN');
  assert.equal(i18n.formatNumber(1234.5), '1,234.5');
  assert.equal(i18n.formatDate(0, { dateStyle: 'short' }), '1970/1/1');
});
