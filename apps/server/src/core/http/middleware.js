/**
 * core/http/middleware.js —— 全局中间件（装配顺序固定，见 ARCHITECTURE.md § 6.1）
 *
 *  1. requestId     生成/透传 X-Trace-Id
 *  2. requestLogger 记录方法/路径/状态码/耗时
 *  3. errorHandler  统一 try/catch 与响应契约
 */
import { randomUUID } from 'node:crypto';
import { ERROR_CODES } from '../../../../../packages/contracts/error-codes.js';
import { createLogger } from '../logger/logger.js';
import { AppError, fail, renderAppError } from './response.js';

const log = createLogger({ app: 'server', module: 'http' });

const TRACE_ID_RE = /^[\w-]{8,64}$/;

/** 中间件 1：traceId 透传优先，否则新生成 */
export async function requestId(c, next) {
  const incoming = c.req.header('x-trace-id');
  const traceId = incoming && TRACE_ID_RE.test(incoming) ? incoming : randomUUID();
  c.set('traceId', traceId);
  await next();
  if (!c.res.headers.get('x-trace-id')) c.header('x-trace-id', traceId);
}

/** 中间件 2：访问日志（健康检查降为 debug 避免刷屏） */
export async function requestLogger(c, next) {
  const start = performance.now();
  await next();
  const ms = Math.round((performance.now() - start) * 100) / 100;
  const fields = {
    method: c.req.method,
    path: c.req.path,
    status: c.res.status,
    ms,
    traceId: c.get('traceId'),
  };
  if (c.req.path === '/api/health') log.debug('request', fields);
  else log.info('request', fields);
}

/** 中间件 3：错误兜底。AppError → 契约响应；未知异常 → 500 并记录堆栈 */
export async function errorHandler(c, next) {
  try {
    await next();
  } catch (err) {
    const rendered = await renderAppError(c, err);
    if (rendered) {
      // 4xx 属于正常业务失败，debug 即可；5xx 的 AppError 较罕见，warn
      if (err instanceof AppError && err.status >= 500) {
        log.warn('handled server error', { code: err.code, path: c.req.path });
      } else {
        log.debug('handled client error', { code: err.code, path: c.req.path });
      }
      c.res = rendered;
      return;
    }
    log.error('unhandled request failure', /** @type {Error} */ (err), {
      method: c.req.method,
      path: c.req.path,
      traceId: c.get('traceId'),
    });
    c.res = fail(c, 500, ERROR_CODES.INTERNAL_ERROR);
  }
}
