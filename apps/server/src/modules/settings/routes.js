/**
 * settings 模块 routes —— 仅参数校验 + 调用 service，不写 SQL、不碰加密工具。
 *
 * 路由（参考项目契约）：
 * - GET    /api/settings[?workspace=<id>]  返回全局注册表 + 指定/当前工作空间的设置（原始字符串值）
 * - PUT    /api/settings                   批量写入 { settings: { key: value } }（按键归属作用域落库）
 * - DELETE /api/settings[?workspace=<id>]  批量删除 { keys: [...] }（可用于清理非当前工作空间数据）
 * - GET    /api/settings/public            公开：登录页语言/主题校准（无需鉴权）
 * - GET    /api/settings/:key              单 key 读取（旧前端兼容）
 * - PUT    /api/settings/:key              单 key 写入（旧前端兼容）
 *
 * 路由顺序注意：/public 必须在 /:key 之前注册。
 */

import { Hono } from 'hono';
import { ok } from '../../core/http/response.js';
import { AppError, validationError } from '../../core/http/errors.js';
import { readBody } from '../../core/http/validate.js';

export function createSettingsRoutes({ service, logger }) {
  const app = new Hono();

  // 公开：登录页/首屏语言与主题校准（无需鉴权，白名单见 app.js）
  app.get('/public', async (c) => {
    return ok(c, await service.getPublicSettings());
  });

  // 全部设置（全局键 + 指定/当前工作空间键）
  app.get('/', async (c) => {
    const data = await service.getAllSettings({ workspace: c.req.query('workspace') || undefined });
    return ok(c, data);
  });

  // 批量写入
  app.put('/', async (c) => {
    const traceId = c.get('traceId');
    const body = await readBody(c);
    const entries = body?.settings;
    if (!entries || typeof entries !== 'object' || Array.isArray(entries)) {
      throw validationError({ settings: 'must be an object { key: value }' });
    }
    const written = await service.setSettingsMany(entries, { workspace: c.req.query('workspace') || undefined });
    logger.info('settings batch updated via api', { count: written, traceId });
    return ok(c, { written });
  });

  // 批量删除
  app.delete('/', async (c) => {
    const traceId = c.get('traceId');
    const body = await readBody(c);
    const keys = Array.isArray(body?.keys) ? body.keys : [];
    const removed = await service.deleteSettings(keys, { workspace: c.req.query('workspace') || undefined });
    logger.info('settings batch deleted via api', { count: keys.length, traceId });
    return ok(c, { removed });
  });

  // 单个设置
  app.get('/:key', async (c) => {
    const key = c.req.param('key');
    const value = await service.getSetting(key);
    if (value === null) throw new AppError('SETTINGS_NOT_FOUND', { status: 404 });
    return ok(c, { key, value });
  });

  // 写入设置（写穿透）
  app.put('/:key', async (c) => {
    const traceId = c.get('traceId');
    const key = c.req.param('key');
    const body = await readBody(c);
    if (!('value' in body)) throw validationError({ value: 'missing' });
    const result = await service.setSetting(key, body.value);
    logger.info('setting updated via api', { key, traceId });
    return ok(c, result);
  });

  return app;
}
