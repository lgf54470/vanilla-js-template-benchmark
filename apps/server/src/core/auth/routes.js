/**
 * core/auth/routes.js —— 登录网关路由（ARCHITECTURE.md § 6.4）
 *
 * POST /api/auth/login   唯一免鉴权接口：校验密码 → 签发令牌
 * GET  /api/auth/session 会话自检（前端启动时验证本地令牌有效性）
 * POST /api/auth/logout  无状态登出占位（真正清理发生在客户端存储层）
 *
 * 暴力破解防护：按来源 IP 计数，连续失败触发指数退避锁定。
 */
import { Hono } from 'hono';
import { ALL_DURATIONS } from '../../../../../packages/contracts/session-durations.js';
import { ERROR_CODES } from '../../../../../packages/contracts/error-codes.js';
import { ok, fail } from '../http/response.js';
import { getRuntimeEnv } from '../env.js';
import { createLogger } from '../logger/logger.js';
import { verifyPassword } from './password.js';
import { createSessionToken } from './token.js';
import { getLoginRateLimiter } from './rate-limit.js';
import { requireAuth } from './middleware.js';

const log = createLogger({ app: 'server', module: 'auth' });

const authRoutes = new Hono();

/** 从请求头解析来源 IP（反代场景取 X-Forwarded-For 第一段） */
function clientKey(c) {
  const fwd = c.req.header('x-forwarded-for');
  if (fwd) return fwd.split(',')[0].trim();
  return c.req.header('x-real-ip') ?? 'local';
}

authRoutes.post('/login', async (c) => {
  let body;
  try {
    body = await c.req.json();
  } catch {
    return fail(c, 400, ERROR_CODES.VALIDATION_ERROR, { params: { field: 'body(JSON)' } });
  }

  const password = body?.password;
  const duration = body?.duration;
  if (typeof password !== 'string' || password.length === 0) {
    return fail(c, 400, ERROR_CODES.VALIDATION_ERROR, { params: { field: 'password' } });
  }
  if (!ALL_DURATIONS.includes(duration)) {
    return fail(c, 400, ERROR_CODES.VALIDATION_ERROR, {
      params: { field: 'duration' },
      details: ALL_DURATIONS,
    });
  }

  const ip = clientKey(c);
  const limiter = getLoginRateLimiter();
  const lockedMs = limiter.lockedFor(ip);
  if (lockedMs > 0) {
    log.warn('login rate limited', { traceId: c.get('traceId'), retryAfterMs: lockedMs });
    return fail(c, 429, ERROR_CODES.RATE_LIMITED, { details: { retryAfterMs: lockedMs } });
  }

  const env = getRuntimeEnv();
  const stored = typeof env.AUTH_PASSWORD_HASH === 'string' ? env.AUTH_PASSWORD_HASH : undefined;
  if (!stored) throw new Error('环境变量 AUTH_PASSWORD_HASH 未配置');

  const matched = await verifyPassword(password, stored);
  if (!matched) {
    limiter.registerFailure(ip);
    log.warn('login failed', { traceId: c.get('traceId') });
    return fail(c, 401, ERROR_CODES.INVALID_CREDENTIALS);
  }

  limiter.reset(ip);
  const { token, payload } = await createSessionToken(
    { duration },
    { secret: String(env.AUTH_TOKEN_SECRET) },
  );
  log.info('login succeeded', { traceId: c.get('traceId'), dur: payload.dur });
  return ok(c, { token, expiresAt: payload.exp * 1000, duration: payload.dur });
});

authRoutes.get('/session', requireAuth, (c) => {
  const session = /** @type {{ exp: number, dur: string }} */ (c.get('session'));
  return ok(c, { expiresAt: session.exp * 1000, duration: session.dur });
});

// 无状态登出：服务端不存会话表，真正清理发生在客户端存储层
authRoutes.post('/logout', requireAuth, (c) => c.body(null, 204));

export default authRoutes;
