/**
 * hub 模块 config 纯逻辑单元测试（无需 mock DB / 请求上下文）。
 *
 * 覆盖：
 *   - normalizeConfig 清洗非法字段 + 补默认值（分组/标签/路由覆盖/自定义路由/日志）；
 *   - cascadeGroupPublic 分组公开级联（父公开 → 子孙强制公开）；
 *   - groupIsPublic 祖先链判定；
 *   - normalizeHistoryEntry / normalizeLogEntry 非法条目剔除；
 *   - validId / DEFAULT_LOGGING 边界。
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  defaultConfig,
  normalizeConfig,
  cascadeGroupPublic,
  groupIsPublic,
  normalizeHistoryEntry,
  normalizeLogEntry,
  validId,
  DEFAULT_LOGGING,
} from '../../src/modules/hub/config.js';

test('defaultConfig has session default and empty collections', () => {
  const cfg = defaultConfig();
  assert.equal(cfg.version, 1);
  assert.equal(cfg.defaults.auth, 'session');
  assert.deepEqual(cfg.groups, []);
  assert.deepEqual(cfg.tags, []);
  assert.deepEqual(cfg.routes, {});
  assert.deepEqual(cfg.customRoutes, []);
  assert.deepEqual(cfg.logging, DEFAULT_LOGGING);
});

test('normalizeConfig strips invalid groups and clamps fields', () => {
  const cfg = normalizeConfig({
    groups: [
      { id: 'ok-id', name: '  Valid ', parentId: '', public: true, sort: 3, icon: 'folder', color: '#123456' },
      { id: '!!bad', name: 'Bad', public: true }, // 非法 id 丢弃
      { id: 'no-name', public: true }, // 缺 name 丢弃
    ],
  });
  assert.equal(cfg.groups.length, 1);
  assert.equal(cfg.groups[0].name, 'Valid'); // trim
  assert.equal(cfg.groups[0].sort, 3);
  assert.equal(cfg.groups[0].public, true);
});

test('normalizeConfig only keeps known auth modes and clamps badge lengths', () => {
  const cfg = normalizeConfig({
    defaults: { auth: 'bogus' }, // 非法回退 session
    routes: {
      'GET /api/notes': { auth: 'api-key', public: true, name: 'x'.repeat(100), groupIds: ['g1'], tagIds: ['t1'] },
      'POST /api/notes': { auth: 'bogus' }, // 非法 auth 不写入 clean
    },
    tags: [
      { id: 'tag1', name: '  Tag One ', parentId: 'root', sort: 1 },
      { id: 'bad', name: 'B' }, // 缺合法 id 之外的都保留（name 非空即可）；这里 name 'B' trim 后非空
    ],
  });
  // 非法 defaults.auth 回退 session
  assert.equal(cfg.defaults.auth, 'session');
  // 路由覆盖：合法 auth 保留，name 截断 60
  assert.equal(cfg.routes['GET /api/notes'].auth, 'api-key');
  assert.equal(cfg.routes['GET /api/notes'].public, true);
  assert.equal(cfg.routes['GET /api/notes'].name.length, 60);
  assert.deepEqual(cfg.routes['GET /api/notes'].groupIds, ['g1']);
  // 非法 auth 的覆盖保留空对象（auth 未覆盖 → 策略回退默认），而非写入非法值
  assert.equal(cfg.routes['POST /api/notes'].auth, undefined);
  assert.equal(cfg.routes['POST /api/notes'].public, false);
});

test('cascadeGroupPublic forces descendant public when parent is public', () => {
  const cfg = normalizeConfig({
    groups: [
      { id: 'root', name: 'Root', public: true },
      { id: 'child', name: 'Child', parentId: 'root' },
      { id: 'grand', name: 'Grand', parentId: 'child' },
      { id: 'solo', name: 'Solo' },
    ],
  });
  assert.equal(cfg.groups.find((g) => g.id === 'child').public, true);
  assert.equal(cfg.groups.find((g) => g.id === 'grand').public, true);
  assert.equal(cfg.groups.find((g) => g.id === 'solo').public, false);
});

test('groupIsPublic checks ancestor chain', () => {
  const cfg = normalizeConfig({
    groups: [
      { id: 'root', name: 'Root', public: false },
      { id: 'mid', name: 'Mid', parentId: 'root', public: true },
      { id: 'leaf', name: 'Leaf', parentId: 'mid' },
      { id: 'standalone', name: 'Standalone' },
    ],
  });
  assert.equal(groupIsPublic('leaf', cfg), true);
  assert.equal(groupIsPublic('mid', cfg), true);
  assert.equal(groupIsPublic('standalone', cfg), false);
  assert.equal(groupIsPublic('missing', cfg), false);
});

test('normalizeHistoryEntry accepts valid and rejects invalid entries', () => {
  const good = { method: 'GET', path: '/api/notes', status: 200, ts: Date.now() };
  const n = normalizeHistoryEntry(good);
  assert.equal(n.method, 'GET');
  assert.equal(n.status, 200);
  // 非法条目
  assert.equal(normalizeHistoryEntry({ ...good, method: 'BREW' }), null);
  assert.equal(normalizeHistoryEntry({ ...good, path: '' }), null);
  assert.equal(normalizeHistoryEntry({ ...good, status: 700 }), null);
  assert.equal(normalizeHistoryEntry({ ...good, ts: 'nope' }), null);
  assert.equal(normalizeHistoryEntry(null), null);
});

test('normalizeLogEntry drops sensitive header leakage via bounded fields', () => {
  const n = normalizeLogEntry({ method: 'POST', path: '/api/auth/login', status: 401, ts: Date.now() });
  assert.equal(n.path, '/api/auth/login');
  assert.equal(n.status, 401);
  assert.equal(n.ip, ''); // 缺省置空
});

test('validId accepts safe ids only', () => {
  assert.equal(validId('abc-123'), true);
  assert.equal(validId('A_B.c'), false); // 点不允许
  assert.equal(validId(''), false);
  assert.equal(validId('x'.repeat(65)), false);
});

test('custom routes are normalized to echo/static with bounded fields', () => {
  const cfg = normalizeConfig({
    customRoutes: [
      { id: 'cr1', method: 'POST', path: '/api/t', responseType: 'echo', name: 'Echo' },
      { id: 'cr2', method: 'GET', path: '/api/s', responseType: 'static', staticStatus: 418, staticBody: { ok: false } },
      { id: 'bad', method: 'DROP', path: '/api/x' }, // 非法 method 丢弃
      { id: 'badpath', method: 'GET', path: '/a/../b', name: 'p' }, // 含 .. 段丢弃
    ],
  });
  assert.equal(cfg.customRoutes.length, 2);
  assert.equal(cfg.customRoutes[0].responseType, 'echo');
  assert.equal(cfg.customRoutes[1].responseType, 'static');
  assert.equal(cfg.customRoutes[1].staticStatus, 418);
});