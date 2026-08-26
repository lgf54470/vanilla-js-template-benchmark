/**
 * core/http/response.js —— 统一响应契约（ARCHITECTURE.md § 6.7）
 *
 * 成功：{ ok: true, data }
 * 失败：{ ok: false, error: { code, message, traceId?, details? } }
 * 错误消息按请求语言本地化（core/i18n），错误码取自 contracts。
 */
import { ERROR_CODES } from '../../../../../packages/contracts/error-codes.js';
import { negotiateLocale, translate } from '../i18n/i18n.js';
import { envValue } from '../env.js';
import { createLogger } from '../logger/logger.js';

const log = createLogger({ app: 'server', module: 'http' });

/** 业务可预期错误：errorHandler 据此生成契约化响应而非 500 */
export class AppError extends Error {
  /**
   * @param {number} status HTTP 状态码
   * @param {string} code ERROR_CODES 之一
   * @param {{ field?: string, params?: Record<string, unknown>, details?: unknown }} [options]
   */
  constructor(status, code, options = {}) {
    super(code);
    this.name = 'AppError';
    this.status = status;
    this.code = code;
    this.field = options.field;
    this.params = options.params ?? {};
    this.details = options.details;
  }
}

/** 快捷抛出 400 校验错误 */
export function validationError(field, details) {
  return new AppError(400, ERROR_CODES.VALIDATION_ERROR, { field, details });
}

/** 快捷抛出 404 */
export function notFound(code = ERROR_CODES.NOT_FOUND) {
  return new AppError(404, code);
}

/** @returns {Response} 成功信封 */
export function ok(c, data, status = 200) {
  return c.json({ ok: true, data }, status);
}

/**
 * @returns {Response} 失败信封（含本地化消息与 traceId）
 */
export function fail(c, status, code, { params, details } = {}) {
  const locale = negotiateLocale(
    c.req.header('x-locale') ?? c.req.header('accept-language'),
    /** @type {string} */ (envValue('DEFAULT_LOCALE', 'zh-CN')),
  );
  const message = translate(locale, `errors.${code}`, params);
  const traceId = c.get('traceId');
  return c.json(
    {
      ok: false,
      error: {
        code,
        message,
        ...(traceId ? { traceId } : {}),
        ...(details !== undefined ? { details } : {}),
      },
    },
    status,
  );
}

/** 在路由外（如中间件前置校验）直接构造 AppError 后由 errorHandler 兜底 */
export function throwApp(status, code, options) {
  throw new AppError(status, code, options);
}

// 供 errorHandler 使用：把 AppError 转成响应；此处单独导出以便测试复用
export async function renderAppError(c, err) {
  if (!(err instanceof AppError)) return null;
  if (err.status >= 500) {
    log.warn('app error rendered as failure', { code: err.code, status: err.status });
  }
  return fail(c, err.status, err.code, {
    params: err.field ? { field: err.field } : err.params,
    details: err.details,
  });
}
