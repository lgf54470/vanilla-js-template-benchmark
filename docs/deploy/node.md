# 部署：Node / Docker

`apps/server/src/entry.node.js` 是 Node 平台的唯一入口
（`http.createServer` + ADR-0002 桥接），`just build` 产出 `dist/`。

## 环境变量

| 变量 | 必填 | 说明 |
|---|---|---|
| `AUTH_PASSWORD_HASH` | 是* | 网关密码哈希（`just auth-set-password` 生成） |
| `AUTH_TOKEN_SECRET` | 是 | 会话令牌签名密钥（≥32 字节随机串） |
| `DATABASE_DRIVER` | 否 | `sqlite`（默认）\| `d1` \| `turso` \| `auto` |
| `SQLITE_PATH` | 否 | SQLite 文件路径（默认 `./.data/app.db`） |
| `TURSO_DATABASE_URL` / `TURSO_AUTH_TOKEN` | 条件 | `DATABASE_DRIVER=turso` 时必填 |
| `DEFAULT_LOCALE` | 否 | 默认语言（`zh-CN`/`zh-TW`/`en`） |
| `PORT` | 否 | 监听端口（默认 3000） |
| `LOG_LEVEL` | 否 | `trace`..`fatal`（默认 `info`） |
| `TRUST_PROXY` | 条件 | 位于可信反向代理之后时设 `true`，来源 IP 改取 `X-Forwarded-For`（见下文） |

\* 未配置时仅限开发环境使用内存默认密码 `admin123`（由 `app.js` 生成并 `warn`，**不写入 `.env`，不入库**）；生产环境必须配置 `AUTH_PASSWORD_HASH`（用 `just auth-set-password` 生成）。

## 步骤（Docker）

```bash
just build
docker build -t vanilla-js-template .
docker run -p 3000:3000 \
  -e AUTH_PASSWORD_HASH="$(node scripts/hash-password.mjs '你的密码')" \
  -e AUTH_TOKEN_SECRET="$(openssl rand -hex 32)" \
  -e SQLITE_PATH=/data/app.db \
  -v app-data:/data \
  vanilla-js-template
```

启动后先跑一次迁移（容器内）：

```bash
docker exec <container> node scripts/migrate.mjs
```

## 前端静态资源与反向代理（生产必须）

`entry.node.js` 只承载 API，不提供静态服务。生产建议用 nginx / Caddy 同源反代：

1. 静态托管 `dist/web`（`just build` 产物，含指纹化的 `/static/*`）；
2. 为 HTML 下发**严格 CSP**（会话令牌存于 `localStorage`，CSP 是防 XSS 窃取令牌的
   关键纵深防御，见 `docs/security/audit-2026-08-25.md` S-03）：

   ```text
   Content-Security-Policy: default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'; form-action 'self'
   X-Content-Type-Options: nosniff
   X-Frame-Options: DENY
   Referrer-Policy: no-referrer
   ```

   API 响应已内置安全头（`securityHeadersMiddleware`），无需重复配置。
3. `/api/*` 反代到 Node 进程；**务必**：
   - 配置 `TRUST_PROXY=true`（见下）并让反代覆写 `X-Forwarded-For`（`proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;`）；
   - 不要直接把 Node 端口暴露到公网（暴力破解按 IP 锁定依赖反代注入的真实来源 IP）。

## 来源 IP 与 TRUST_PROXY

`entry.node.js` 默认用 socket 地址作为客户端 IP（暴力破解锁定键）。
只有服务位于可信反向代理之后才应设置 `TRUST_PROXY=true`，此时改为解析
`X-Forwarded-For` 首项；否则攻击者可伪造该头绕过按 IP 锁定（S-02）。

## 健康检查

`GET /api/health` 返回 `{ ok: true, data: { status: 'ok' } }`，可用于探针。
