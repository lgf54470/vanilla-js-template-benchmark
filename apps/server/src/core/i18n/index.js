/**
 * core/i18n —— 服务端错误消息本地化（zh-CN / zh-TW / en）。
 *
 * 语言解析优先级：X-Locale 请求头 > Accept-Language > DEFAULT_LOCALE 环境变量 > zh-CN。
 * 前端 core/api-client 会携带 X-Locale（与用户当前语言一致），保证报错语言跟随界面。
 */

/** 错误码 → 各语言文案。 */
export const ERROR_MESSAGES = {
  INTERNAL_ERROR: {
    'zh-CN': '服务器内部错误，请稍后重试',
    'zh-TW': '伺服器內部錯誤，請稍後重試',
    en: 'Internal server error, please try again later',
  },
  VALIDATION_ERROR: {
    'zh-CN': '请求参数不合法',
    'zh-TW': '請求參數不合法',
    en: 'Invalid request parameters',
  },
  NOT_FOUND: {
    'zh-CN': '资源不存在',
    'zh-TW': '資源不存在',
    en: 'Resource not found',
  },
  AUTH_UNAUTHORIZED: {
    'zh-CN': '未登录或会话已过期',
    'zh-TW': '未登入或工作階段已過期',
    en: 'Not authenticated or session expired',
  },
  AUTH_INVALID_PASSWORD: {
    'zh-CN': '密码错误',
    'zh-TW': '密碼錯誤',
    en: 'Invalid password',
  },
  AUTH_RATE_LIMITED: {
    'zh-CN': '尝试过于频繁，请稍后再试',
    'zh-TW': '嘗試過於頻繁，請稍後再試',
    en: 'Too many attempts, please try again later',
  },
  AUTH_INVALID_DURATION: {
    'zh-CN': '非法的会话时长',
    'zh-TW': '非法的工作階段時長',
    en: 'Invalid session duration',
  },
  NOTES_NOT_FOUND: {
    'zh-CN': '笔记不存在',
    'zh-TW': '筆記不存在',
    en: 'Note not found',
  },
  NOTES_TAG_NOT_FOUND: {
    'zh-CN': '标签不存在',
    'zh-TW': '標籤不存在',
    en: 'Tag not found',
  },
  NOTES_TAG_DUPLICATE: {
    'zh-CN': '标签已存在',
    'zh-TW': '標籤已存在',
    en: 'Tag already exists',
  },
  CHAT_CONVERSATION_NOT_FOUND: {
    'zh-CN': '会话不存在',
    'zh-TW': '對話不存在',
    en: 'Conversation not found',
  },
  SETTINGS_NOT_FOUND: {
    'zh-CN': '设置项不存在',
    'zh-TW': '設定項目不存在',
    en: 'Setting not found',
  },
  SETTINGS_RESERVED_KEY: {
    'zh-CN': '该设置键为保留键，禁止通过通用接口读写',
    'zh-TW': '此設定鍵為保留鍵，禁止透過通用介面讀寫',
    en: 'Reserved setting key, not allowed via generic API',
  },
  NOT_IMPLEMENTED: {
    'zh-CN': '当前平台暂不支持该操作',
    'zh-TW': '目前平台暫不支援此操作',
    en: 'Not supported on this platform',
  },
};

const LOCALES = ['zh-CN', 'zh-TW', 'en'];
export const DEFAULT_LOCALE = 'zh-CN';

/** 从请求头解析语言。 */
export function resolveLocale(c, envDefault = 'zh-CN') {
  const header = c.req.header('x-locale') ?? c.req.header('accept-language') ?? '';
  if (LOCALES.includes(header.trim())) return header.trim();
  if (header.includes('zh-Hant') || header.includes('zh-TW')) return 'zh-TW';
  if (header.includes('zh')) return 'zh-CN';
  if (header.includes('en')) return 'en';
  const fallback = String(envDefault ?? 'zh-CN');
  return LOCALES.includes(fallback) ? fallback : DEFAULT_LOCALE;
}

/** 错误码本地化；未知码回退英文再回退码本身。 */
export function localizeError(code, locale) {
  const table = ERROR_MESSAGES[code];
  if (!table) return code;
  return table[locale] ?? table[DEFAULT_LOCALE] ?? table.en ?? code;
}

/** 供 errorHandler 注入使用。 */
export function createErrorLocalizer(envDefault) {
  return {
    resolveLocale: (c) => resolveLocale(c, envDefault),
    localizeError: (code, locale) => localizeError(code, locale),
  };
}
