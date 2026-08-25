import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { createSettingsService } from '../../src/modules/settings/service.js';
import { TtlCache } from '../../src/core/cache/index.js';
import { nullLogger } from './helpers.js';

/** 内存版 settings repository（模拟加密：isEncrypted 时加 enc: 前缀，reveal 时去掉）。 */
function createFakeSettingsRepository() {
  const rows = new Map(); // key → `${workspace}:${key}` → row（复合主键）
  const ENC_PREFIX = 'enc:encrypted-v1:'; // 仅测试用占位，真实加密在 repository（见集成测试）
  const keyOf = (ws, key) => `${ws}:${key}`;
  return {
    rows,
    async get(workspace, key) {
      const row = rows.get(keyOf(workspace, key));
      return row ? { workspace_id: workspace, key: row.key, value: row.value, is_encrypted: row.is_encrypted, updated_at: row.updated_at } : null;
    },
    async getAll(workspace) {
      return [...rows.entries()]
        .filter(([k]) => k.startsWith(`${workspace}:`))
        .map(([, row]) => ({ workspace_id: workspace, key: row.key, value: row.value, is_encrypted: row.is_encrypted, updated_at: row.updated_at }));
    },
    async getGlobal() {
      return [...rows.entries()]
        .filter(([k]) => k.startsWith('global:'))
        .map(([, row]) => ({ workspace_id: 'global', key: row.key, value: row.value, is_encrypted: row.is_encrypted, updated_at: row.updated_at }));
    },
    async getActiveWorkspace() {
      const row = rows.get(keyOf('global', 'settings:activeWorkspace'));
      return row ? row.value : null;
    },
    async set(workspace, key, rawValue, { isEncrypted = false } = {}) {
      rows.set(keyOf(workspace, key), {
        key,
        value: isEncrypted ? ENC_PREFIX + rawValue : rawValue,
        is_encrypted: isEncrypted ? 1 : 0,
        updated_at: Date.now(),
      });
      return { workspace, key, isEncrypted, updatedAt: Date.now() };
    },
    async deleteMany(workspace, keys) {
      let removed = 0;
      for (const k of keys) {
        if (rows.delete(keyOf(workspace, k))) removed += 1;
      }
      return removed;
    },
    async reveal(row) {
      if (row && row.is_encrypted && row.value.startsWith(ENC_PREFIX)) {
        return { ...row, value: row.value.slice(ENC_PREFIX.length) };
      }
      return row;
    },
  };
}

let repository;
let service;

beforeEach(() => {
  repository = createFakeSettingsRepository();
  service = createSettingsService({
    repository,
    cache: new TtlCache({ ttlMs: 60_000 }),
    logger: nullLogger,
    env: { DEFAULT_LOCALE: 'zh-CN' },
  });
});

test('getPublicSettings returns defaults when unset', async () => {
  const pub = await service.getPublicSettings();
  assert.equal(pub.locale, 'zh-CN');
  assert.equal(pub.theme, 'system');
});

test('setSetting with JSON value stores serialized string', async () => {
  await service.setSetting('settings:display', { theme: 'dark', locale: 'en' });
  const stored = repository.rows.get('ws-default:settings:display');
  assert.equal(stored.is_encrypted, 0);
  assert.equal(JSON.parse(stored.value).theme, 'dark');
  const read = await service.getSetting('settings:display');
  assert.equal(read.theme, 'dark');
});

test('sensitive keys are marked encrypted and roundtrip', async () => {
  await service.setSetting('settings:profile', { name: '张三' });
  const stored = repository.rows.get('ws-default:settings:profile');
  // 服务层把敏感 key 标记为 isEncrypted，repository 走加密路径（此处为占位前缀，真实 AES 见集成测试）
  assert.equal(stored.is_encrypted, 1);
  assert.ok(stored.value.startsWith('enc:encrypted-v1:'));
  // 读回时解密还原
  const read = await service.getSetting('settings:profile');
  assert.equal(read.name, '张三');
});

test('write-through cache serves fresh value', async () => {
  await service.setSetting('settings:display', { theme: 'light' });
  const before = await service.getSetting('settings:display');
  assert.equal(before.theme, 'light');
  // 直接改库（绕过 service），缓存未失效前读到的仍是旧值（TTL 语义）
  repository.rows.set('ws-default:settings:display', { key: 'settings:display', value: JSON.stringify({ theme: 'dark' }), is_encrypted: 0, updated_at: Date.now() });
  const cached = await service.getSetting('settings:display');
  assert.equal(cached.theme, 'light');
});

test('getAllSettings is cached and invalidated on write', async () => {
  await service.setSetting('settings:display', { theme: 'light' });
  const a = await service.getAllSettings();
  assert.equal(JSON.parse(a['settings:display']).theme, 'light');
  // 绕过 service 直接改库：全量缓存未失效前仍返回旧值（TTL 语义）
  repository.rows.set('ws-default:settings:display', {
    key: 'settings:display',
    value: JSON.stringify({ theme: 'dark' }),
    is_encrypted: 0,
    updated_at: Date.now(),
  });
  const b = await service.getAllSettings();
  assert.equal(JSON.parse(b['settings:display']).theme, 'light');
  // 经 service 写入 → 全量缓存失效 → 下次读取新值
  await service.setSetting('settings:display', { theme: 'dark' });
  const c = await service.getAllSettings();
  assert.equal(JSON.parse(c['settings:display']).theme, 'dark');
});

test('malformed keys are rejected on read and write', async () => {
  const bad = ['', 'no-colon', 'UPPER:case', 'settings:', ':name', 'settings:display:extra', '../etc/passwd'];
  for (const key of bad) {
    await assert.rejects(() => service.setSetting(key, 'x'), (err) => err.code === 'VALIDATION_ERROR');
    await assert.rejects(() => service.getSetting(key), (err) => err.code === 'VALIDATION_ERROR');
  }
  // 合法 key 不受影响
  await service.setSetting('accounts:webdav', { url: 'https://example.com' });
  const read = await service.getSetting('accounts:webdav');
  assert.equal(read.url, 'https://example.com');
});
