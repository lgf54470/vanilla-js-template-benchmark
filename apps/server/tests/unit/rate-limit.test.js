import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createRateLimiter,
  rateLimiterOptionsFromEnv,
} from '../../src/core/auth/rate-limit.js';

test('rateLimiterOptionsFromEnv 解析合法环境变量，非法/缺省回落默认', () => {
  assert.deepEqual(rateLimiterOptionsFromEnv({}), {});
  assert.deepEqual(rateLimiterOptionsFromEnv({ AUTH_MAX_FAILURES: '7' }), { maxFails: 7 });
  assert.deepEqual(
    rateLimiterOptionsFromEnv({ AUTH_MAX_FAILURES: 'bogus', AUTH_BASE_LOCK_MS: '500' }),
    { baseLockMs: 500 },
    '非法值整体忽略，不产生半解析结果',
  );
  assert.deepEqual(
    rateLimiterOptionsFromEnv({ AUTH_BASE_LOCK_MS: '0', AUTH_MAX_LOCK_MS: '-3' }),
    {},
    '非正整数视为未配置',
  );
});

test('达到阈值前不锁定，达到后指数退避', () => {
  const rl = createRateLimiter({ maxFails: 3, baseLockMs: 1000, maxLockMs: 60_000 });
  const t0 = 1_000_000;
  assert.equal(rl.lockedFor('ip-a', t0), 0);
  rl.registerFailure('ip-a', t0);
  rl.registerFailure('ip-a', t0 + 1);
  assert.equal(rl.lockedFor('ip-a', t0 + 2), 0, '未达阈值不锁定');
  rl.registerFailure('ip-a', t0 + 2);
  assert.equal(rl.lockedFor('ip-a', t0 + 2), 1000, '第 3 次失败即锁定 baseLockMs');

  // 锁定期满后再次失败（第 4 次，over=1）→ 锁定时长翻倍为 2000
  rl.registerFailure('ip-a', t0 + 3000);
  assert.equal(rl.lockedFor('ip-a', t0 + 3000), 2000);
});

test('锁定时长受 maxLockMs 上限约束', () => {
  const rl = createRateLimiter({ maxFails: 1, baseLockMs: 30_000, maxLockMs: 60_000 });
  const t0 = 5_000_000;
  for (let i = 0; i < 10; i++) rl.registerFailure('ip-b', t0 + i * 61_000);
  assert.ok(rl.lockedFor('ip-b', t0 + 700_000) <= 60_000);
});

test('成功登录 reset 清零计数', () => {
  const rl = createRateLimiter({ maxFails: 2, baseLockMs: 1000 });
  rl.registerFailure('ip-c', 1000);
  rl.reset('ip-c');
  assert.equal(rl.lockedFor('ip-c'), 0);
  rl.registerFailure('ip-c', 2000);
  assert.equal(rl.lockedFor('ip-c'), 0, '重置后从零重新计数');
});
