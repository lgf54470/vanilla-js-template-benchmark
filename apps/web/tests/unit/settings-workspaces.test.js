/**
 * core/settings workspaces/profiles 纯函数单元测试（移植自 html-template js/core/settings.js）。
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  defaultWorkspaces, slugify, uniqueWorkspaceId, normalizeWorkspace,
  workspaceDisplayName, readWorkspaces, readActiveWorkspace, findWorkspace,
} from '../../src/core/settings/workspaces.js';
import {
  profileCapture, profileApply, defaultProfiles, readProfiles,
  readActiveProfile, findProfile, profileDisplayName,
} from '../../src/core/settings/profiles.js';
import { APPEARANCE_DEFAULTS, DEFAULT_WORKSPACES, SIDEBAR_DEFAULT_WIDTH } from '../../src/core/settings/defaults.js';

// ---------- workspaces ----------

test('defaultWorkspaces 深拷贝，不共享引用', () => {
  const a = defaultWorkspaces();
  const b = defaultWorkspaces();
  a[0].names['zh-CN'] = '改坏了';
  assert.notEqual(b[0].names['zh-CN'], '改坏了');
  assert.equal(b.length, DEFAULT_WORKSPACES.length);
});

test('slugify 转英文 id 规则', () => {
  assert.equal(slugify('My Workspace'), 'my-workspace');
  assert.equal(slugify('  Hello  World  '), 'hello-world');
  assert.equal(slugify('a--b'), 'a-b');
  assert.equal(slugify('中文名'), '');
  assert.equal(slugify(null), '');
});

test('uniqueWorkspaceId 重名追加序号并忽略 excludeId', () => {
  const list = [{ id: 'ws-a' }, { id: 'ws-a-2' }];
  assert.equal(uniqueWorkspaceId('ws-a', list), 'ws-a-3');
  assert.equal(uniqueWorkspaceId('ws-a', list, 'ws-a'), 'ws-a'); // 编辑时忽略自身
  assert.equal(uniqueWorkspaceId('ws-b', list), 'ws-b');
});

test('normalizeWorkspace 白名单校验：非法 icon/color 回退，补全三语 names', () => {
  const w = normalizeWorkspace({ id: 'ws-x', name: '测试', icon: 'not-an-icon', color: 'neon', note: '备注' });
  assert.equal(w.icon, 'house');
  assert.equal(w.color, 'zinc');
  assert.equal(w.names['zh-CN'], '测试');
  assert.equal(w.names.en, '测试');
  assert.equal(w.note, '备注');
  const empty = normalizeWorkspace(null);
  assert.equal(empty.id, '');
  assert.equal(empty.name, '');
});

test('workspaceDisplayName 按语言取显示名', () => {
  const ws = normalizeWorkspace({ id: 'ws-a', names: { 'zh-CN': '默认', 'zh-TW': '預設', en: 'Default' } });
  assert.equal(workspaceDisplayName(ws, 'zh-CN'), '默认');
  assert.equal(workspaceDisplayName(ws, 'zh-TW'), '預設');
  assert.equal(workspaceDisplayName(ws, 'en'), 'Default');
  assert.equal(workspaceDisplayName(ws, 'fr'), '默认'); // 未知语言回退 zh-CN
  assert.equal(workspaceDisplayName(null, 'zh-CN'), '');
});

test('readWorkspaces：脏数据丢弃 / 空回退默认', () => {
  const parsed = readWorkspaces(JSON.stringify([
    { id: 'ws-1', names: { 'zh-CN': '一', en: 'One' } },
    { id: '', names: { 'zh-CN': '无 id' } },
    'garbage',
  ]));
  assert.equal(parsed.length, 1);
  assert.equal(parsed[0].id, 'ws-1');
  assert.equal(readWorkspaces('not-json').length, DEFAULT_WORKSPACES.length);
  assert.equal(readWorkspaces('[]').length, DEFAULT_WORKSPACES.length);
  assert.equal(readWorkspaces(null)[0].id, DEFAULT_WORKSPACES[0].id);
});

test('readActiveWorkspace / findWorkspace 回退第一个', () => {
  const ws = readWorkspaces(null);
  assert.equal(readActiveWorkspace('ws-work', ws), 'ws-work');
  assert.equal(readActiveWorkspace('does-not-exist', ws), ws[0].id);
  assert.equal(findWorkspace(ws, 'ws-life').id, 'ws-life');
  assert.equal(findWorkspace([], 'x').id, DEFAULT_WORKSPACES[0].id);
});

// ---------- profiles ----------

test('profileCapture/profileApply 快照往返', () => {
  const base = {
    theme: 'dark',
    appearance: { ...APPEARANCE_DEFAULTS, radius: 'lg', style: 'vega' },
    notifications: { type: 'all', communication: true, mobile: true },
    sidebarOpen: false,
    sidebarVariant: 'floating',
    sidebarCollapsible: 'offcanvas',
    sidebarWidth: 320,
    hiddenNav: ['notes'],
  };
  const snap = profileCapture(base);
  assert.equal(snap.appearance.theme, 'dark');
  assert.equal(snap.display.sidebarWidth, 320);
  assert.deepEqual(snap.display.hiddenNav, ['notes']);

  const target = { locale: 'en', profile: { username: 'u' } }; // 未涉及字段保留
  const out = profileApply(target, snap);
  assert.equal(out.locale, 'en');
  assert.equal(out.theme, 'dark');
  assert.equal(out.appearance.radius, 'lg');
  assert.equal(out.sidebarWidth, 320);
  assert.equal(out.hiddenNav[0], 'notes');
});

test('profileApply 白名单校验：非法值回退默认', () => {
  const out = profileApply({}, {
    appearance: { theme: 'neon', radius: 'huge', baseColor: 'pink-floyd' },
    display: { sidebarWidth: 99999, sidebarCollapsible: 'weird', hiddenNav: 'x' },
  });
  assert.equal(out.theme, 'system');
  assert.equal(out.appearance.radius, APPEARANCE_DEFAULTS.radius);
  assert.equal(out.appearance.baseColor, APPEARANCE_DEFAULTS.baseColor);
  assert.equal(out.sidebarWidth, SIDEBAR_DEFAULT_WIDTH);
  assert.equal(out.sidebarCollapsible, 'icon');
  assert.deepEqual(out.hiddenNav, []);
});

test('defaultProfiles 内置默认配置文件快照完整', () => {
  const ps = defaultProfiles();
  assert.equal(ps.length, 1);
  assert.equal(ps[0].id, 'p-default');
  assert.ok(ps[0].snapshot.appearance);
  assert.ok(ps[0].snapshot.display);
  assert.ok(ps[0].snapshot.notifications);
});

test('readProfiles 规范化 / 始终保留内置默认', () => {
  const parsed = readProfiles(JSON.stringify([
    { id: 'p-custom', name: '我的', snapshot: { appearance: { theme: 'dark' } } },
    { id: 'bad' },
  ]));
  assert.ok(parsed.some((p) => p.id === 'p-default'), '内置默认必须存在');
  const custom = parsed.find((p) => p.id === 'p-custom');
  assert.equal(custom.name, '我的');
  assert.equal(readProfiles('not-json')[0].id, 'p-default');
});

test('readActiveProfile / findProfile / profileDisplayName', () => {
  const ps = readProfiles(null);
  assert.equal(readActiveProfile('p-default', ps), 'p-default');
  assert.equal(readActiveProfile('p-missing', ps), ps[0].id);
  assert.equal(findProfile(ps, 'p-missing').id, ps[0].id);
  assert.equal(profileDisplayName(ps[0], (k) => `[${k}]`), '[profiles.defaultName]');
  assert.equal(profileDisplayName({ id: 'p-x', name: '自定义', nameKey: '' }, null), '自定义');
  assert.equal(profileDisplayName(null, null), '');
});
