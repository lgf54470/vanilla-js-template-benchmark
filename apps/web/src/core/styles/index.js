/**
 * core/styles —— 样式懒加载（ARCHITECTURE.md § 5.8）。
 *
 * 用动态 <link rel="stylesheet"> 注入 + 缓存：
 * - 模块私有样式在模块 mount 时按需加载（用 new URL 指向相对路径的 styles.css）；
 * - 不经过 fetch（避免与“唯一 fetch 入口”的边界规则冲突），由浏览器负责缓存。
 */

const cache = new Map();
const head = () => document.head;

/**
 * 加载样式表（同 URL 只注入一次）。
 * @param {string} url
 * @returns {Promise<HTMLLinkElement>}
 */
export function loadStylesheet(url) {
  if (cache.has(url)) return Promise.resolve(cache.get(url));
  return new Promise((resolve, reject) => {
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = url;
    link.onload = () => {
      cache.set(url, link);
      resolve(link);
    };
    link.onerror = () => reject(new Error(`failed to load stylesheet: ${url}`));
    head().appendChild(link);
  });
}

/**
 * 加载相对当前模块的样式文件（如 new URL 指向相对路径的 styles.css）。
 * @param {URL|string} url
 */
export function loadModuleStyles(url) {
  return loadStylesheet(String(url));
}
