/**
 * core/http/response.js —— 统一响应封装与全局中间件（ARCHITECTURE.md § 6.7）。
 *
 * 成功：{ ok: true, data }
 * 失败：{ ok: false, error: { code, message, traceId } }
 */

import { AppError } from './errors.js';

/** 成功响应。 */
export function ok(c, data, status = 200) {
  return c.json({ ok: true, data }, status);
}

/** 失败响应（message 已本地化）。 */
export function fail(c, status, code, message, traceId) {
  return c.json({ ok: false, error: { code, message, traceId } }, status);
}

/**
 * 安全响应头中间件（docs/security/audit-2026-08-25.md S-03）。
 * 为所有 API 响应补充基础安全头；文档型响应（HTML）的严格 CSP 由静态服务器下发
 * （scripts/static-server.mjs 的 STRICT_CSP），两者互补。
 */
export function securityHeadersMiddleware(c, next) {
  return next().then(() => {
    c.header('x-content-type-options', 'nosniff');
    c.header('x-frame-options', 'DENY');
    c.header('referrer-policy', 'no-referrer');
    // XSS Auditor 已废弃且本身存在被绕过的历史问题，现代建议显式关闭（0）
    c.header('x-xss-protection', '0');
  });
}

/**
 * requestId 中间件：生成/透传 X-Trace-Id，写入上下文并回传响应头。
 */
export function requestIdMiddleware(c, next) {
  const incoming = c.req.header('x-trace-id');
  const traceId = incoming && /^[0-9a-f-]{8,64}$/i.test(incoming) ? incoming : crypto.randomUUID();
  c.set('traceId', traceId);
  return next().then(() => {
    c.header('x-trace-id', traceId);
  });
}

/**
 * 访问日志中间件：记录方法/路径/状态/耗时/traceId。
 */
export function accessLogMiddleware(logger) {
  return async (c, next) => {
    const start = Date.now();
    const method = c.req.method;
    const path = new URL(c.req.url).pathname;
    await next();
    const ms = Date.now() - start;
    logger.info('request completed', {
      method,
      path,
      status: c.res.status,
      ms,
      traceId: c.get('traceId'),
    });
  };
}

/**
 * 全局错误处理：AppError → 对应状态码；其余 → 500 并记录堆栈。
 * @param {{ logger: object; localizeError: (code: string, locale: string) => string; resolveLocale: (c: object) => string }} deps
 */
export function errorHandler({ logger, localizeError, resolveLocale }) {
  return (err, c) => {
    const traceId = c.get('traceId');
    const locale = resolveLocale(c);
    if (err instanceof AppError) {
      if (err.status >= 500) {
        logger.error('request failed', err, { code: err.code, traceId });
      } else {
        logger.warn('request rejected', { code: err.code, status: err.status, traceId });
      }
      return fail(c, err.status, err.code, localizeError(err.code, locale), traceId);
    }
    logger.error('unhandled error', err, { traceId });
    return fail(c, 500, 'INTERNAL_ERROR', localizeError('INTERNAL_ERROR', locale), traceId);
  };
}

/** 404 兜底。 */
export function notFoundHandler({ localizeError, resolveLocale }) {
  return (c) => {
    const traceId = c.get('traceId');
    return fail(c, 404, 'NOT_FOUND', localizeError('NOT_FOUND', resolveLocale(c)), traceId);
  };
}
