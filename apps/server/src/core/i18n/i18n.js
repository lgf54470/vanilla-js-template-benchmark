/**
 * core/i18n/i18n.js —— 服务端错误消息本地化（ARCHITECTURE.md § 6.7）
 *
 * 语言来源优先级：请求头 X-Locale > Accept-Language > env.DEFAULT_LOCALE。
 * 翻译缺失时逐级回退：目标语言 → en → key 本身（保证永不抛错）。
 */
import zhCN from './locales/zh-CN.json' with { type: 'json' };
import zhTW from './locales/zh-TW.json' with { type: 'json' };
import en from './locales/en.json' with { type: 'json' };

/** 支持的语言清单（顺序即优先级） */
export const SUPPORTED_LOCALES = Object.freeze(['zh-CN', 'zh-TW', 'en']);

const CATALOGS = {
  'zh-CN': zhCN,
  'zh-TW': zhTW,
  en,
};

const BASE_LANG_MAP = { zh: 'zh-CN', en: 'en' };

/**
 * 从 Accept-Language / X-Locale 头协商出受支持的语言。
 * @param {string|undefined} header
 * @param {string} [fallback] env.DEFAULT_LOCALE 或硬默认
 * @returns {string}
 */
export function negotiateLocale(header, fallback = 'zh-CN') {
  const def = SUPPORTED_LOCALES.includes(fallback) ? fallback : 'zh-CN';
  if (!header) return def;

  const candidates = header
    .split(',')
    .map((part) => {
      const [tag, ...params] = part.trim().split(';');
      let q = 1;
      for (const p of params) {
        const m = p.match(/q\s*=\s*([\d.]+)/);
        if (m) q = Number.parseFloat(m[1]);
      }
      return { tag: tag.trim(), q };
    })
    .sort((a, b) => b.q - a.q);

  for (const { tag } of candidates) {
    if (!tag) continue;
    const exact = SUPPORTED_LOCALES.find((l) => l.toLowerCase() === tag.toLowerCase());
    if (exact) return exact;
    const base = tag.split('-')[0].toLowerCase();
    if (BASE_LANG_MAP[base]) return BASE_LANG_MAP[base];
  }
  return def;
}

function lookup(locale, key) {
  let node = CATALOGS[locale];
  for (const seg of key.split('.')) {
    if (node === undefined || node === null || typeof node !== 'object') return undefined;
    node = node[seg];
  }
  return typeof node === 'string' ? node : undefined;
}

/**
 * 翻译。params 形如 { field: 'title' }，替换文案中的 {field} 占位符。
 * @param {string} locale
 * @param {string} key 点分路径，如 errors.NOTE_NOT_FOUND
 * @param {Record<string, unknown>} [params]
 */
export function translate(locale, key, params = {}) {
  const text = lookup(locale, key) ?? lookup('en', key) ?? key;
  return text.replace(/\{(\w+)\}/g, (_, name) =>
    params[name] !== undefined ? String(params[name]) : `{${name}}`,
  );
}
