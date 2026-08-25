/**
 * core/auth/revocation.js —— 会话令牌服务端撤销（docs/security/audit-2026-08-25.md S-04）。
 *
 * 令牌本身无状态（HMAC 签名，core/auth/tokens.js），撤销采用进程内“jti 黑名单”：
 * 登出时把令牌的 jti 记入黑名单直到其过期时间，校验中间件对黑名单中的 jti 一律拒绝。
 * 每次操作前先清理已过期的撤销条目，内存有界（maxEntries）。
 *
 * 限制：多实例 / 无状态平台（Vercel Edge、Cloudflare Workers、Deno Deploy）下
 * 黑名单仅存于当前实例，撤销为“尽力而为”（best-effort）；跨实例一致性需外部存储
 * （如 KV/Redis），模板不做。
 */

export class TokenRevocation {
  /**
   * @param {{ maxEntries?: number; now?: () => number }} [opts]
   */
  constructor({ maxEntries = 10_000, now = Date.now } = {}) {
    // 容量上限（0/负数视为不设限）
    this.maxEntries = maxEntries > 0 ? maxEntries : Number.MAX_SAFE_INTEGER;
    this.now = now;
    /** @type {Map<string, number>} jti → expiresAt */
    this.entries = new Map();
  }

  /** 当前撤销条目数（测试/监控用）。 */
  get size() {
    return this.entries.size;
  }

  /** 清理已过期的撤销条目（到期后黑名单自动失效）。 */
  prune(now = this.now()) {
    for (const [jti, exp] of this.entries) {
      if (exp <= now) this.entries.delete(jti);
    }
  }

  /**
   * 撤销一个 jti，直到其过期时间。
   * @param {string} jti
   * @param {number} expiresAt 令牌的 exp（毫秒时间戳）
   */
  revoke(jti, expiresAt) {
    if (!jti || typeof expiresAt !== 'number' || !Number.isFinite(expiresAt)) return;
    this.prune();
    if (this.entries.size >= this.maxEntries) {
      // 超限：逐出最早过期的条目（影响最小）
      let oldest = null;
      let oldestExp = Infinity;
      for (const [k, exp] of this.entries) {
        if (exp < oldestExp) {
          oldestExp = exp;
          oldest = k;
        }
      }
      if (oldest !== null) this.entries.delete(oldest);
    }
    this.entries.set(jti, expiresAt);
  }

  /** jti 是否已被撤销（尚未过期）。 */
  isRevoked(jti, now = this.now()) {
    if (!jti) return false;
    this.prune(now);
    return this.entries.has(jti);
  }
}
