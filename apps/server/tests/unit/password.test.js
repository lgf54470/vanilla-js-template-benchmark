import test from 'node:test';
import assert from 'node:assert/strict';
import { hashPassword, verifyPassword } from '../../src/core/auth/password.js';

test('hashPassword 产出规范格式并可校验通过', async () => {
  const stored = await hashPassword('correct-horse', { iterations: 2000 });
  const parts = stored.split('$');
  assert.equal(parts.length, 5);
  assert.equal(parts[0], 'pbkdf2$sha256'.split('$')[0]);
  assert.equal(parts[1], 'sha256');
  assert.ok(Number.parseInt(parts[2], 10) >= 1000);
  assert.ok(await verifyPassword('correct-horse', stored));
});

test('错误密码、畸形格式一律拒绝', async () => {
  const stored = await hashPassword('correct-horse', { iterations: 2000 });
  assert.equal(await verifyPassword('wrong', stored), false);
  assert.equal(await verifyPassword('', stored), false);
  assert.equal(await verifyPassword('x', undefined), false);
  assert.equal(await verifyPassword('x', 'not-a-hash'), false);
  assert.equal(await verifyPassword('x', 'pbkdf2$md5$1$aGk$aGk='), false);
  assert.equal(await verifyPassword('x', 'pbkdf2$sha256$abc$!!$!!'), false);
});

test('同一密码两次哈希产生不同盐（防彩虹表）', async () => {
  const a = await hashPassword('same-password', { iterations: 2000 });
  const b = await hashPassword('same-password', { iterations: 2000 });
  assert.notEqual(a.split('$')[3], b.split('$')[3]);
});
