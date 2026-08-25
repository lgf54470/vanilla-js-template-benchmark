/**
 * core/auth/tokens.js —— 会话令牌签发与校验（ARCHITECTURE.md § 6.4）。
 *
 * 格式：base64url(header).base64url(payload).base64url(signature)
 *   - header  = { "alg": "HS256" }
 *   - payload = { sid, dur, exp }
 *   - signature = HMAC-SHA256(header + "." + payload, AUTH_TOKEN_SECRET)
 *
 * 未引入任何第三方 JWT 库；校验时先重算签名（常数时间比较）再检查 exp。
 */

import { constantTimeEqual } from './password.js';
import { isDurationValid } from '../../../../../packages/contracts/error-codes.js';

const enc = new TextEncoder();

function toBase64Url(bytes) {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  }
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(s) {
  const b64 = s.replace(/-/g, '+').replace(/_/g, '/');
  const pad = b64.length % 4 === 0 ? '' : '='.repeat(4 - (b64.length % 4));
  const bin = atob(b64 + pad);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

/** 从 base64 环境变量解析 HMAC 密钥字节。 */
export function parseSecret(b64) {
  if (!b64) throw new Error('AUTH_TOKEN_SECRET is not set');
  return fromBase64Url(b64);
}

// CryptoKey 缓存：密钥进程内不变，避免每个请求都重复 importKey（异步密码学操作）。
// 按密钥的 base64 指纹区分（测试中可能出现多个不同 secret），上限 16 条防膨胀。
const HMAC_KEY_CACHE = new Map();

async function hmacKey(secret) {
  const id = toBase64Url(secret);
  let key = HMAC_KEY_CACHE.get(id);
  if (!key) {
    key = await crypto.subtle.importKey('raw', secret, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
    if (HMAC_KEY_CACHE.size >= 16) HMAC_KEY_CACHE.delete(HMAC_KEY_CACHE.keys().next().value);
    HMAC_KEY_CACHE.set(id, key);
  }
  return key;
}

async function sign(data, secret) {
  const key = await hmacKey(secret);
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(data));
  return new Uint8Array(sig);
}

/**
 * 签发会话令牌。
 * @param {object} payload { sid, dur }
 * @param {Uint8Array} secret
 * @param {number} ttlMs 过期时间
 * @returns {Promise<{ token: string; expiresAt: number }>}
 */
export async function signToken(payload, secret, ttlMs) {
  const header = toBase64Url(enc.encode(JSON.stringify({ alg: 'HS256' })));
  const exp = Date.now() + ttlMs;
  // jti：唯一令牌 id，用于服务端撤销（core/auth/revocation.js，S-04）
  const body = toBase64Url(enc.encode(JSON.stringify({ sid: payload.sid, dur: payload.dur, jti: crypto.randomUUID(), exp })));
  const sig = toBase64Url(await sign(`${header}.${body}`, secret));
  return { token: `${header}.${body}.${sig}`, expiresAt: exp };
}

/**
 * 校验会话令牌，返回 payload；无效/过期返回 null。
 * 除签名与 exp 外，防御性校验 dur 必须为合法枚举、sid/jti 必须为短字符串，
 * 拒绝任何畸形但签名有效的 payload（S-04）。
 * @param {string} token
 * @param {Uint8Array} secret
 * @returns {Promise<object|null>}
 */
export async function verifyToken(token, secret) {
  if (typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [header, body, sig] = parts;
  const expected = await sign(`${header}.${body}`, secret);
  let given;
  try {
    given = fromBase64Url(sig);
  } catch {
    return null;
  }
  if (!constantTimeEqual(given, expected)) return null;
  let payload;
  try {
    payload = JSON.parse(new TextDecoder().decode(fromBase64Url(body)));
  } catch {
    return null;
  }
  if (typeof payload.exp !== 'number' || payload.exp <= Date.now()) return null;
  if (!isDurationValid(payload.dur)) return null;
  if (typeof payload.sid !== 'string' || payload.sid.length === 0 || payload.sid.length > 64) return null;
  if (typeof payload.jti !== 'string' || payload.jti.length === 0 || payload.jti.length > 64) return null;
  return { sid: payload.sid, dur: payload.dur, jti: payload.jti, exp: payload.exp };
}
