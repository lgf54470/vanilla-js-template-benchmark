/**
 * core/settings/service 单元测试 —— 关注设置更新后的广播行为：
 * - updateSettings（含 applySettingValue）广播 document 级 app:settingschanged
 *   （Settings 子页据此重渲染，见 modules/settings/views/settings-view）；
 * - input 逐键路径（noRerender）不广播，避免视图重渲染抢焦点。
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSettingsService } from '../../src/core/settings/service.js';

/** 最小 DOM/localStorage 桩（applySettings 只触碰 documentElement）。 */
function stubEnv() {
  const store = new Map();
  globalThis.localStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
  };
  const items = new Set();
  globalThis.document = {
    documentElement: {
      classList: {
        toggle() {}, add() {}, remove() {}, contains() { return false; },
        [Symbol.iterator]() { return items[Symbol.iterator](); },
      },
      dataset: {},
      style: { setProperty() {} },
      setAttribute() {},
    },
    querySelector: () => null,
  };
  const events = [];
  globalThis.document.dispatchEvent = (e) => { events.push(e); return true; };
  return { store, events };
}

function makeService() {
  const calls = { pushes: 0, onChange: 0 };
  const sync = { pushSettingsToServer() { calls.pushes += 1; } };
  const service = createSettingsService({
    api: {},
    logger: { debug() {}, info() {}, warn() {}, error() {} },
    sync,
    onChange: () => { calls.onChange += 1; },
  });
  return { service, calls };
}

test('applySettingValue 写值并广播 app:settingschanged（带 keys）', () => {
  const { events } = stubEnv();
  const { service, calls } = makeService();
  service.applySettingValue('profile.username', 'Codebuff');
  const ev = events.find((e) => e.type === 'app:settingschanged');
  assert.ok(ev, '应广播 app:settingschanged');
  assert.deepEqual(ev.detail.keys, ['profile']);
  assert.equal(service.getSettings().profile.username, 'Codebuff');
  assert.equal(calls.onChange, 1);
  assert.equal(calls.pushes, 1);
});

test('noRerender（input 逐键）不广播、不触发 onChange', () => {
  const { events } = stubEnv();
  const { service, calls } = makeService();
  service.applySettingValue('profile.bio', 'hi', true);
  assert.equal(events.filter((e) => e.type === 'app:settingschanged').length, 0);
  assert.equal(calls.onChange, 0);
  assert.equal(service.getSettings().profile.bio, 'hi'); // 值仍已写入
});

test('嵌套字段（account.language / notifications.mobile）写入并广播对应域', () => {
  const { events } = stubEnv();
  const { service } = makeService();
  service.applySettingValue('account.language', 'en');
  service.applySettingValue('notifications.mobile', true);
  const types = events.filter((e) => e.type === 'app:settingschanged').map((e) => e.detail.keys[0]);
  assert.deepEqual(types, ['account', 'notifications']);
  assert.equal(service.getSettings().account.language, 'en');
  assert.equal(service.getSettings().notifications.mobile, true);
});

test('非法域（如 settings.theme 直写）被忽略', () => {
  stubEnv();
  const { service } = makeService();
  service.applySettingValue('settings.theme', 'dark');
  assert.equal(service.getSettings().theme, 'system');
});
