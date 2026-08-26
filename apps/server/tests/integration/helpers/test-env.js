/**
 * tests/integration/helpers/test-env.js —— 集成测试公共脚手架
 *
 * 职责：
 *  - 生成低迭代成本的测试密码哈希与固定密钥；
 *  - 通过 resetRuntimeEnv 注入完全隔离的环境（不读 .env）；
 *  - 提供 login() 便捷调用。
 * 数据库类用例在此基础上追加 SQLITE_PATH=':memory:' 与迁移应用
 * （见 db-migrations 相关 helper，随迁移基建提交引入）。
 */
import { hashPassword } from '../../../src/core/auth/password.js';
import { resetRuntimeEnv } from '../../../src/core/env.js';

export const TEST_PASSWORD = 'integration-test-password-123';

const b64 = (text) => Buffer.from(text, 'utf8').toString('base64');

/**
 * @param {Record<string, unknown>} [overrides]
 */
export async function setupTestEnv(overrides = {}) {
  const env = {
    NODE_ENV: 'test',
    LOG_LEVEL: 'error',
    AUTH_PASSWORD_HASH: await hashPassword(TEST_PASSWORD, { iterations: 2000 }),
    AUTH_TOKEN_SECRET: b64('integration-secret-0123456789abcd'),
    APP_ENCRYPTION_KEY: b64('integration-key-0123456789abcdefg'.slice(0, 32)),
    DEFAULT_LOCALE: 'zh-CN',
    ...overrides,
  };
  resetRuntimeEnv(env);
  return env;
}

/** @param {import('hono').Hono} app */
export function makeLogin(app) {
  /**
   * @param {{ password?: string, duration?: string, ip?: string, locale?: string }} [input]
   */
  return async function login(input = {}) {
    const headers = {};
    if (input.ip) headers['x-forwarded-for'] = input.ip;
    if (input.locale) headers['accept-language'] = input.locale;
    const res = await app.request('/api/auth/login', {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...headers },
      body: JSON.stringify({
        password: input.password ?? TEST_PASSWORD,
        duration: input.duration ?? '24h',
      }),
    });
    const body = await res.json();
    return { res, body };
  };
}
