/**
 * core/cache/cache.js —— 进程内 TTL + LRU 缓存（ARCHITECTURE.md § 6.5）
 *
 * ~100 行的 Map 封装，无需 Redis：
 *  - 热数据缓存：app_settings 整表、鉴权密码哈希等读多写少的数据常驻内存；
 *  - TTL 默认 60s（边缘多实例下是尽力而为的最终一致，刻意取短）；
 *  - 写穿透由调用方负责：先写库成功后调用 set/delete 更新缓存；
 *  - 超过 maxEntries 时按 LRU 淘汰（访问刷新插入序）。
 */
export class TTLCache {
  /**
   * @param {{ ttlMs?: number, maxEntries?: number, name?: string }} options
   */
  constructor({ ttlMs = 60_000, maxEntries = 500, name = 'cache' } = {}) {
    this.ttlMs = ttlMs;
    this.maxEntries = maxEntries;
    this.name = name;
    /** @type {Map<string, { value: unknown, expiresAt: number }>} */
    this.map = new Map();
    this.hits = 0;
    this.misses = 0;
  }

  /** 命中返回 value，过期或不存在返回 undefined */
  get(key) {
    const entry = this.map.get(key);
    if (!entry) {
      this.misses += 1;
      return undefined;
    }
    if (entry.expiresAt <= Date.now()) {
      this.map.delete(key);
      this.misses += 1;
      return undefined;
    }
    // 刷新 LRU 插入序
    this.map.delete(key);
    this.map.set(key, entry);
    this.hits += 1;
    return entry.value;
  }

  set(key, value, ttlMs = this.ttlMs) {
    if (this.map.has(key)) this.map.delete(key);
    this.map.set(key, { value, expiresAt: Date.now() + ttlMs });
    while (this.map.size > this.maxEntries) {
      // Map 保持插入序，队首即最久未访问
      const oldest = this.map.keys().next().value;
      this.map.delete(oldest);
    }
    return value;
  }

  has(key) {
    return this.get(key) !== undefined;
  }

  delete(key) {
    return this.map.delete(key);
  }

  /** 按前缀批量失效（如 `settings:` 整域写穿） */
  invalidatePrefix(prefix) {
    for (const key of [...this.map.keys()]) {
      if (String(key).startsWith(prefix)) this.map.delete(key);
    }
  }

  clear() {
    this.map.clear();
  }

  get size() {
    return this.map.size;
  }

  /** memo 化异步取数：命中直接返回，未命中执行 fn 并回填 */
  async wrap(key, fn, ttlMs) {
    const cached = this.get(key);
    if (cached !== undefined) return cached;
    const value = await fn();
    if (value !== undefined) this.set(key, value, ttlMs);
    return value;
  }
}

export function createCache(options) {
  return new TTLCache(options);
}
