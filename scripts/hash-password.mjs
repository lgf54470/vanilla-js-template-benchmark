#!/usr/bin/env node
/**
 * scripts/hash-password.mjs —— 网关密码哈希生成 CLI（ADR-0001 Tier 2 开发态工具）
 *
 * 实现统一收敛在 apps/server/src/core/auth/password.js（单一真源），
 * 本文件只负责交互与输出。生成的串填入 `.env` 的 AUTH_PASSWORD_HASH：
 *   pbkdf2$sha256$<iterations>$<salt-base64>$<hash-base64>
 *
 * 用法：
 *   node scripts/hash-password.mjs                        # 交互式输入
 *   node scripts/hash-password.mjs --password <明文>       # 非交互式（CI/E2E 用）
 *   node scripts/hash-password.mjs --verify <明文> <哈希>   # 校验已有哈希
 */
import readline from 'node:readline/promises';
import { stdin as input, stdout as output } from 'node:process';
import { hashPassword, verifyPassword } from '../apps/server/src/core/auth/password.js';

function parseArgs(argv) {
  const get = (flag) => {
    const i = argv.indexOf(flag);
    return i >= 0 ? argv[i + 1] : undefined;
  };
  return {
    password: get('--password'),
    verifyPair: get('--verify'),
    iterations: Number.parseInt(get('--iterations') ?? '', 10) || undefined,
  };
}

async function main() {
  const args = parseArgs(process.argv.slice(2));

  if (args.verifyPair) {
    const [plain, stored] = args.verifyPair.split('::');
    const ok = await verifyPassword(plain, stored);
    process.stdout.write(`${ok ? 'MATCH' : 'MISMATCH'}\n`);
    process.exitCode = ok ? 0 : 1;
    return;
  }

  let password = args.password;
  if (!password) {
    const rl = readline.createInterface({ input, output });
    password = await rl.question('设置网关密码（输入将回显，请注意环境）: ');
    rl.close();
    if (!password || password.length < 6) {
      console.error('密码不能为空且至少 6 位。');
      process.exitCode = 1;
      return;
    }
  }

  const hash = await hashPassword(password, { iterations: args.iterations });
  console.log('\n已生成 AUTH_PASSWORD_HASH（复制到 .env）：\n');
  console.log(hash);
  console.log('\n注意：请勿把含真实哈希的 .env 提交到仓库。');
}

if (import.meta.url === `file://${process.argv[1]}`) {
  await main();
}
