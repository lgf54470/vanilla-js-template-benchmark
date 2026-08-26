import test from 'node:test';
import assert from 'node:assert/strict';
import { createSessionToken, verifySessionToken } from '../../src/core/auth/token.js';
import { UNTIL_BROWSER_CLOSE } from '../../../../packages/contracts/session-durations.js';

const SECRET = Buffer.from('unit-test-secret-0123456789abcdef').toString('base64');

test('签发令牌可校验，payload 含 sid/dur/exp', async () => {
  const nowMs = Date.now();
  const { token, payload } = await createSessionToken(
    { duration: '24h' },
    { secret: SECRET, nowMs },
  );
  assert.match(token, /^[\w-]+\.[\w-]+\.[\w-]+$/);
  assert.equal(payload.exp, Math.floor((nowMs + 24 * 3_600_000) / 1000));
  const verified = await verifySessionToken(token, { secret: SECRET });
  assert.ok(verified);
  assert.equal(verified.dur, '24h');
  assert.equal(verified.exp, payload.exp);
  assert.ok(verified.sid.length >= 8);
});

test('until-browser-close 兜底上限取 90d', async () => {
  const nowMs = Date.now();
  const { payload } = await createSessionToken(
    { duration: UNTIL_BROWSER_CLOSE },
    { secret: SECRET, nowMs },
  );
  assert.equal(payload.exp - Math.floor(nowMs / 1000), 90 * 86_400);
});

test('已过有效期的令牌被拒绝', async () => {
  // 以 5 小时前为签发时间、4 小时有效期 → 现在必然过期
  const issuedFiveHoursAgo = Date.now() - 5 * 3_600_000;
  const { token } = await createSessionToken(
    { duration: '4h' },
    { secret: SECRET, nowMs: issuedFiveHoursAgo },
  );
  const verified = await verifySessionToken(token, { secret: SECRET });
  assert.equal(verified, null);
});

test('篡改签名/换密钥/垃圾输入均拒绝且不区分原因', async () => {
  const { token } = await createSessionToken({ duration: '4h' }, { secret: SECRET });
  const [h, p] = token.split('.');
  const tampered = `${h}.${p}.${Buffer.from('forged-sig-forged-sig').toString('base64url')}`;
  assert.equal(await verifySessionToken(tampered, { secret: SECRET }), null);

  const otherSecret = Buffer.from('another-secret-0123456789abcdef').toString('base64');
  assert.equal(await verifySessionToken(token, { secret: otherSecret }), null);

  assert.equal(await verifySessionToken(undefined, { secret: SECRET }), null);
  assert.equal(await verifySessionToken('a.b', { secret: SECRET }), null);
  assert.equal(await verifySessionToken('x.y.z', { secret: SECRET }), null);

  // 篡改 payload 后签名不再匹配
  const forgedPayload = Buffer.from(JSON.stringify({ sid: 'x', dur: '90d', exp: 99999999999 })).toString('base64url');
  assert.equal(await verifySessionToken(`${h}.${forgedPayload}.AAAA`, { secret: SECRET }), null);
});
