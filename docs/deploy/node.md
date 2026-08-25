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

## 健康检查

`GET /api/health` 返回 `{ ok: true, data: { status: 'ok' } }`，可用于探针。
