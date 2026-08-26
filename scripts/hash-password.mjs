#!/usr/bin/env node
/**
 * scripts/hash-password.mjs —— 网关密码哈希生成器（ADR-0001 Tier 2 开发态工具）
 *
 * 生成 `.env` 中 `AUTH_PASSWORD_HASH` 所需的单向哈希，格式：
 *   pbkdf2$sha256$<iterations>$<salt-base64>$<hash-base64>
 * 使用 Web Crypto PBKDF2-SHA256（Tier 1 平台原生能力），不引入任何依赖。
 * 校验逻辑见 apps/server/src/core/auth/password.js（常数时间比较）。
 *
 * 用法：
 *   node scripts/hash-password.mjs                     # 交互式输入
 *   node scripts/hash-password.mjs --password <明文>    # 非交互式（CI/E2E 用）
 *   node scripts/hash-password.mjs --verify <明文> <哈希>  # 校验已有哈希
 */
import readline from 'node:readline/promises';
import { stdin as input, stdout as output } from 'node:process';

const DEFAULT_ITERATIONS = 600_000;
const encoder = new TextEncoder();

/** @returns {Promise<ArrayBuffer>} 派生的 256 位密钥位 */
async function deriveBits(password, salt, iterations) {
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(password),
    'PBKDF2',
    false,
    ['deriveBits'],
  );
  return crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt, iterations },
    key,
    256,
  );
}

/** 生成 `pbkdf2$sha256$<iter>$<salt-b64>$<hash-b64>` 格式的哈希串 */
export async function hashPassword(password, { iterations = DEFAULT_ITERATIONS } = {}) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const bits = await deriveBits(password, salt, iterations);
  const b64 = (buf) => Buffer.from(buf).toString('base64');
  return `pbkdf2$sha256$${iterations}$${b64(salt)}$${b64(bits)}`;
}

/** 常数时间校验密码是否匹配存储的哈希串 */
export async function verifyPassword(password, stored) {
  const parts = String(stored || '').split('$');
  if (parts.length !== 5 || parts[0] !== 'pbkdf2' || parts[1] !== 'sha256') return false;
  const iterations = Number.parseInt(parts[2], 10);
  if (!Number.isFinite(iterations) || iterations <= 0) return false;
  const salt = Uint8Array.from(Buffer.from(parts[3], 'base64'));
  const expected = Uint8Array.from(Buffer.from(parts[4], 'base64'));
  const actual = Uint8Array.from(await deriveBits(password, salt, iterations));
  if (actual.byteLength !== expected.byteLength) return false;
  return crypto.subtle.timingSafeEqual(actual, expected);
}

function parseArgs(argv) {
  const get = (flag) => {
    const i = argv.indexOf(flag);
    return i >= 0 ? argv[i + 1] : undefined;
  };
  return {
    password: get('--password'),
    verifyPasswordFlag: get('--verify'),
    iterations: Number.parseInt(get('--iterations') ?? '', 10) || DEFAULT_ITERATIONS,
  };
}

async function main() {
  const args = parseArgs(process.argv.slice(2));

  if (args.verifyPasswordFlag) {
    const [plain, stored] = args.verifyPasswordFlag.split('::');
    const ok = await verifyPassword(plain, stored);
    process.stdout.write(`${ok ? 'MATCH' : 'MISMATCH'}\n`);
    process.exitCode = ok ? 0 : 1;
    return;
  }

  let password = args.password;
  if (!password) {
    const rl = readline.createInterface({ input, output });
    password = await rl.question('设置网关密码（输入将回显，请注意环境）: ');
    if (!password || password.length < 6) {
      console.error('密码不能为空且至少 6 位。');
      process.exitCode = 1;
      rl.close();
      return;
    }
    rl.close();
  }

  const hash = await hashPassword(password, { iterations: args.iterations });
  console.log('\n已生成 AUTH_PASSWORD_HASH（复制到 .env）：\n');
  console.log(hash);
  console.log('\n注意：请勿把含真实哈希的 .env 提交到仓库。');
}

if (import.meta.url === `file://${process.argv[1]}`) {
  await main();
}
