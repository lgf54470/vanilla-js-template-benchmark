/**
 * core/http/security-headers.js —— API 安全响应头（ARCHITECTURE.md § 10）
 *
 * API 层只加通用防护头；面向 HTML 的严格 CSP 由各平台静态服务层
 * （entry.node 静态分支 / dev-server / Workers Assets）下发。
 * @param {import('hono').Context} c @param {() => Promise<void>} next
 */
export async function securityHeaders(c, next) {
  await next();
  c.header('X-Content-Type-Options', 'nosniff');
  c.header('Referrer-Policy', 'no-referrer');
  c.header('X-Frame-Options', 'DENY');
}
