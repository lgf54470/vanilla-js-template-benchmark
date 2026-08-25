# 部署：Deno Deploy

`apps/server/src/entry.deno.js` 导出 `fetch` 处理器（Deno Deploy 兼容）。

## 步骤

```bash
just build
just deploy-deno   # 内部执行 deployctl deploy --project=vanilla-js-template apps/server/src/entry.deno.js
```

## 环境变量

在 Deno Deploy 控制台配置：`AUTH_PASSWORD_HASH`、`AUTH_TOKEN_SECRET`、
`DATABASE_DRIVER`（建议 `turso`，Deno 无本地磁盘）。

## 注意

- Deno 自带 `fetch`/`WebSocket`/`crypto.subtle`，无需 polyfill；
- 本地 Deno 运行时用 `deno run --allow-net --allow-env apps/server/src/entry.deno.js` 冒烟。

## 前端静态资源与安全头

Deno Deploy 只承载 API；前端 `dist/web` 需自行托管到任意静态平台。
**必须**在该静态平台上为 HTML 下发严格 CSP（会话令牌存于 `localStorage`，CSP 是防
XSS 窃取令牌的关键纵深防御，见 `docs/security/audit-2026-08-25.md` S-03）：

```text
Content-Security-Policy: default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'; form-action 'self'
X-Content-Type-Options: nosniff
X-Frame-Options: DENY
Referrer-Policy: no-referrer
```

API 响应（`/api/*`）已内置上述安全头（`securityHeadersMiddleware`），无需在 Deno 侧重复配置。
若 API 与前端不同源，请在前端静态平台显式放行（CORS）或采用同源反代。
