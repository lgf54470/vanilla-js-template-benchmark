/**
 * scripts/static-server.mjs —— 静态资源处理器（开发服务与 Node 生产容器共用）。
 *
 * - 路径穿越防护：规范化后必须位于 root 之内；
 * - 安全头：所有 HTML 响应下发严格 CSP（ARCHITECTURE.md § 10），无内联脚本；
 * - 缓存：index.html 一律 no-cache；其余资源按 maxAge 参数（生产 /static/* 用 immutable）。
 */

import { createReadStream, statSync } from 'node:fs';
import path from 'node:path';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
};

/**
 * 严格 CSP（缓解令牌存 Web Storage 的 XSS 敞口，ADR-0011）。
 * - script-src 'self'：禁止内联/远程脚本（令牌被 XSS 窃取的主防线），保持严格；
 * - style-src 含 'unsafe-inline'：html-template 设计系统依赖运行时内联 CSS 变量
 *   （theme-init PREPAINT、--sidebar-width 拖拽、--radius/字体选择器），详见 ADR-0011。
 */
export const STRICT_CSP =
  "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; " +
  "font-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'; form-action 'self'";

/**
 * @param {{ root: string; maxAge?: number; csp?: boolean; allowDotfiles?: boolean }} opts
 * @returns {(url: URL) => Promise<Response|null>} 未命中返回 null
 */
export function createStaticHandler({ root, maxAge = 0, csp = true, allowDotfiles = false }) {
  const rootResolved = path.resolve(root);

  return async (url) => {
    let pathname;
    try {
      pathname = decodeURIComponent(url.pathname);
    } catch {
      return null; // 非法百分号编码（如 %zz）直接拒绝，避免抛错变 500
    }
    if (pathname === '/') pathname = '/index.html';
    if (pathname.startsWith('/')) pathname = pathname.slice(1);
    // 点文件（.env、.env.bak、.data、.git 等）一律拒绝：静态目录不应暴露任何隐藏/敏感文件
    if (!allowDotfiles && pathname.split('/').some((seg) => seg.startsWith('.'))) return null;
    const filePath = path.normalize(path.join(rootResolved, pathname));

    // 路径穿越防护
    const rel = path.relative(rootResolved, filePath);
    if (rel.startsWith('..') || path.isAbsolute(rel)) return null;

    let stat;
    try {
      stat = statSync(filePath);
    } catch {
      return null;
    }
    if (!stat.isFile()) return null;

    const ext = path.extname(filePath).toLowerCase();
    const contentType = MIME[ext] ?? 'application/octet-stream';
    const isHtml = ext === '.html';
    const isJs = ext === '.js' || ext === '.mjs';
    // JS 模块一律 no-cache（先验后取）：修改后立即生效，避免浏览器持旧模块图导致
    // "does not provide an export" 之类脏缓存报错（此前的 K from './index.js' 事件）。
    // HTML 同 no-cache。其余静态资源（css/图片/字体）才走 maxAge（生产 /static/* 用 immutable）。
    let cacheControl = isHtml || isJs
      ? 'no-cache'
      : maxAge > 0 ? `public, max-age=${maxAge}, immutable` : 'no-cache';
    const headers = {
      'content-type': contentType,
      'cache-control': cacheControl,
    };
    if (isHtml && csp) headers['content-security-policy'] = STRICT_CSP;
    headers['x-content-type-options'] = 'nosniff';

    const body = createReadStream(filePath);
    return new Response(body, { status: 200, headers });
  };
}
