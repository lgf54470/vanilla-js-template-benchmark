/**
 * core/auth/token.js —— 会话令牌（ARCHITECTURE.md § 6.4）
 *
 * 格式：base64url(header).base64url(payload).base64url(HMAC-SHA256)
 * payload 含 exp（秒级 Unix 时间）、sid、dur；密钥为 env.AUTH_TOKEN_SECRET。
 * 纯 crypto.subtle HMAC 实现，无第三方 JWT 库。
 */
import { randomUUID } from 'node:crypto';
import { timingSafeEqual } from 'node:crypto';
import { resolveExpiry } from '../../../../../packages/contracts/session-durations.js';

const encoder = new TextEncoder();

function toB64Url(text) {
  return Buffer.from(text, 'utf8').toString('base64url');
}

function fromB64Url(text) {
  return Buffer.from(text, 'base64url').toString('utf8');
}

async function hmac(secret, data) {
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  return crypto.subtle.sign('HMAC', key, encoder.encode(data));
}

function toB64UrlBytes(buffer) {
  return Buffer.from(new Uint8Array(buffer)).toString('base64url');
}

/**
 * 签发会话令牌。
 * @param {{ duration: string }} input
 * @param {{ secret: string, nowMs?: number }} config
 * @returns {Promise<{token:string,payload:{sid:string,dur:string,exp:number}}>}
 */
export async function createSessionToken(input, { secret, nowMs = Date.now() }) {
  const resolved = resolveExpiry(input.duration, nowMs);
  if (!resolved) throw new Error(`未知的会话时长：${input.duration}`);
  const header = toB64Url(JSON.stringify({ typ: 'VJT', alg: 'HS256' }));
  const payload = {
    sid: randomUUID(),
    dur: resolved.duration,
    exp: Math.floor(resolved.expiresAt / 1000),
  };
  const payloadB64 = toB64Url(JSON.stringify(payload));
  const signature = toB64UrlBytes(await hmac(secret, `${header}.${payloadB64}`));
  return { token: `${header}.${payloadB64}.${signature}`, payload };
}

/**
 * 校验令牌签名与有效期；任何一步失败都返回 null（不区分失败原因，防探测）。
 * @param {string|undefined} token
 * @param {{ secret: string }} config
 */
export async function verifySessionToken(token, { secret }) {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [header, payloadB64, signature] = parts;

  let expected;
  try {
    expected = toB64UrlBytes(await hmac(secret, `${header}.${payloadB64}`));
  } catch {
    return null;
  }
  const a = Buffer.from(signature);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;

  try {
    const payload = JSON.parse(fromB64Url(payloadB64));
    if (!payload.exp || Date.now() / 1000 >= payload.exp) return null;
    return /** @type {{ sid: string, dur: string, exp: number }} */ (payload);
  } catch {
    return null;
  }
}
