/**
 * packages/contracts/error-codes.js —— 统一错误码常量（ARCHITECTURE.md § 6.7）
 *
 * 服务端 core/http 的 fail() 与前端 api-client 的错误归一化共用此清单；
 * 错误消息的本地化文案见 apps/server/src/core/i18n/locales/errors.*。
 */
export const ERROR_CODES = Object.freeze({
  /** 未携带或无效的会话令牌 */
  UNAUTHORIZED: 'UNAUTHORIZED',
  /** 已认证但无权限（模板预留，当前单密码模型不会触发） */
  FORBIDDEN: 'FORBIDDEN',
  /** 登录密码错误 */
  INVALID_CREDENTIALS: 'INVALID_CREDENTIALS',
  /** 触发暴力破解防护锁定 */
  RATE_LIMITED: 'RATE_LIMITED',
  /** 请求参数校验失败 */
  VALIDATION_ERROR: 'VALIDATION_ERROR',
  /** 资源不存在 */
  NOT_FOUND: 'NOT_FOUND',
  /** 未捕获的服务端异常 */
  INTERNAL_ERROR: 'INTERNAL_ERROR',

  // ---- notes 模块 ----
  NOTE_NOT_FOUND: 'NOTE_NOT_FOUND',
  TAG_NOT_FOUND: 'TAG_NOT_FOUND',

  // ---- chat 模块 ----
  CONVERSATION_NOT_FOUND: 'CONVERSATION_NOT_FOUND',
  MESSAGE_NOT_FOUND: 'MESSAGE_NOT_FOUND',
});
