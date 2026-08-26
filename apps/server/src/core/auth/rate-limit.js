/**
 * core/auth/rate-limit.js —— 登录暴力破解防护（ARCHITECTURE.md § 6.4）
 *
 * 按“来源 IP + 时间窗口”计数：连续失败达到 maxFails 后触发指数退避锁定；
 * 进程内 Map 实现（Cloudflare 多实例下为尽力而为，可选配 KV 升级）。
 *
 * 阈值可经环境变量覆盖：AUTH_MAX_FAILURES / AUTH_BASE_LOCK_MS / AUTH_MAX_LOCK_MS。
 */
import { getRuntimeEnv } from '../env.js';

const DEFAULTS = Object.freeze({ maxFails: 5, baseLockMs: 30_000, maxLockMs: 15 * 60_000 });

export class RateLimiter {
  /**
   * @param {{ maxFails?: number, baseLockMs?: number, maxLockMs?: number }} options
   */
  constructor(options = {}) {
    this.maxFails = options.maxFails ?? DEFAULTS.maxFails;
    this.baseLockMs = options.baseLockMs ?? DEFAULTS.baseLockMs;
    this.maxLockMs = options.maxLockMs ?? DEFAULTS.maxLockMs;
    /** @type {Map<string, { fails: number, lockUntil: number }>} */
    this.attempts = new Map();
  }

  /**
   * 若处于锁定期返回剩余毫秒数，否则返回 0。
   * @param {string} key
   * @param {number} [nowMs]
   */
  lockedFor(key, nowMs = Date.now()) {
    const entry = this.attempts.get(key);
    if (!entry || entry.lockUntil <= nowMs) return 0;
    return entry.lockUntil - nowMs;
  }

  /**
   * 记录一次失败；达到阈值后按指数退避设置 lockUntil。
   * @param {string} key
   * @param {number} [nowMs]
   */
  registerFailure(key, nowMs = Date.now()) {
    const entry = this.attempts.get(key) ?? { fails: 0, lockUntil: 0 };
    entry.fails += 1;
    if (entry.fails >= this.maxFails) {
      const over = entry.fails - this.maxFails;
      const lock = Math.min(this.baseLockMs * 2 ** over, this.maxLockMs);
      entry.lockUntil = nowMs + lock;
    }
    this.attempts.set(key, entry);
    return entry;
  }

  reset(key) {
    this.attempts.delete(key);
  }

  /** 清理已过期的计数项（登录成功路径顺带调用即可，无需定时器） */
  sweep(nowMs = Date.now()) {
    for (const [key, entry] of this.attempts) {
      if (entry.lockUntil <= nowMs && entry.fails === 0) this.attempts.delete(key);
    }
  }
}

/** 解析非负整数环境变量；未设置/空串/非法值返回 null（由调用方决定默认） */
function intFromEnv(raw) {
  if (raw === undefined || String(raw).trim() === '') return null;
  const n = Number.parseInt(String(raw), 10);
  return Number.isInteger(n) && n > 0 ? n : null;
}

/** 从运行时环境读取限流参数，未配置项回落 DEFAULTS */
export function rateLimiterOptionsFromEnv(env = getRuntimeEnv()) {
  return {
    ...(intFromEnv(env.AUTH_MAX_FAILURES) && { maxFails: intFromEnv(env.AUTH_MAX_FAILURES) }),
    ...(intFromEnv(env.AUTH_BASE_LOCK_MS) && { baseLockMs: intFromEnv(env.AUTH_BASE_LOCK_MS) }),
    ...(intFromEnv(env.AUTH_MAX_LOCK_MS) && { maxLockMs: intFromEnv(env.AUTH_MAX_LOCK_MS) }),
  };
}

let sharedLimiter = /** @type {RateLimiter|null} */ (null);

/**
 * 登录接口共用的进程级限流器。惰性构造：首次调用时才读环境，
 * 保证集成测试 resetRuntimeEnv 注入的环境也能生效。
 */
export function getLoginRateLimiter() {
  if (!sharedLimiter) sharedLimiter = new RateLimiter(rateLimiterOptionsFromEnv());
  return sharedLimiter;
}

/** 测试辅助：重置共享限流器以便切换环境 */
export function resetLoginRateLimiter() {
  sharedLimiter = null;
}

/** 测试辅助：全新独立实例 */
export function createRateLimiter(options) {
  return new RateLimiter(options);
}
