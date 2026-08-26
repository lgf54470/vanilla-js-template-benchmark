/**
 * core/crypto/crypto.js —— AES-256-GCM 字段级加密（ARCHITECTURE.md § 6.3）
 *
 * - 密钥来自环境变量 APP_ENCRYPTION_KEY（32 字节 base64），永不入库；
 * - 存储格式：`{"v":<密钥版本>,"iv":"<base64>","ct":"<base64>"}` 序列化字符串；
 * - 多版本并存支持平滑轮换：解密按密文内 v 字段选对应密钥，
 *   重写时统一升级到最新版本（ENCRYPTION_KEY_VERSION + APP_ENCRYPTION_KEY_OLD）；
 * - 纯 crypto.subtle 实现，四端行为一致（ADR-0001 Tier 1 平台原生能力）。
 */

const encoder = new TextEncoder();
const decoder = new TextDecoder();

/** 密钥对象缓存：同一 base64 密钥只 import 一次 */
const keyCache = new Map();

async function importAesKey(keyB64) {
  let key = keyCache.get(keyB64);
  if (!key) {
    const raw = Uint8Array.from(Buffer.from(keyB64, 'base64'));
    if (raw.byteLength !== 32) {
      throw new Error(`APP_ENCRYPTION_KEY 必须是 32 字节的 base64 值（当前 ${raw.byteLength} 字节）`);
    }
    key = await crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']);
    keyCache.set(keyB64, key);
  }
  return key;
}

function toB64(bytes) {
  return Buffer.from(bytes).toString('base64');
}
function fromB64(text) {
  return Uint8Array.from(Buffer.from(text, 'base64'));
}

/**
 * 判断字符串是否为加密负载（repository 读出后据此决定是否解密）。
 * @param {unknown} value
 */
export function isEncryptedPayload(value) {
  if (typeof value !== 'string' || !value.startsWith('{"v":')) return false;
  try {
    const parsed = JSON.parse(value);
    return typeof parsed.v === 'number' && typeof parsed.iv === 'string' && typeof parsed.ct === 'string';
  } catch {
    return false;
  }
}

/**
 * 加密单个字段值为可入库的 JSON 字符串。
 * @param {string} plaintext
 * @param {{ keyB64: string, version?: number }} ctx
 */
export async function encryptToField(plaintext, { keyB64, version = 1 }) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await importAesKey(keyB64);
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, encoder.encode(plaintext));
  return JSON.stringify({ v: version, iv: toB64(iv), ct: toB64(new Uint8Array(ct)) });
}

/**
 * 解密字段值；keyring 为 `Map<version, keyB64>`。
 * @param {string} payload
 * @param {Map<number, string>} keyring
 */
export async function decryptFromField(payload, keyring) {
  const parsed = JSON.parse(payload);
  const keyB64 = keyring.get(parsed.v);
  if (!keyB64) throw new Error(`缺少第 ${parsed.v} 版加密密钥，无法解密`);
  const key = await importAesKey(keyB64);
  const plain = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: fromB64(parsed.iv) },
    key,
    fromB64(parsed.ct),
  );
  return decoder.decode(plain);
}

/**
 * 批量加密记录中的指定字段（跳过 null/undefined/空串，保持原样以便“未填写”语义）。
 * 返回浅拷贝，不改入参。
 */
export async function encryptFields(record, fields, ctx) {
  const out = { ...record };
  for (const f of fields) {
    const v = out[f];
    if (v === null || v === undefined || v === '') continue;
    out[f] = await encryptToField(String(v), ctx);
  }
  return out;
}

/**
 * 批量解密记录中的指定字段；非加密负载的值原样保留。
 */
export async function decryptFields(record, fields, keyring) {
  const out = { ...record };
  for (const f of fields) {
    if (isEncryptedPayload(out[f])) {
      out[f] = await decryptFromField(out[f], keyring);
    }
  }
  return out;
}

/**
 * 从环境变量解析多版本密钥环。
 * @param {{ APP_ENCRYPTION_KEY?: string, ENCRYPTION_KEY_VERSION?: string|number, APP_ENCRYPTION_KEY_OLD?: string }} env
 * @returns {{ version: number, keyring: Map<number,string> }}
 */
export function resolveKeyring(env) {
  const current = env.APP_ENCRYPTION_KEY;
  if (!current) throw new Error('环境变量 APP_ENCRYPTION_KEY 未配置');
  const version = Number.parseInt(String(env.ENCRYPTION_KEY_VERSION ?? '1'), 10) || 1;
  const keyring = new Map([[version, current]]);
  if (env.APP_ENCRYPTION_KEY_OLD && version > 1) {
    keyring.set(version - 1, env.APP_ENCRYPTION_KEY_OLD);
  }
  return { version, keyring };
}
