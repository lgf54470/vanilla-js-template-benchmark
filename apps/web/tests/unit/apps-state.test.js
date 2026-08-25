import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import {
  APPS, state, filteredApps, toggleConnected,
} from '../../src/modules/apps/views/apps/apps-data.js';

beforeEach(() => {
  // 重置状态（模块级单例）与连接状态（跨用例互相污染）
  state.term = '';
  state.type = 'all';
  state.sort = 'asc';
  APPS.forEach((a) => {
    if (['Telegram', 'Trello', 'Slack', 'Stripe', 'Medium', 'Skype', 'Docker', 'GitHub', 'GitLab', 'Discord', 'WhatsApp'].includes(a.name)) a.connected = false;
    else a.connected = true; // Notion/Figma/Zoom/Gmail 默认已连接
  });
});

test('种子数据：15 个应用，名称唯一且各带品牌图标', () => {
  assert.equal(APPS.length, 15);
  const names = new Set(APPS.map((a) => a.name));
  assert.equal(names.size, 15, '应用名称必须唯一');
  for (const a of APPS) {
    assert.ok(a.logo, `缺少品牌图标: ${a.name}`);
    assert.ok(a.desc, `缺少描述: ${a.name}`);
  }
});

test('filteredApps：无过滤时返回全部 15 条', () => {
  assert.equal(filteredApps().length, 15);
});

test('filteredApps：按名称子串筛选（不区分大小写，命中子串）', () => {
  state.term = 'git';
  const r = filteredApps();
  assert.deepEqual(r.map((a) => a.name), ['GitHub', 'GitLab']);
  state.term = 'G';
  assert.ok(filteredApps().every((a) => a.name.toLowerCase().includes('g')));
});

test('filteredApps：连接状态下拉 only 已连接 / 未连接', () => {
  state.type = 'connected';
  const c = filteredApps();
  assert.ok(c.length > 0 && c.every((a) => a.connected));

  state.type = 'notConnected';
  const n = filteredApps();
  assert.ok(n.length > 0 && n.every((a) => !a.connected));

  state.type = 'all';
  assert.equal(filteredApps().length, 15);
});

test('filteredApps：排序升/降（按名称，相邻对断言）', () => {
  state.sort = 'asc';
  const asc = filteredApps().map((a) => a.name.toLowerCase());
  for (let i = 1; i < asc.length; i += 1) assert.ok(asc[i - 1] <= asc[i], `升序断裂: ${asc[i - 1]} > ${asc[i]}`);

  state.sort = 'desc';
  const desc = filteredApps().map((a) => a.name.toLowerCase());
  for (let i = 1; i < desc.length; i += 1) assert.ok(desc[i - 1] >= desc[i], `降序断裂: ${desc[i - 1]} < ${desc[i]}`);
});

test('toggleConnected：按名就地翻转连接状态且不影响他项', () => {
  const before = APPS.find((a) => a.name === 'Notion').connected;
  toggleConnected('Notion');
  assert.equal(APPS.find((a) => a.name === 'Notion').connected, !before);
  assert.equal(APPS.find((a) => a.name === 'Zoom').connected, true, '其他项不受影响');
  // 再次切回，无副作用累积
  toggleConnected('Notion');
  assert.equal(APPS.find((a) => a.name === 'Notion').connected, before);
});