/**
 * core/i18n —— 极简 i18n（ARCHITECTURE.md § 5.6，零依赖）。
 *
 * - 全局文案：core/i18n/locales/{zh-CN,zh-TW,en}.json
 * - 模块文案：modules/<id>/locales/{...}.json，随模块懒加载按需拉取
 * - t(key, params) 支持点路径与 {name} 插值；缺失 key 回退原 key 并 warn 一次
 * - 日期/数字/相对时间格式化委托原生 Intl
 *
 * 注意：locale JSON 的加载使用 fetch（core/i18n 是边界检查豁免的 fetch 入口之一）。
 * 注入 loader 便于单元测试。
 */

export function createI18n({ defaultLocale = 'zh-CN', baseUrl = '', logger, loader, eventBus } = {}) {
  let locale = defaultLocale;
  const coreMessages = new Map(); // locale -> object
  const moduleMessages = new Map(); // `${moduleId}:${locale}` -> object
  const warned = new Set();
  const bus = eventBus ?? { emit: () => {} };
  // Intl formatter 缓存：同 locale + 同选项复用，避免列表渲染时每次 new Intl.*。
  const formatters = new Map(); // `${locale}:${kind}:${optsJSON}` -> formatter

  /** 默认 loader：相对当前文件解析并 fetch JSON。 */
  const defaultLoader = async (url) => {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`i18n load failed: ${url} (${res.status})`);
    return res.json();
  };
  const loadJson = loader ?? defaultLoader;

  function moduleUrl(moduleId, l) {
    return `${baseUrl}${new URL(`../../modules/${moduleId}/locales/${l}.json`, import.meta.url).href}`;
  }

  function coreUrl(l) {
    return `${baseUrl}${new URL(`./locales/${l}.json`, import.meta.url).href}`;
  }

  function deepMerge(target, source) {
    const out = { ...target };
    for (const [key, value] of Object.entries(source ?? {})) {
      if (value && typeof value === 'object' && !Array.isArray(value)) {
        out[key] = deepMerge(out[key] ?? {}, value);
      } else {
        out[key] = value;
      }
    }
    return out;
  }

  function lookup(messages, key) {
    return key.split('.').reduce((acc, part) => (acc && typeof acc === 'object' ? acc[part] : undefined), messages);
  }

  return {
    get locale() {
      return locale;
    },

    /** 加载并切换核心语言（返回合并后的消息表）。 */
    async loadLocale(l) {
      locale = l;
      if (!coreMessages.has(l)) {
        coreMessages.set(l, await loadJson(coreUrl(l)));
      }
      return coreMessages.get(l);
    },

    /**
     * 加载某模块的语言文件（模块 mount 时调用）。
     * 语言文件内为扁平键（如 menu.title），加载后统一嵌套到模块名下，
     * 使 t('notes.menu.title') 与 module.config 的 labelKey 约定一致。
     */
    async loadModule(moduleId, l = locale) {
      const key = `${moduleId}:${l}`;
      if (!moduleMessages.has(key)) {
        const messages = await loadJson(moduleUrl(moduleId, l));
        moduleMessages.set(key, { [moduleId]: messages });
      }
      return moduleMessages.get(key);
    },

    /**
     * 切换语言：加载 + 更新 <html lang> + 广播 i18n:locale-changed（ARCHITECTURE.md § 5.6）。
     * 由 layout 与各模块订阅并决定是否重渲染（非 DOM 环境仅广播事件）。
     */
    async setLocale(l) {
      const prev = locale;
      await this.loadLocale(l);
      if (typeof document !== 'undefined') document.documentElement.lang = l;
      bus.emit('i18n:locale-changed', { locale: l, previous: prev });
      return l;
    },

    /**
     * 翻译。缺失时回退 key 并 warn 一次。
     * 词典解析严格限定当前语言：核心词典 + 当前语言的模块词典，再回退默认语言兜底。
     * 移植自参考项目的 makeT(locale)：模块词典按 locale 过滤，避免跨语言串词
     * （此前遍历所有已缓存语言导致切换语言后模块标签停留在旧语言）。
     */
    t(key, params) {
      const moduleDictsFor = (l) => [...moduleMessages.entries()]
        .filter(([k]) => k.endsWith(`:${l}`))
        .map(([, v]) => v);
      const fallback = defaultLocale !== locale ? coreMessages.get(defaultLocale) : undefined;
      let value;
      for (const messages of [
        coreMessages.get(locale), ...moduleDictsFor(locale),
        fallback, ...(fallback ? moduleDictsFor(defaultLocale) : []),
      ]) {
        value = lookup(messages, key);
        if (typeof value === 'string') break;
      }
      if (typeof value !== 'string') {
        if (!warned.has(key)) {
          warned.add(key);
          logger?.warn(`missing i18n key: ${key}`);
        }
        return key;
      }
      if (!params) return value;
      return value.replace(/\{(\w+)\}/g, (_, name) => (params[name] !== undefined ? String(params[name]) : `{${name}}`));
    },

    // ---------- Intl 格式化 ----------

    /** 取（并缓存）格式化器：key 由 locale + 类型 + 选项 JSON 决定。 */
    formatter(kind, opts) {
      const key = `${locale}:${kind}:${JSON.stringify(opts ?? null)}`;
      let fmt = formatters.get(key);
      if (!fmt) {
        if (kind === 'date' || kind === 'time') fmt = new Intl.DateTimeFormat(locale, opts);
        else if (kind === 'number') fmt = new Intl.NumberFormat(locale, opts);
        else fmt = new Intl.RelativeTimeFormat(locale, opts);
        if (formatters.size >= 32) formatters.delete(formatters.keys().next().value);
        formatters.set(key, fmt);
      }
      return fmt;
    },

    formatDate(ms, opts) {
      return this.formatter('date', opts ?? { dateStyle: 'medium' }).format(new Date(ms));
    },

    formatTime(ms, opts) {
      return this.formatter('time', opts ?? { timeStyle: 'short' }).format(new Date(ms));
    },

    formatNumber(n, opts) {
      return this.formatter('number', opts).format(n);
    },

    formatRelativeTime(ms) {
      const diff = ms - Date.now();
      const rtf = this.formatter('relative', { numeric: 'auto' });
      const abs = Math.abs(diff);
      if (abs < 60_000) return rtf.format(Math.round(diff / 1000), 'second');
      if (abs < 3600_000) return rtf.format(Math.round(diff / 60_000), 'minute');
      if (abs < 86_400_000) return rtf.format(Math.round(diff / 3600_000), 'hour');
      if (abs < 30 * 86_400_000) return rtf.format(Math.round(diff / 86_400_000), 'day');
      return rtf.format(Math.round(diff / (30 * 86_400_000)), 'month');
    },
  };
}
