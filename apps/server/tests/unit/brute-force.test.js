import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BruteForceGuard } from '../../src/core/auth/brute-force.js';

function makeGuard(nowRef) {
  return new BruteForceGuard({ maxFailures: 5, baseDelayMs: 1000, maxLockMs: 60_000, now: () => nowRef.now });
}

test('no lock before reaching maxFailures', () => {
  const nowRef = { now: 0 };
  const guard = makeGuard(nowRef);
  for (let i = 1; i <= 4; i += 1) {
    assert.equal(guard.registerFailure('1.2.3.4'), 0);
    assert.equal(guard.isLocked('1.2.3.4'), false);
  }
});

test('locks with exponential backoff after maxFailures', () => {
  const nowRef = { now: 0 };
  const guard = makeGuard(nowRef);
  for (let i = 1; i <= 5; i += 1) guard.registerFailure('ip');
  // 第 5 次失败：锁定 baseDelayMs * 2^0 = 1s
  assert.equal(guard.isLocked('ip'), true);
  assert.equal(guard.lockRemainingMs('ip') > 0, true);
  // 第 6 次失败：退避翻倍 2s
  const lockUntil = guard.registerFailure('ip');
  assert.equal(lockUntil, 2000);
});

test('lock expires after backoff window', () => {
  const nowRef = { now: 0 };
  const guard = makeGuard(nowRef);
  for (let i = 1; i <= 5; i += 1) guard.registerFailure('ip');
  assert.equal(guard.isLocked('ip'), true);
  nowRef.now = 1001;
  assert.equal(guard.isLocked('ip'), false);
  assert.equal(guard.lockRemainingMs('ip'), 0);
});

test('lock capped at maxLockMs', () => {
  const nowRef = { now: 0 };
  const guard = makeGuard(nowRef);
  // 连续失败很多次，退避应封顶
  for (let i = 1; i <= 30; i += 1) guard.registerFailure('ip');
  assert.ok(guard.lockRemainingMs('ip') <= 60_000);
});

test('reset clears failures', () => {
  const nowRef = { now: 0 };
  const guard = makeGuard(nowRef);
  for (let i = 1; i <= 4; i += 1) guard.registerFailure('ip');
  guard.reset('ip');
  assert.equal(guard.isLocked('ip'), false);
  for (let i = 1; i <= 4; i += 1) assert.equal(guard.registerFailure('ip'), 0);
});

test('ips are isolated', () => {
  const nowRef = { now: 0 };
  const guard = makeGuard(nowRef);
  for (let i = 1; i <= 5; i += 1) guard.registerFailure('a');
  assert.equal(guard.isLocked('a'), true);
  assert.equal(guard.isLocked('b'), false);
});

test('entries idle beyond entryTtlMs are pruned', () => {
  const nowRef = { now: 0 };
  const guard = makeGuard(nowRef);
  guard.registerFailure('a');
  guard.registerFailure('b');
  assert.equal(guard.size, 2);
  // 1 小时后仍闲置：下次操作时全部清理
  nowRef.now = 60 * 60 * 1000 + 1;
  guard.registerFailure('c');
  assert.equal(guard.size, 1);
});

test('locked entries are pruned after lock expires and idle', () => {
  const nowRef = { now: 0 };
  const guard = makeGuard(nowRef);
  for (let i = 1; i <= 5; i += 1) guard.registerFailure('a');
  assert.equal(guard.isLocked('a'), true);
  // 锁定过期且闲置：prune 应删除
  nowRef.now = 60 * 60 * 1000 + 1;
  guard.registerFailure('b');
  assert.equal(guard.size, 1);
  assert.equal(guard.isLocked('a'), false);
});

test('capacity cap evicts oldest entries (anti memory-DoS)', () => {
  const nowRef = { now: 0 };
  const guard = new BruteForceGuard({ maxFailures: 9, maxEntries: 3, now: () => nowRef.now });
  guard.registerFailure('a');
  nowRef.now += 1;
  guard.registerFailure('b');
  nowRef.now += 1;
  guard.registerFailure('c');
  assert.equal(guard.size, 3);
  // 超限后逐出最久未见的 a
  nowRef.now += 1;
  guard.registerFailure('d');
  assert.equal(guard.size, 3);
  assert.equal(guard.isLocked('a'), false);
  assert.equal(guard.isLocked('d'), false);
  // a 的计数已被逐出，需要重新累积
  for (let i = 1; i <= 8; i += 1) guard.registerFailure('a');
  assert.equal(guard.isLocked('a'), false);
  guard.registerFailure('a');
  assert.equal(guard.isLocked('a'), true);
});

test('maxEntries=0 keeps unlimited entries (backward compat)', () => {
  const guard = new BruteForceGuard({ maxFailures: 5, maxEntries: 0 });
  for (let i = 0; i < 100; i += 1) guard.registerFailure(`ip-${i}`);
  assert.equal(guard.size, 100);
});
