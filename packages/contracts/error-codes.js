/**
 * 统一错误码（前后端共享契约）。
 *
 * 后端所有失败响应使用：{ ok: false, error: { code, message, traceId } }
 * 前端 core/api-client 依据 code 归一化错误，不依赖 HTTP 状态码分支。
 */
export const ERROR_CODES = {
  /** 未预期异常（服务端兜底）。 */
  INTERNAL_ERROR: 'INTERNAL_ERROR',
  /** 请求参数校验失败（400）。 */
  VALIDATION_ERROR: 'VALIDATION_ERROR',
  /** 资源不存在（404）。 */
  NOT_FOUND: 'NOT_FOUND',
  /** 未登录 / 会话令牌无效或过期（401）。 */
  AUTH_UNAUTHORIZED: 'AUTH_UNAUTHORIZED',
  /** 登录密码错误（401）。 */
  AUTH_INVALID_PASSWORD: 'AUTH_INVALID_PASSWORD',
  /** 登录频率触发指数退避锁定（429）。 */
  AUTH_RATE_LIMITED: 'AUTH_RATE_LIMITED',
  /** 非法的会话时长枚举（400）。 */
  AUTH_INVALID_DURATION: 'AUTH_INVALID_DURATION',
  /** 笔记不存在。 */
  NOTES_NOT_FOUND: 'NOTES_NOT_FOUND',
  /** 笔记标签不存在。 */
  NOTES_TAG_NOT_FOUND: 'NOTES_TAG_NOT_FOUND',
  /** 笔记标签重名。 */
  NOTES_TAG_DUPLICATE: 'NOTES_TAG_DUPLICATE',
  /** 会话不存在。 */
  CHAT_CONVERSATION_NOT_FOUND: 'CHAT_CONVERSATION_NOT_FOUND',
  /** 设置项不存在。 */
  SETTINGS_NOT_FOUND: 'SETTINGS_NOT_FOUND',
  /** 保留键（settings:auth:*）禁止通过通用 KV 接口读写。 */
  SETTINGS_RESERVED_KEY: 'SETTINGS_RESERVED_KEY',
  /** 数据库适配器不支持的操作（如远程事务内读）。 */
  NOT_IMPLEMENTED: 'NOT_IMPLEMENTED',
};

/**
 * 必须加密存储的 app_settings key 清单（ARCHITECTURE.md § 6.3）。
 *
 * 判定标准（AGENTS.md § 8）：用户身份信息（PII）与凭据类（API Key / 第三方 Token）。
 * 写入前由 settings 模块 repository 统一调用 core/crypto 的 encryptField，
 * 禁止任何模块手写零散加解密。
 *
 * 说明：密码类字段存的是 PBKDF2 单向哈希（不可逆），哈希本身可明文入库，
 * 因此 settings:auth:password-hash 不在本清单内。
 */
export const ENCRYPTED_SETTING_KEYS = Object.freeze([
  'settings:profile',
  'accounts:webdav',
  'accounts:llm:openai',
  'accounts:llm:anthropic',
  // 大模型全局 API Key 聚合键（聊天/设置页共享；键名含 apikey → 敏感，按 AGENTS.md § 8 加密）
  'llm:apikeys',
  // 联网搜索全局 API Key 聚合键（设置页「联网搜索」写入，聊天 web search 消费；与 llm:apikeys 同级敏感）
  'llm:searchKeys',
]);

/**
 * 会话时长预设（登录页 2×4 网格，与参考项目 html-template 的 EXPIRY_MS 完全一致）。
 * labelKey 指向前端 core/i18n 的 auth.expiry.* 文案。
 */
export const AUTH_DURATIONS = Object.freeze([
  { id: '3h', labelKey: 'auth.expiry.3h', ms: 3 * 60 * 60 * 1000 },
  { id: '6h', labelKey: 'auth.expiry.6h', ms: 6 * 60 * 60 * 1000 },
  { id: '9h', labelKey: 'auth.expiry.9h', ms: 9 * 60 * 60 * 1000 },
  { id: '12h', labelKey: 'auth.expiry.12h', ms: 12 * 60 * 60 * 1000 },
  { id: '24h', labelKey: 'auth.expiry.24h', ms: 24 * 60 * 60 * 1000 },
  { id: '7d', labelKey: 'auth.expiry.7d', ms: 7 * 24 * 60 * 60 * 1000 },
  { id: '14d', labelKey: 'auth.expiry.14d', ms: 14 * 24 * 60 * 60 * 1000 },
  { id: '30d', labelKey: 'auth.expiry.30d', ms: 30 * 24 * 60 * 60 * 1000 },
]);

/**
 * “直到下次浏览器打开前保持登录”的特殊时长（参考项目 id 为 'browser'）。
 * 令牌仍带服务端过期时间（30 天兜底），前端存 sessionStorage 实现“关浏览器即失效”。
 */
export const UNTIL_BROWSER_CLOSE = 'browser';
export const UNTIL_BROWSER_CLOSE_MS = 30 * 24 * 60 * 60 * 1000;

/** 是否为合法会话时长枚举。 */
export function isDurationValid(duration) {
  return duration === UNTIL_BROWSER_CLOSE || AUTH_DURATIONS.some((d) => d.id === duration);
}

/** 取会话时长的毫秒数（非法值返回 null）。 */
export function durationToMs(duration) {
  if (duration === UNTIL_BROWSER_CLOSE) return UNTIL_BROWSER_CLOSE_MS;
  const found = AUTH_DURATIONS.find((d) => d.id === duration);
  return found ? found.ms : null;
}
