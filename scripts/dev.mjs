#!/usr/bin/env node
/**
 * scripts/dev.mjs —— 本地开发服务器（单进程：API + 静态资源同源）。
 *
 * - 启动时自动应用迁移并幂等写入种子数据（settings:display / 密码哈希）；
 * - /api/* 与 /api/health 走 Hono app；
 * - 静态资源仅从 apps/web 与 /packages 提供（安全：不把仓库根目录暴露为静态根，
 *   防止下载 .env/.data 等敏感文件）；其余非 API 路径做 SPA 回退（返回 index.html），
 *   使 /dashboard、/notes/:id 等 History API 路由在刷新/直达时可用；
 * - 同源部署消除 CORS，E2E 也直接跑在这个进程上。
 *
 * 生产部署见 docs/deploy/；本脚本只用于开发。
 */

import http from 'node:http';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { createApp } from '../apps/server/src/app.js';
import { createDbAdapter } from '../apps/server/src/core/adapters/db/index.js';
import { createLogger } from '../apps/server/src/core/logger/index.js';
import { toFetchRequest, sendFetchResponse } from './node-http-adapter.mjs';
import { applyMigrations } from './migrate.mjs';
import { seedSettings } from './seed.mjs';
import { createStaticHandler } from './static-server.mjs';
import { loadDotEnv } from './env.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

loadDotEnv();

const logger = createLogger({ app: 'server', module: 'dev' });
const env = process.env;
// PORT 必须为正整数（环境里常见的 PORT=0 表示“随机端口”，本地开发不可用，回落默认值）
const parsedPort = Number(env.PORT);
const port = Number.isInteger(parsedPort) && parsedPort > 0 ? parsedPort : 3199;
if (port !== parsedPort) logger.warn('invalid PORT value, falling back to default', { port: env.PORT });

const db = createDbAdapter(env, { logger });
const app = createApp({ db, env, logger });

// 开发环境自动迁移 + 种子（幂等）
await applyMigrations(db, { logger });
await seedSettings({ adapter: db, logger, env });

// 开发服务器静态路径白名单（安全基线，见 docs/security/audit-2026-08-25.md S-01）：
// 前端应用只引用 /apps/web/** 与 /packages/**；点文件（/.env、/.data 等）显式 404，
// 其余非 API 路径做 SPA 回退。任何情况下都不会读取白名单之外的仓库文件。
// static-server.mjs 内部另有“点文件拒绝 + 路径穿越防护”两层纵深防御。
const serveStatic = createStaticHandler({ root: ROOT });
// SPA 回退处理器：以 apps/web 为根，仅用于返回 index.html（携带 CSP/nosniff）
const serveApp = createStaticHandler({ root: path.join(ROOT, 'apps/web') });
const STATIC_ALLOW = ['/apps/web/', '/packages/'];
const isStaticAllowed = (p) => p === '/' || p === '/index.html' || STATIC_ALLOW.some((prefix) => p.startsWith(prefix));
const isDotPath = (p) => p.split('/').some((seg) => seg.startsWith('.'));

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', `http://${req.headers.host ?? 'localhost'}`);
  try {
    if (url.pathname.startsWith('/api/') || url.pathname === '/api/health' || url.pathname === '/health') {
      const clientIp = req.socket?.remoteAddress ?? undefined;
      const response = await app.fetch(toFetchRequest(req), { ...env, __platform: 'node', __clientIp: clientIp });
      await sendFetchResponse(response, res);
      return;
    }
    // 点文件路径（.env/.data/.git 等）永不回退到 index.html，保持显式 404
    if (isDotPath(url.pathname)) {
      res.writeHead(404, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ ok: false, error: { code: 'NOT_FOUND', message: 'Not found' } }));
      return;
    }
    if (isStaticAllowed(url.pathname)) {
      // 首页入口实际位于 apps/web/index.html，把裸路径重写过去
      const staticUrl = url.pathname === '/' || url.pathname === '/index.html'
        ? new URL('/apps/web/index.html', url)
        : url;
      const response = await serveStatic(staticUrl);
      if (response) {
        await sendFetchResponse(response, res);
        return;
      }
      // 白名单内但文件不存在（如 /apps/web/xxx.js）：保持 404，避免资源请求被吞成 HTML
      res.writeHead(404, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ ok: false, error: { code: 'NOT_FOUND', message: 'Not found' } }));
      return;
    }
    // SPA 回退：/dashboard、/notes/:id、/chat、/settings 等 History API 路由
    // 刷新/直达时返回 index.html，由前端路由接管渲染
    const fallback = await serveApp(new URL('/index.html', url));
    if (fallback) {
      await sendFetchResponse(fallback, res);
      return;
    }
    res.writeHead(404, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ ok: false, error: { code: 'NOT_FOUND', message: 'Not found' } }));
  } catch (err) {
    logger.error('dev server request failed', err, { traceId: req.headers['x-trace-id'] });
    if (!res.headersSent) {
      res.writeHead(500, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ ok: false, error: { code: 'INTERNAL_ERROR', message: 'Internal server error' } }));
    } else {
      res.end();
    }
  }
});

server.listen(port, () => {
  logger.info('dev server listening', { port, url: `http://localhost:${port}` });
});
