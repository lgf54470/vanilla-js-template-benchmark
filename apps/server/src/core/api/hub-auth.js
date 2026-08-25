/**
 * core/api/hub-auth.js —— Hub-aware 全局鉴权中间件（ARCHITECTURE.md § 6.4 增强）。
 *
 * 替换原先只有“session/白名单”二元的 authMiddleware，让 API Hub（modules/hub）统一
 * 裁决每个 /api/* 路由的公开开关与鉴权方式（Plan A 忠实移植参考项目 server/api/index.js）：
 *
 *   - /api/hub/* 管理接口：始终会话鉴权（不进入公开/自定义逻辑）；
 *   - 内置路由且 route.public === true（登录 / 健康检查 / 公开设置）：直接放行；
 *   - 其余：按 Hub 配置 policyFor() → default session，或路由设为公开 / 自定义鉴权
 *     （bearer / global-password / api-key）；
 *   - 自定义路由（用户经 Hub 新建的 echo/static 路由，不在 Hono 路由表内）：鉴权通过后
 *     在此执行并返回响应（否则 Hono 会 404）；
 *   - 请求访问日志按 Hub 配置（条数上限 / 保留天数 / 排除规则）落库。
 *
 * 鉴权成功后把 payload 写入 c.set('session')，模块 handler 沿用现有读取方式。
 * 本文件属于 core/，通过依赖注入拿到 hub service 与 静态路由表，不 import 具体模块。
 */

import { fail } from '../http/response.js';
import { matchStaticRoute } from './route-registry.js';

/** 去除尾部多余斜杠，保证按规范路径命中（与参考项目 normalizePath 一致）。 */
function normalizePath(pathname) {
  if (pathname.length > 1) pathname = pathname.replace(/\/+$/, '');
  return pathname || '/';
}

/**
 * @param {object} deps
 * @param {object} deps.hub createHubService() 的结果
 * @param {object} deps.staticRoutes buildStaticRoutes() 的结果（已编译 match 正则）
 * @param {function} deps.localizeError
 * @param {function} deps.resolveLocale
 */
export function createHubAuthMiddleware({ hub, staticRoutes, localizeError, resolveLocale }) {
  const routes = staticRoutes;
  return async (c, next) => {
    const pathname = normalizePath(new URL(c.req.url).pathname);
    const key = c.req.method + ' ' + pathname;
    const traceId = c.get('traceId');

    // 非 /api/* 一律交给后端继续处理（本服务实际仅承载 /api/*，保守起见仍放行）。
    if (!pathname.startsWith('/api')) return next();

    const isHubMgmt = pathname.startsWith('/api/hub/');
    let state;
    try {
      state = await hub.loadAll();
    } catch (e) {
      return fail(c, 500, 'INTERNAL_ERROR', localizeError('INTERNAL_ERROR', resolveLocale(c)), traceId);
    }

    // 解析内置路由 + 自定义路由。内置路由模板匹配（/api/notes/:id 等）；自定义路由按精确 key。
    const builtIn = matchStaticRoute(c.req.method, pathname, routes);
    const custom = builtIn
      ? null
      : state.config.customRoutes.filter((r) => r.method + ' ' + r.path === key)[0] || null;

    // 计算策略。
    let policy;
    if (isHubMgmt && builtIn) {
      policy = { public: false, auth: 'session', isHubMgmt: true };
    } else if (builtIn && builtIn.public) {
      policy = { public: true, auth: 'none', isHubMgmt: false };
    } else {
      policy = hub.policyFor(key, custom, state.config);
    }

    // 鉴权。
    const auth = await hub.authorize(c, key, { auth: policy.auth, customId: custom ? custom.id : null }, state);
    if (!auth.ok) {
      await tryLog(c, pathname, auth.status, state, hub);
      // 保持既有鉴权契约：401 一律 AUTH_UNAUTHORIZED；默认 session 归因时返回本地化消息
      // （既有测试断言 en 下为 'Not authenticated or session expired'）。
      const message =
        policy.auth === 'session' || policy.auth === 'bearer'
          ? localizeError('AUTH_UNAUTHORIZED', resolveLocale(c))
          : auth.message;
      return fail(c, auth.status, 'AUTH_UNAUTHORIZED', message, traceId);
    }
    c.set('session', auth.session || null);

    // 自定义路由：在中间件层直接执行（Hono 路由表无对应项，否则 404）。
    if (custom && !isHubMgmt) {
      let rawBody = '';
      try {
        rawBody = await c.req.text().catch(() => '');
      } catch (e) {
        rawBody = '';
      }
      const handled = await hub.handleCustom(custom, c, rawBody);
      await tryLog(c, pathname, handled.status, state, hub);
      return handled.json === undefined ? c.body(null, handled.status) : c.json(handled.json, handled.status);
    }

    // 内置路由：授权后交给 Hono 路由分发。
    await next();

    // 请求访问日志（配置驱动；失败绝不影响请求本身）。
    await tryLog(c, pathname, c.res.status, state, hub);
  };
}

/** 按 Hub 配置追加请求访问日志（静默失败，绝不阻塞响应）。 */
async function tryLog(c, pathname, status, state, hub) {
  try {
    if (!state) return;
    if (hub.shouldLogRequest(c, pathname, state.config)) {
      const ua = c.req.header('user-agent') || '';
      await hub.appendLog(
        {
          method: c.req.method,
          path: pathname,
          status: status || 0,
          ts: Date.now(),
          ip: hub.clientIp(c),
          ua: String(ua).slice(0, 200),
          ms: 0,
        },
        state.config,
      );
    }
  } catch (e) {
    /* 日志落库失败仅静默忽略 */
  }
}