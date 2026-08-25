/**
 * core/auth/routes.js —— 登录接口（POST /api/auth/login，公开，无需鉴权）。
 *
 * 流程（ARCHITECTURE.md § 6.4）：
 *   校验 body { password, duration } → 暴力破解防护 → 常数时间校验密码哈希
 *   → 签发 HMAC-SHA256 会话令牌 → 响应 { token, expiresAt }
 *
 * 依赖全部注入（getPasswordHash 等），core 不感知具体模块（由 app.js 组装）。
 */

import { Hono } from 'hono';
import { isDurationValid, durationToMs } from '../../../../../packages/contracts/error-codes.js';
import { ok, fail } from '../http/response.js';
import { AppError, validationError } from '../http/errors.js';
import { requiredString } from '../http/validate.js';

/**
 * @param {{
 *   getPasswordHash: () => Promise<string|null>;
 *   verifyPassword: (password: string, hash: string) => Promise<boolean>;
 *   signToken: (payload: object, secret: Uint8Array, ttlMs: number) => Promise<{ token: string; expiresAt: number }>;
 *   tokenSecret: Uint8Array;
 *   bruteForce: { isLocked: (ip: string) => boolean; registerFailure: (ip: string) => number; reset: (ip: string) => void };
 *   revokeToken: (jti: string, expiresAt: number) => void;
 *   logger: object;
 *   localizeError: (code: string, locale: string) => string;
 *   resolveLocale: (c: object) => string;
 *   clientIp: (c: object) => string;
 * }} deps
 */
export function createAuthRoutes(deps) {
  const {
    getPasswordHash,
    verifyPassword,
    signToken,
    tokenSecret,
    bruteForce,
    revokeToken,
    logger,
    localizeError,
    resolveLocale,
    clientIp,
  } = deps;

  const app = new Hono();

  app.post('/login', async (c) => {
    const traceId = c.get('traceId');
    const locale = resolveLocale(c);
    const ip = clientIp(c);

    let body;
    try {
      body = await c.req.json();
    } catch {
      throw validationError({ body: 'invalid JSON' });
    }
    const password = requiredString(body?.password, 'password', { max: 1024 });
    const duration = body?.duration;
    if (!isDurationValid(duration)) {
      throw new AppError('AUTH_INVALID_DURATION', { status: 400 });
    }

    if (bruteForce.isLocked(ip)) {
      logger.warn('login blocked by rate limit', { ip, traceId });
      return fail(c, 429, 'AUTH_RATE_LIMITED', localizeError('AUTH_RATE_LIMITED', locale), traceId);
    }

    const storedHash = await getPasswordHash();
    const valid = storedHash ? await verifyPassword(password, storedHash) : false;
    if (!valid) {
      const lockUntil = bruteForce.registerFailure(ip);
      logger.warn('login failed: invalid password', {
        ip,
        traceId,
        lockedUntil: new Date(lockUntil).toISOString(),
      });
      return fail(c, 401, 'AUTH_INVALID_PASSWORD', localizeError('AUTH_INVALID_PASSWORD', locale), traceId);
    }

    bruteForce.reset(ip);
    const ttlMs = durationToMs(duration);
    const { token, expiresAt } = await signToken({ sid: crypto.randomUUID(), dur: duration }, tokenSecret, ttlMs);
    logger.info('login succeeded', { ip, traceId });
    return ok(c, { token, expiresAt }, 200);
  });

  // 登出：需要有效令牌（非公开路径，走全局鉴权中间件）；把当前令牌的 jti 加入
  // 撤销黑名单，使该令牌在服务端立即失效（S-04）。
  app.post('/logout', async (c) => {
    const traceId = c.get('traceId');
    const session = c.get('session');
    if (session?.jti && typeof session.exp === 'number') {
      revokeToken(session.jti, session.exp);
      logger.info('session revoked on logout', { traceId });
    }
    return ok(c, { loggedOut: true });
  });

  return app;
}
