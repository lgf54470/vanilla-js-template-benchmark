#!/usr/bin/env node
/**
 * entry.node.js —— Node/Docker 平台入口（ARCHITECTURE.md § 6.2）
 *
 * 职责仅限平台桥接：
 *  - 加载 .env（不覆盖已存在的进程环境变量）
 *  - 注入运行时环境后调用 app.fetch 处理 /api/*
 *  - 可选静态托管 dist/web（SERVE_STATIC_DIR，Docker 自托管场景同容器服务前端）
 *
 * 业务逻辑一律在 core/ 与 modules/ 中。
 */
import http from 'node:http';
import { existsSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { createRequestListener, sendFetchResponse, toFetchRequest } from '../../../scripts/node-http-adapter.mjs';
import { setRuntimeEnv } from './core/env.js';
import { createLogger } from './core/logger/logger.js';

const log = createLogger({ app: 'server', module: 'entry' });

// ---- .env 加载（just 的 dotenv-load 已注入时自动跳过；空串视为未设置） ----
function loadDotEnv() {
  const envPath = path.resolve(process.cwd(), '.env');
  if (!existsSync(envPath)) return;
  for (const line of readFileSync(envPath, 'utf8').split('\n')) {
    const m = line.match(/^\s*([A-Za-z_][\w]*)\s*=\s*(.*)\s*$/);
    if (!m) continue;
    if (!process.env[m[1]]) {
      process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
    }
  }
}
loadDotEnv();

/** 解析端口：未设置/空串 → 默认值；非法值 → null 由调用方快速失败 */
function parsePort(raw, fallback) {
  const text = String(raw ?? '').trim();
  if (text === '') return fallback;
  const n = Number.parseInt(text, 10);
  return Number.isInteger(n) && n >= 0 && n <= 65_535 ? n : null;
}

setRuntimeEnv({ ...process.env, __platform: 'node' });

const PORT = parsePort(process.env.PORT, 3199);
if (PORT === null) {
  log.fatal(`非法 PORT 环境变量：${JSON.stringify(process.env.PORT)}`);
  process.exit(1);
}
const HOST = process.env.HOST?.trim() || '0.0.0.0';

// ---- 静态资源托管（可选） ----
const STATIC_DIR_CANDIDATE = process.env.SERVE_STATIC_DIR ?? 'dist/web';
const staticRoot = existsSync(path.resolve(process.cwd(), STATIC_DIR_CANDIDATE))
  ? path.resolve(process.cwd(), STATIC_DIR_CANDIDATE)
  : null;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.webmanifest': 'application/manifest+json',
  '.woff2': 'font/woff2',
};

/** 指纹化文件名（build-web 产物形如 main-a1B2c3D4.js）→ 一年强缓存 */
const FINGERPRINT_RE = /-[\w-]{8}\.\w+$/;

/** HTML 响应的严格 CSP（§ 10：禁止内联脚本，缓解令牌对 XSS 可见的风险敞口） */
const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self'",
  "img-src 'self' data:",
  "connect-src 'self'",
  "frame-ancestors 'none'",
].join('; ');

function serveStatic(pathname, res) {
  let filePath = path.join(staticRoot ?? '', decodeURIComponent(pathname));
  if (!filePath.startsWith(staticRoot ?? '')) {
    res.writeHead(403);
    res.end();
    return true;
  }
  try {
    if (!statSync(filePath).isFile()) throw new Error('not file');
  } catch {
    // SPA 回退：无扩展名的 GET 路径回退到 index.html
    if (path.extname(pathname) === '') {
      filePath = path.join(staticRoot ?? '', 'index.html');
      if (!existsSync(filePath)) return false;
    } else {
      return false;
    }
  }

  const ext = path.extname(filePath);
  const isHtml = ext === '.html';
  const immutable = FINGERPRINT_RE.test(path.basename(filePath));
  res.writeHead(200, {
    'content-type': MIME[ext] ?? 'application/octet-stream',
    'cache-control': immutable
      ? 'public, max-age=31536000, immutable'
      : isHtml
        ? 'no-cache'
        : 'no-cache',
    ...(isHtml ? { 'content-security-policy': CSP } : {}),
  });
  res.end(readFileSync(filePath));
  return true;
}

async function main() {
  const { default: app } = await import('./app.js');

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url ?? '/', `http://${req.headers.host ?? 'localhost'}`);
    if (url.pathname.startsWith('/api/') && staticRoot) {
      // 同容器托管前端时 API 走 Hono，其余走静态
      const response = await app.fetch(toFetchRequest(req));
      await sendFetchResponse(response, res);
      return;
    }
    if (staticRoot && serveStatic(url.pathname, res)) return;

    const response = await app.fetch(toFetchRequest(req));
    await sendFetchResponse(response, res);
  });

  server.on('error', (err) => {
    log.fatal('server failed to start', err);
    process.exit(1);
  });

  server.listen(PORT, HOST, () => {
    // PORT=0 时由内核分配临时端口，回传实际绑定地址
    const addr = server.address();
    const actualPort = typeof addr === 'object' && addr ? addr.port : PORT;
    log.info(`API listening on http://${HOST}:${actualPort}`, {
      platform: 'node',
      static: staticRoot ?? '(disabled)',
    });
  });
}

await main();
