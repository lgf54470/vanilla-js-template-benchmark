/**
 * packages/contracts/cursor.js —— 游标分页编解码（ARCHITECTURE.md § 6.5）
 *
 * 游标 = base64url(`v1:<createdAt>:<id>`)，双字段保证同毫秒记录的稳定排序，
 * 前后端共用同一实现避免两端漂移。
 */

const PREFIX = 'v1';

function toBase64Url(text) {
  const b64 = typeof btoa === 'function'
    ? btoa(text)
    : Buffer.from(text, 'utf8').toString('base64');
  return b64.replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}

function fromBase64Url(cursor) {
  let b64 = cursor.replaceAll('-', '+').replaceAll('_', '/');
  while (b64.length % 4 !== 0) b64 += '=';
  return typeof atob === 'function' ? atob(b64) : Buffer.from(b64, 'base64').toString('utf8');
}

/**
 * 编码游标。createdAt/id 均为整数（时间戳用毫秒）。
 * @param {{createdAt:number,id:number}} point
 * @returns {string}
 */
export function encodeCursor({ createdAt, id }) {
  if (!Number.isFinite(createdAt) || !Number.isFinite(id)) {
    throw new TypeError('encodeCursor 需要 { createdAt, id } 数值');
  }
  return toBase64Url(`${PREFIX}:${Math.trunc(createdAt)}:${Math.trunc(id)}`);
}

/**
 * 解码游标；非法输入一律返回 null（由调用方转为 400）。
 * @param {string|undefined} raw
 * @returns {{createdAt:number,id:number}|null}
 */
export function decodeCursor(raw) {
  if (!raw || typeof raw !== 'string') return null;
  try {
    const parts = fromBase64Url(raw).split(':');
    if (parts.length !== 3 || parts[0] !== PREFIX) return null;
    const createdAt = Number.parseInt(parts[1], 10);
    const id = Number.parseInt(parts[2], 10);
    if (!Number.isFinite(createdAt) || !Number.isFinite(id)) return null;
    return { createdAt, id };
  } catch {
    return null;
  }
}

/**
 * 归一化 limit 参数：默认 20，上限 100。
 * @param {unknown} raw
 * @returns {number}
 */
export function clampLimit(raw, { fallback = 20, max = 100 } = {}) {
  const n = Number.parseInt(String(raw ?? ''), 10);
  if (!Number.isFinite(n) || n <= 0) return fallback;
  return Math.min(n, max);
}
