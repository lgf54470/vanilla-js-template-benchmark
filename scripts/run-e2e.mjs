#!/usr/bin/env node
/**
 * scripts/run-e2e.mjs —— E2E 运行器（ARCHITECTURE.md § 7）。
 *
 * 流程：
 *   1. 以临时 SQLite + 临时端口启动 dev 服务器（AUTH_PASSWORD_HASH 为空 → 内存默认密码 admin123）；
 *   2. 启动本机 Chrome（CDP 驱动，找不到 Chrome 则跳过并提示）；
 *   3. 依次运行 apps/web/tests/e2e/*.test.js 中的场景（每个文件导出 async run({ client, baseUrl })）；
 *   4. 汇总结果，失败退出码 1。
 */

import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { mkdtempSync, rmSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { CdpClient, findChrome } from './cdp-client.mjs';
import { loadDotEnv } from './env.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

loadDotEnv();

if (!findChrome()) {
  console.warn('⚠  未找到 Chrome/Chromium，跳过 E2E（设置 CHROME_PATH 后运行 just test-e2e）');
  process.exit(0);
}

const port = 3300 + Math.floor(Math.random() * 500);
const baseUrl = `http://127.0.0.1:${port}`;
const tmpDbDir = mkdtempSync(path.join(tmpdir(), 'fb-e2e-db-'));
const tmpDb = path.join(tmpDbDir, 'app.db');

const child = spawn(process.execPath, ['scripts/dev.mjs'], {
  cwd: ROOT,
  stdio: 'ignore',
  env: {
    ...process.env,
    PORT: String(port),
    SQLITE_PATH: tmpDb,
    DATABASE_DRIVER: 'sqlite', // E2E 固定本地 SQLite，避免命中远端 Turso
    NODE_ENV: 'test',
    // 默认密码逻辑：AUTH_PASSWORD_HASH 为空 → app.js 内存生成开发默认密码 admin123
    AUTH_PASSWORD_HASH: '',
    LOG_LEVEL: 'error',
  },
});

async function waitForServer() {
  for (let i = 0; i < 100; i += 1) {
    try {
      const res = await fetch(`${baseUrl}/api/health`);
      if (res.ok) return;
    } catch {
      /* retry */
    }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error('E2E dev server 未就绪');
}

let client;
let failures = 0;
let passed = 0;

try {
  await waitForServer();
  client = await CdpClient.launch({ port: port + 1 });

  // 收集页面 console 错误，等待超时时一并输出便于定位
  const pageErrors = [];
  client.onConsole((msg) => {
    if (msg.method === 'Runtime.exceptionThrown') {
      const d = msg.params?.exceptionDetails;
      pageErrors.push(`[exception] ${d?.text ?? ''} ${d?.exception?.description ?? ''}`.trim());
    } else if (msg.params?.type === 'error') {
      const args = msg.params?.args ?? [];
      pageErrors.push(`[console.error] ${args.map((a) => a.value ?? a.description ?? '').join(' ')}`);
    }
  });

  const e2eDir = path.join(ROOT, 'apps/web/tests/e2e');
  const files = readdirSync(e2eDir).filter((f) => f.endsWith('.test.js'));
  if (files.length === 0) {
    console.warn('⚠  没有发现 E2E 用例');
  }

  for (const file of files) {
    const mod = await import(path.join(e2eDir, file));
    const name = mod.name ?? file;
    try {
      await mod.run({ client, baseUrl });
      passed += 1;
      console.log(`✔  ${name}`);
    } catch (err) {
      failures += 1;
      console.error(`✖  ${name}: ${err.message}`);
      if (pageErrors.length > 0) {
        console.error('  页面错误：');
        for (const e of pageErrors.slice(0, 10)) console.error(`    ${e}`);
      }
    }
  }
} catch (err) {
  failures += 1;
  console.error(`✖  E2E 运行器失败: ${err.message}`);
} finally {
  await client?.close();
  child.kill();
  rmSync(tmpDbDir, { recursive: true, force: true });
}

console.log(`\nE2E 结果：通过 ${passed}，失败 ${failures}`);
process.exit(failures > 0 ? 1 : 0);
