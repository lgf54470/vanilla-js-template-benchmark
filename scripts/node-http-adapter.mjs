/**
 * scripts/node-http-adapter.mjs —— Node ⇄ Fetch 双向桥接（ADR-0002）
 *
 * 职责仅限协议转换：把 `http.IncomingMessage` 转成标准 `Request`，
 * 把 Fetch `Response` 写回 `ServerResponse`。不含任何业务逻辑。
 * 自研本适配器而非引入 `@hono/node-server`，保证运行时依赖树只有 hono 一项。
 */
import stream from 'node:stream';
import { pipeline } from 'node:stream/promises';

/** 无请求体的 HTTP 方法 */
const BODYLESS_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/** 无响应体的状态码（RFC 7230 §3.3） */
const BODYLESS_STATUS = new Set([204, 205, 304]);

/**
 * 将 Node 原生请求对象转换为标准 Fetch Request。
 * @param {import('node:http').IncomingMessage} req
 * @returns {Request}
 */
export function toFetchRequest(req) {
  const host = req.headers.host ?? 'localhost';
  const url = new URL(req.url ?? '/', `http://${host}`);

  const headers = new Headers();
  for (const [name, value] of Object.entries(req.headers)) {
    if (value === undefined) continue;
    if (Array.isArray(value)) value.forEach((v) => headers.append(name, v));
    else headers.set(name, String(value));
  }

  const method = (req.method ?? 'GET').toUpperCase();
  /** @type {RequestInit} */
  const init = { method, headers };

  if (!BODYLESS_METHODS.has(method)) {
    // 以 Web ReadableStream 流式透传请求体，避免整包缓冲大请求
    init.body = stream.Readable.toWeb(req);
    init.duplex = 'half';
  }

  return new Request(url, init);
}

/**
 * 将 Fetch Response 写回 Node 原始响应对象。
 * @param {Response} response
 * @param {import('node:http').ServerResponse} res
 */
export async function sendFetchResponse(response, res) {
  const headers = {};
  response.headers.forEach((value, name) => {
    headers[name] = value;
  });

  res.writeHead(response.status, headers);

  if (!response.body || BODYLESS_STATUS.has(response.status)) {
    res.end();
    return;
  }

  const body = stream.Readable.fromWeb(response.body);
  try {
    await pipeline(body, res);
  } catch (err) {
    // 客户端提前断开属正常现象，标记结束即可，不再向上抛
    res.destroy(err instanceof Error ? err : undefined);
  }
}

/**
 * 便捷封装：返回可直接交给 http.createServer 的监听函数。
 * @param {(request: Request, env?: unknown) => Promise<Response>} handler
 * @returns {(req: import('node:http').IncomingMessage, res: import('node:http').ServerResponse) => Promise<void>}
 */
export function createRequestListener(handler) {
  return async (req, res) => {
    try {
      const request = toFetchRequest(req);
      const response = await handler(request);
      await sendFetchResponse(response, res);
    } catch (err) {
      if (!res.headersSent) {
        res.writeHead(500, { 'content-type': 'text/plain; charset=utf-8' });
        res.end('Internal Server Error');
      } else {
        res.destroy();
      }
    }
  };
}
