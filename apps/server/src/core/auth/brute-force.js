/**
 * core/auth/brute-force.js —— 登录暴力破解防护（ARCHITECTURE.md § 6.4）。
 *
 * 按来源 IP + 时间窗口计数，连续失败触发指数退避锁定：
 *   锁定时间 = min(baseDelayMs * 2^(failures-maxFailures), maxLockMs)
 * 进程内实现（Cloudflare 多实例场景可选配 KV 做跨实例计数，模板不做）。
 *
 * 内存有界（docs/security/audit-2026-08-25.md S-02）：
 * - 每个条目记录 lastSeen，闲置超过 entryTtlMs 的条目在下次访问/写入时清理；
 * - 条目数超过 maxEntries 时逐出最久未见的条目，防止伪造海量 IP 撑爆内存。
 */

export class BruteForceGuard {
  /**
   * @param {{ maxFailures?: number; baseDelayMs?: number; maxLockMs?: number; maxEntries?: number; entryTtlMs?: number; now?: () => number }} [opts]
   */
  constructor({
    maxFailures = 9,
    baseDelayMs = 1000,
    maxLockMs = 15 * 60 * 1000,
    maxEntries = 10_000,
    entryTtlMs = 60 * 60 * 1000,
    now = Date.now,
  } = {}) {
    this.maxFailures = maxFailures;
    this.baseDelayMs = baseDelayMs;
    this.maxLockMs = maxLockMs;
    // 容量上限（0/负数视为不设限，保持向后兼容）
    this.maxEntries = maxEntries > 0 ? maxEntries : Number.MAX_SAFE_INTEGER;
    this.entryTtlMs = entryTtlMs;
    this.now = now;
    this.enabled = maxFailures > 0;
    /** @type {Map<string, { failures: number; lockUntil: number; lastSeen: number }>} */
    this.entries = new Map();
  }

  /** 当前条目数（测试/监控用）。 */
  get size() {
    return this.entries.size;
  }

  /**
   * 清理：删除“已过锁定期的条目”与“闲置超过 entryTtlMs 的条目”。
   * 与旧实现不同：从未锁定的计数条目也会在闲置超时后被清理（内存有界优先），
   * 攻击者需持续活跃才能维持计数，合法用户闲置 1 小时后计数重置可接受。
   */
  prune(now = this.now()) {
    for (const [ip, entry] of this.entries) {
      if ((entry.lockUntil > 0 && entry.lockUntil <= now) || now - entry.lastSeen > this.entryTtlMs) {
        this.entries.delete(ip);
      }
    }
  }

  /**
   * 该 IP 当前是否被锁定；是则返回剩余毫秒，否则 0。
   */
  lockRemainingMs(ip) {
    if (!this.enabled) return 0;
    const entry = this.entries.get(ip);
    if (!entry) return 0;
    if (entry.lockUntil <= 0) return 0;
    const remaining = entry.lockUntil - this.now();
    if (remaining <= 0) {
      this.entries.delete(ip);
      return 0;
    }
    return remaining;
  }

  /** 是否被锁定。 */
  isLocked(ip) {
    return this.lockRemainingMs(ip) > 0;
  }

  /**
   * 登记一次失败。连续失败达到 maxFailures 后触发指数退避锁定：
   *   锁定时间 = min(baseDelayMs * 2^(failures - maxFailures), maxLockMs)
   * 返回新的锁定截止时间（毫秒时间戳；0 表示未锁定）。
   * @returns {number}
   */
  registerFailure(ip) {
    if (!this.enabled) return 0;
    const now = this.now();
    this.prune(now);
    let entry = this.entries.get(ip);
    if (!entry) {
      // 容量上限：清完过期/闲置条目仍超限时，逐出最久未见的条目
      if (this.entries.size >= this.maxEntries) {
        let oldestKey = null;
        let oldestSeen = Infinity;
        for (const [k, e] of this.entries) {
          if (e.lastSeen < oldestSeen) {
            oldestSeen = e.lastSeen;
            oldestKey = k;
          }
        }
        if (oldestKey !== null) this.entries.delete(oldestKey);
      }
      entry = { failures: 0, lockUntil: 0, lastSeen: now };
      this.entries.set(ip, entry);
    }
    entry.failures += 1;
    entry.lastSeen = now;
    if (entry.failures >= this.maxFailures) {
      const backoffMs = Math.min(this.baseDelayMs * 2 ** (entry.failures - this.maxFailures), this.maxLockMs);
      entry.lockUntil = now + backoffMs;
    }
    return entry.lockUntil;
  }

  /** 登录成功后清零计数（maxFailures=0 时为 no-op）。 */
  reset(ip) {
    if (!this.enabled) return;
    this.entries.delete(ip);
  }
}
