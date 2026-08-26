/**
 * core/auth/password.js —— 网关密码单向哈希（ARCHITECTURE.md § 6.4）
 *
 * AUTH_PASSWORD_HASH 格式：pbkdf2$sha256$<iterations>$<salt-b64>$<hash-b64>
 * 密码类凭据只做单向哈希（区别于可逆的 AES-GCM 字段加密，见 § 6.3）；
 * 校验使用 node:crypto 的 timingSafeEqual 防时序侧信道。
 */
import { timingSafeEqual } from 'node:crypto';

const encoder = new TextEncoder();

/** @param {string} password @param {Uint8Array} salt @param {number} iterations */
async function deriveBits(password, salt, iterations) {
  const key = await crypto.subtle.importKey('raw', encoder.encode(password), 'PBKDF2', false, [
    'deriveBits',
  ]);
  return crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt, iterations },
    key,
    256,
  );
}

/**
 * 生成哈希串。scripts/hash-password.mjs 是本函数的 CLI 封装。
 * @param {string} password
 * @param {{ iterations?: number }} [options]
 */
export async function hashPassword(password, { iterations = 600_000 } = {}) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const bits = await deriveBits(password, salt, iterations);
  const b64 = (buf) => Buffer.from(buf).toString('base64');
  return `pbkdf2$sha256$${iterations}$${b64(salt)}$${b64(bits)}`;
}

/**
 * 常数时间校验；格式非法或长度不一致直接返回 false。
 * @param {string} password
 * @param {string|undefined} stored
 */
export async function verifyPassword(password, stored) {
  const parts = String(stored ?? '').split('$');
  if (parts.length !== 5 || parts[0] !== 'pbkdf2' || parts[1] !== 'sha256') return false;
  const iterations = Number.parseInt(parts[2], 10);
  if (!Number.isFinite(iterations) || iterations <= 0) return false;
  let salt;
  let expected;
  try {
    salt = Uint8Array.from(Buffer.from(parts[3], 'base64'));
    expected = Uint8Array.from(Buffer.from(parts[4], 'base64'));
  } catch {
    return false;
  }
  const actual = new Uint8Array(await deriveBits(password, salt, iterations));
  if (actual.byteLength !== expected.byteLength) return false;
  return timingSafeEqual(actual, expected);
}
