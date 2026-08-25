/**
 * 集成测试装配：Hono app + 内存 SQLite（密码从 env 或开发默认 admin）。
 * 直接 app.request()，不起真实服务器。
 */

import { SqliteAdapter } from '../../src/core/adapters/db/sqlite.adapter.js';
import { createApp } from '../../src/app.js';
import { applyMigrations } from '../../../../scripts/migrate.mjs';
import { createNullLogger } from '../../src/core/logger/index.js';

export const TEST_PASSWORD = 'admin123';
export const TOKEN_SECRET = 'MDEyMzQ1Njc4OWFiY2RlZjAxMjM0NTY3ODlhYmNkZWY=';
export const ENCRYPTION_KEY = 'YWJjZGVmZ2hpamtsbW5vcHFyc3R1dnd4eXoxMjM0NTY=';

export async function createTestApp({ env: envOverrides = {} } = {}) {
  const db = new SqliteAdapter(':memory:');
  await applyMigrations(db, { logger: createNullLogger() });
  // AUTH_PASSWORD_HASH 留空 → app.js 在内存生成 admin123 哈希
  // 种子数据落在默认工作空间（0003 迁移后复合主键 (workspace_id, key)，与前端默认工作空间一致）
  await db.run(
    "INSERT INTO app_settings (workspace_id, key, value, is_encrypted, updated_at) VALUES ('ws-default', 'settings:display', ?, 0, ?)",
    [JSON.stringify({ locale: 'zh-CN', theme: 'system' }), Date.now()],
  );
  const app = createApp({
    db,
    env: {
      NODE_ENV: 'test',
      DEFAULT_LOCALE: 'zh-CN',
      AUTH_TOKEN_SECRET: TOKEN_SECRET,
      APP_ENCRYPTION_KEY: ENCRYPTION_KEY,
      // 测试默认走“可信代理”路径：集成测试用 X-Forwarded-For 模拟来源 IP
      TRUST_PROXY: 'true',
      // AUTH_PASSWORD_HASH 留空 → app.js 在内存生成 admin 哈希
      ...envOverrides,
    },
    logger: createNullLogger(),
  });
  return { app, db, close: () => db.close() };
}

/** 登录并返回会话令牌。 */
export async function login(app, { password = TEST_PASSWORD, duration = '24h' } = {}) {
  const res = await app.request('/api/auth/login', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ password, duration }),
  });
  const json = await res.json();
  if (!json.ok) throw new Error(`login failed: ${JSON.stringify(json)}`);
  return json.data;
}

/** 带鉴权的 JSON 请求辅助。 */
export async function authed(app, path, { token, method = 'GET', body } = {}) {
  const res = await app.request(path, {
    method,
    headers: {
      'content-type': 'application/json',
      'x-auth-password': token,
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: res.status, json: await res.json() };
}