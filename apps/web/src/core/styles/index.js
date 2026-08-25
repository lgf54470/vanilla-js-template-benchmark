/**
 * core/styles —— 样式懒加载（ARCHITECTURE.md § 5.8）。
 *
 * 用动态 <link rel="stylesheet"> 注入 + 缓存：
 * - 模块私有样式在模块 mount 时按需加载（用 new URL 指向相对路径的 styles.css）；
 * - 不经过 fetch（避免与“唯一 fetch 入口”的边界规则冲突），由浏览器负责缓存。
 */

const cache = new Map();
const pending = new Map();
const head = () => document.head;

/**
 * 加载样式表（同 URL 只注入一次）。
 * 缓存仅在 onload 后写入；在加载完成前再次调用同一 URL 会并发注入重复 <link>
 * （实测路由重挂载时 styles.css 出现两份）。用 pending Promise 去重：
 * 加载中再次调用直接复用同一个 Promise，杜绝重复 <link>。
 * @param {string} url
 * @returns {Promise<HTMLLinkElement>}
 */
export function loadStylesheet(url) {
  if (cache.has(url)) return Promise.resolve(cache.get(url));
  if (pending.has(url)) return pending.get(url);
  const promise = new Promise((resolve, reject) => {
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
  pending.set(url, promise);
  promise.finally(() => pending.delete(url));
  return promise;
}

/**
 * 加载相对当前模块的样式文件（如 new URL 指向相对路径的 styles.css）。
 * @param {URL|string} url
 */
export function loadModuleStyles(url) {
  return loadStylesheet(String(url));
}
