/**
 * app.js —— Hono 实例装配与模块路由挂载（ARCHITECTURE.md § 6.1）
 *
 * 全局中间件注册顺序固定：
 *   1. requestId（生成/透传 X-Trace-Id）
 *   2. requestLogger（方法/路径/状态码/耗时）
 *   3. errorHandler（统一 try/catch 与响应契约）
 *   4. 安全响应头
 *   5. 公开路由（/api/health、/api/auth/*）
 *   6. requireAuth 守卫（其余 /api/* 全部需要会话令牌）
 *   7. 业务模块路由挂载 —— 本文件是唯一允许框架代码认识具体模块的地方
 *
 * 新增后端模块：完成 AGENTS.md § 5 流程后，在下方「业务模块挂载」区
 * 增加 import 与 app.route(...) 两行。
 */
import { Hono } from 'hono';
import { requestId, requestLogger, errorHandler } from './core/http/middleware.js';
import { securityHeaders } from './core/http/security-headers.js';
import { fail } from './core/http/response.js';
import { ERROR_CODES } from '../../../packages/contracts/error-codes.js';
import authRoutes from './core/auth/routes.js';

/**
 * 创建应用实例。集成测试可为每个用例创建独立实例；生产入口使用默认导出。
 * @returns {Hono}
 */
export function createApp() {
  const app = new Hono();

  app.use('*', requestId);
  app.use('*', requestLogger);
  app.use('*', errorHandler);
  app.use('*', securityHeaders);

  // ---- 公开路由 ----
  app.get('/api/health', (c) => c.json({ ok: true, data: { status: 'up' } }));
  app.route('/api/auth', authRoutes);

  // ---- 全局鉴权守卫 ----
  app.use('/api/*', requireAuth);

  // ---- 业务模块挂载 ----

  app.notFound((c) => fail(c, 404, ERROR_CODES.NOT_FOUND));

  return app;
}

// 惰性引入避免循环依赖：middleware 不反向依赖本文件
import { requireAuth } from './core/auth/middleware.js';

const app = createApp();
export default app;
