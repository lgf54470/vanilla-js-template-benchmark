import test from 'node:test';
import assert from 'node:assert/strict';
import {
  encryptToField,
  decryptFromField,
  encryptFields,
  decryptFields,
  isEncryptedPayload,
  resolveKeyring,
} from '../../src/core/crypto/crypto.js';

const KEY_V1 = Buffer.from('a'.repeat(32), 'utf8').toString('base64');
const KEY_V2 = Buffer.from('b'.repeat(32), 'utf8').toString('base64');

test('加密字段可解密还原（含中文与换行）', async () => {
  const plain = '第一行\n第二行 email@example.com 🔐';
  const payload = await encryptToField(plain, { keyB64: KEY_V1, version: 1 });
  assert.ok(isEncryptedPayload(payload));
  const roundtrip = await decryptFromField(payload, new Map([[1, KEY_V1]]));
  assert.equal(roundtrip, plain);
});

test('篡改密文导致解密失败', async () => {
  const payload = await encryptToField('secret', { keyB64: KEY_V1 });
  const parsed = JSON.parse(payload);
  parsed.ct = Buffer.from('tampered-data-tampered').toString('base64');
  await assert.rejects(
    () => decryptFromField(JSON.stringify(parsed), new Map([[1, KEY_V1]])),
  );
});

test('错误密钥无法解密', async () => {
  const payload = await encryptToField('secret', { keyB64: KEY_V1 });
  await assert.rejects(
    () => decryptFromField(payload, new Map([[1, KEY_V2]])),
  );
});

test('encryptFields/decryptFields 批量处理并保留空值语义', async () => {
  const record = { username: 'alice', email: '', phone: null, address: undefined, bio: 'plain' };
  const encrypted = await encryptFields(record, ['username', 'email', 'phone', 'address'], {
    keyB64: KEY_V1,
    version: 1,
  });
  // 空值保持原样；bio 不在清单内不加密
  assert.equal(encrypted.email, '');
  assert.equal(encrypted.phone, null);
  assert.equal(encrypted.address, undefined);
  assert.equal(encrypted.bio, 'plain');
  assert.ok(isEncryptedPayload(encrypted.username));
  assert.notEqual(encrypted.username, 'alice');

  const decrypted = await decryptFields(encrypted, ['username'], new Map([[1, KEY_V1]]));
  assert.equal(decrypted.username, 'alice');
  assert.equal(decrypted.bio, 'plain');
});

test('多版本密钥环按密文 v 字段选择密钥', async () => {
  const oldPayload = await encryptToField('old-secret', { keyB64: KEY_V1, version: 1 });
  const keyring = new Map([
    [2, KEY_V2],
    [1, KEY_V1],
  ]);
  assert.equal(await decryptFromField(oldPayload, keyring), 'old-secret');
  const newPayload = await encryptToField('new-secret', { keyB64: KEY_V2, version: 2 });
  assert.equal(await decryptFromField(newPayload, keyring), 'new-secret');
});

test('resolveKeyring 解析当前版本并挂载旧密钥', () => {
  const { version, keyring } = resolveKeyring({
    APP_ENCRYPTION_KEY: KEY_V2,
    ENCRYPTION_KEY_VERSION: 2,
    APP_ENCRYPTION_KEY_OLD: KEY_V1,
  });
  assert.equal(version, 2);
  assert.equal(keyring.get(2), KEY_V2);
  assert.equal(keyring.get(1), KEY_V1);
});

test('isEncryptedPayload 对普通字符串返回 false', () => {
  assert.equal(isEncryptedPayload('hello'), false);
  assert.equal(isEncryptedPayload('{"v":1}'), false);
  assert.equal(isEncryptedPayload(null), false);
  assert.equal(isEncryptedPayload(123), false);
});
