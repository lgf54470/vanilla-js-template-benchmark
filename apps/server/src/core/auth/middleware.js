/**
 * core/auth/middleware.js —— X-Auth-Password 全局鉴权（ARCHITECTURE.md § 6.4）
 *
 * 除 /api/health 与 /api/auth/login 外的所有 /api/* 请求必须携带有效令牌；
 * 校验失败一律返回契约化的 401 UNAUTHORIZED，前端据此广播会话过期事件。
 */
import { ERROR_CODES } from '../../../../../packages/contracts/error-codes.js';
import { getRuntimeEnv } from '../env.js';
import { fail } from '../http/response.js';
import { verifySessionToken } from './token.js';

/** @param {import('hono').Context} c @param {() => Promise<void>} next */
export async function requireAuth(c, next) {
  const token = c.req.header('x-auth-password');
  const secret = String(getRuntimeEnv().AUTH_TOKEN_SECRET ?? '');
  const payload = await verifySessionToken(token, { secret });
  if (!payload) {
    return fail(c, 401, ERROR_CODES.UNAUTHORIZED);
  }
  c.set('session', payload);
  await next();
  return undefined;
}
