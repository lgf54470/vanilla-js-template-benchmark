/**
 * hub 模块 routes —— API Hub 管理路由（Hono 子应用，挂载于 /api/hub）。
 *
 * - GET  /state   路由发现（内置 + 自定义）+ 配置 + 密钥 + 历史
 * - PUT  /config  保存配置与密钥（校验 + 分组公开级联 + 密钥加密落库）
 * - PUT  /history 保存请求运行历史
 *
 * 管理接口本身始终要求会话鉴权（core/api/hub-auth.js 对 /api/hub/* 强制 session），
 * 不进入 Hub 的公开/自定义鉴权逻辑，也不会出现在路由发现列表中。
 * 依赖由 app.js 组合根注入 { service }。
 */

import { Hono } from 'hono';
import { ok, fail } from '../../core/http/response.js';
import { readBody } from '../../core/http/validate.js';

export function createHubRoutes({ service, logger }) {
  const app = new Hono();

  /** 路由发现：内置路由表 + 自定义路由；隐藏 /api/hub/* 管理接口自身。 */
  app.get('/state', async (c) => {
    const state = await service.loadAll();
    const staticRoutes = (service.staticRoutes || []).map((r) => ({
      method: r.method,
      path: r.path,
      builtIn: true,
      public: !!r.public,
      desc: r.desc || '',
    }));
    const customRoutes = state.config.customRoutes.map((c2) => ({
      id: c2.id,
      method: c2.method,
      path: c2.path,
      builtIn: false,
      name: c2.name,
      desc: c2.desc,
      public: c2.public,
    }));
    const history = await service.loadHistory();
    return ok(c, { routes: staticRoutes.concat(customRoutes), config: state.config, secrets: state.secrets, history });
  });

  /** 保存配置与密钥。 */
  app.put('/config', async (c) => {
    let body;
    try {
      body = await readBody(c);
    } catch (e) {
      return fail(c, 400, 'BAD_JSON', '请求体不是合法 JSON', c.get('traceId'));
    }
    try {
      const saved = await service.saveAll(body || {});
      logger.info('hub config saved via api', { traceId: c.get('traceId') });
      return ok(c, { config: saved.config, secrets: saved.secrets });
    } catch (e) {
      return fail(c, 400, 'BAD_CONFIG', String((e && e.message) || e), c.get('traceId'));
    }
  });

  /** 保存请求运行历史。 */
  app.put('/history', async (c) => {
    let body;
    try {
      body = await readBody(c);
    } catch (e) {
      return fail(c, 400, 'BAD_JSON', '请求体不是合法 JSON', c.get('traceId'));
    }
    try {
      const saved = await service.saveHistory(body && body.history);
      return ok(c, { history: saved });
    } catch (e) {
      return fail(c, 400, 'BAD_HISTORY', String((e && e.message) || e), c.get('traceId'));
    }
  });

  return app;
}