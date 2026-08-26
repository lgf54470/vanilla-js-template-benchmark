import test from 'node:test';
import assert from 'node:assert/strict';
import { setTimeout as sleep } from 'node:timers/promises';
import { TTLCache } from '../../src/core/cache/cache.js';

test('TTL 过期后不可命中', async () => {
  const cache = new TTLCache({ ttlMs: 20 });
  cache.set('k', 'v');
  assert.equal(cache.get('k'), 'v');
  await sleep(30);
  assert.equal(cache.get('k'), undefined);
});

test('超过 maxEntries 按 LRU 淘汰最久未访问项', () => {
  const cache = new TTLCache({ ttlMs: 60_000, maxEntries: 2 });
  cache.set('a', 1);
  cache.set('b', 2);
  cache.get('a'); // 刷新 a 的插入序 → b 变成最旧
  cache.set('c', 3); // 应淘汰 b
  assert.equal(cache.get('a'), 1);
  assert.equal(cache.get('b'), undefined);
  assert.equal(cache.get('c'), 3);
});

test('wrap 命中时不重复执行取数函数', async () => {
  const cache = new TTLCache({ ttlMs: 60_000 });
  let calls = 0;
  const loader = async () => {
    calls += 1;
    return { n: 42 };
  };
  const first = await cache.wrap('settings:display', loader);
  const second = await cache.wrap('settings:display', loader);
  assert.deepEqual(first, { n: 42 });
  assert.deepEqual(second, { n: 42 });
  assert.equal(calls, 1);
});

test('invalidatePrefix 批量失效同前缀键', () => {
  const cache = new TTLCache({ ttlMs: 60_000 });
  cache.set('settings:display', 1);
  cache.set('settings:profile', 2);
  cache.set('accounts:webdav', 3);
  cache.invalidatePrefix('settings:');
  assert.equal(cache.get('settings:display'), undefined);
  assert.equal(cache.get('settings:profile'), undefined);
  assert.equal(cache.get('accounts:webdav'), 3);
});

test('delete 与 clear 生效', () => {
  const cache = new TTLCache({ ttlMs: 60_000 });
  cache.set('x', 1);
  cache.delete('x');
  assert.equal(cache.get('x'), undefined);
  cache.set('y', 2);
  cache.clear();
  assert.equal(cache.size, 0);
});
