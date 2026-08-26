/**
 * packages/contracts/session-durations.js —— 会话时长枚举（ARCHITECTURE.md § 6.4）
 *
 * 服务端签发令牌与前端登录页 2×4 时长网格共用同一份枚举；
 * 显示文案由各端 i18n 提供（key 形如 `login.duration.4h`）。
 */

/** “直到下次浏览器打开前保持登录” 的特殊时长键 */
export const UNTIL_BROWSER_CLOSE = 'until-browser-close';

/** @type {Record<string, number>} 各时长对应的毫秒数 */
export const DURATION_MS = Object.freeze({
  '4h': 4 * 3_600_000,
  '8h': 8 * 3_600_000,
  '12h': 12 * 3_600_000,
  '24h': 24 * 3_600_000,
  '7d': 7 * 86_400_000,
  '14d': 14 * 86_400_000,
  '30d': 30 * 86_400_000,
  '90d': 90 * 86_400_000,
});

/** 登录页 2×4 网格的固定顺序 */
export const GRID_DURATIONS = Object.freeze([
  '4h', '8h', '12h', '24h',
  '7d', '14d', '30d', '90d',
]);

/** 合法的 duration 取值全集（含特殊键） */
export const ALL_DURATIONS = Object.freeze([...GRID_DURATIONS, UNTIL_BROWSER_CLOSE]);

/**
 * 解析某个时长选择实际应设置的过期时间。
 * “直到下次浏览器打开前”在服务端仍需要一个兜底上限（取最长档 90d），
 * 真正的“关闭即失效”语义由前端把令牌存入 sessionStorage 实现。
 * @param {string} duration
 * @param {number} [nowMs]
 * @returns {{expiresAt:number,duration:string}|null}
 */
export function resolveExpiry(duration, nowMs = Date.now()) {
  if (duration === UNTIL_BROWSER_CLOSE) {
    return { expiresAt: nowMs + DURATION_MS['90d'], duration };
  }
  const ms = DURATION_MS[duration];
  if (!ms) return null;
  return { expiresAt: nowMs + ms, duration };
}
