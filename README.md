# vanilla-js-template

> 零运行时依赖（Hono 除外）、模块化、多平台自适应的纯 Vanilla JS 全栈项目模板。
> Sidebar-with-Header 布局 · shadcn/zinc 视觉风格 · 本地 SQLite / Cloudflare D1 / Turso 自动切换 · 一套代码四端部署。

这是一个**项目模板（Template）**，不是一个具体产品。它的目标是：让你在不引入任何前端框架、UI 库、状态管理库、ORM、打包器的前提下，依然能以"工程化"的方式开发一个中后台风格的多模块 Web 应用，并且可以零改动地部署到 Cloudflare / Vercel / Deno Deploy / 自建 Docker（VPS）。

完整设计细节见 [`ARCHITECTURE.md`](./ARCHITECTURE.md)；给人类贡献者与 AI 编码 Agent 的具体操作规范见 [`AGENTS.md`](./AGENTS.md)。

---

## 目录

- [核心特性](#核心特性)
- [技术栈](#技术栈)
- [依赖策略速览](#依赖策略速览)
- [目录结构总览](#目录结构总览)
- [快速开始](#快速开始)
- [环境变量](#环境变量)
- [常用命令（just）](#常用命令just)
- [部署](#部署)
- [多语言](#多语言)
- [文档索引](#文档索引)
- [开发规范速览](#开发规范速览)
- [License](#license)

---

## 核心特性

- ✅ **零运行时依赖**：前端 0 依赖；后端仅 [Hono](https://hono.dev) 一个显式例外（详见 [ADR-0001](./ARCHITECTURE.md#adr-0001)）。
- ✅ **模块化 + 强解耦**：侧边栏一级菜单 = 一个模块，二级菜单 = 子模块；模块间**禁止直接 import**，只能通过事件总线 / 全局 Store / 各自后端 API 通信，并有自动化边界检查脚本兜底。
- ✅ **组件 / 样式 / 工具三层复用库**（`shared/`），杜绝"每个模块重新写一遍 Button"。
- ✅ **统一视觉规范**：shadcn "New York/Nova" 风格 + zinc 灰阶主题，全部通过 CSS 变量（design tokens）驱动，**代码中禁止出现硬编码颜色 / 圆角 / 间距字面量**，由自研脚本在 CI 中静态检查。
- ✅ **三态深色模式**：`system | dark | light`，统一胶囊分段控件（Segmented Control）实现，同一组件也复用在登录页的会话时长选择上。
- ✅ **响应式 + 高信息密度**：移动端抽屉侧边栏、桌面端常驻侧边栏；卡片类信息组件遵循"字号 + 图标优先于留白"的密度规范。
- ✅ **数据库自适应**：本地开发默认连接本地 SQLite（`node:sqlite`，无需装包）；部署到 Cloudflare 自动使用 D1（原生 binding）；其余平台（Vercel / Deno / Docker）自动使用 Turso（走 HTTP 协议 + 原生 `fetch`，同样无需装包），也可手动指定。
- ✅ **一套代码四端部署**：Cloudflare Workers/Pages、Vercel Edge Functions、Deno Deploy、Docker（VPS），统一适配器模式，`entry.<platform>.js` 薄封装层。
- ✅ **敏感数据强制加密**：用户信息、API Key、数据库账密等一律 AES-256-GCM 字段级加密（原生 Web Crypto API，四端通用，零依赖）；SQL 一律参数化，杜绝拼接。
- ✅ **`X-Auth-Password` 全局鉴权**：单密码网关式鉴权，登录页 2×4 会话时长网格 + "下次浏览器打开前保持登录"大按钮。
- ✅ **进程内热数据缓存 + 请求级缓存**，避免 N+1 查询，游标分页替代 OFFSET 分页。
- ✅ **详细分级彩色日志系统**：精确定位到 应用 / 模块 / 文件 / 函数 / 行号，前后端统一契约，TraceID 贯穿全链路。
- ✅ **零依赖测试体系**：单元测试用 `node:test`，接口集成测试用 Hono 自带 `app.request()`，E2E 用自研极简 CDP 驱动。
- ✅ **中文简体 / 中文繁体 / English** 三语支持，基于原生 `Intl` API。
- ✅ **文档驱动开发**：`docs/{decisions,bug,deploy,perf}` 四类文档强制沉淀。
- ✅ **Conventional Commits + 逐文件说明**的强制提交规范。

## 技术栈

| 层 | 选型 | 说明 |
|---|---|---|
| 前端运行时 | 原生 ES Modules / Web Components (`HTMLElement`) | 无框架、无打包器，浏览器原生 `import()` 做代码分割 |
| 前端样式 | 原生 CSS + CSS 变量（design tokens）+ `@scope` | 手写实现 shadcn/zinc 视觉风格，不引入 Tailwind/shadcn 包 |
| 后端框架 | [Hono](https://hono.dev)（唯一运行时依赖） | 零依赖、多运行时（Node/Deno/Workers/Edge）路由框架 |
| 数据库 | 本地 SQLite（`node:sqlite`）/ Cloudflare D1 / Turso（HTTP 协议） | 统一 Adapter 接口，环境自动探测切换 |
| 鉴权 | 自研 `X-Auth-Password` + Web Crypto HMAC 签名会话令牌 | 无第三方 JWT 库 |
| 加密 | Web Crypto `SubtleCrypto`（AES-GCM） | 浏览器 / Node / Deno / Workers 原生一致 |
| 部署 | Cloudflare / Vercel / Deno Deploy / Docker | 平台适配器模式 + `justfile` + GitHub Actions |
| 测试 | `node:test` + Hono `app.request()` + 自研 CDP E2E 驱动 | 零第三方测试框架 |
| i18n | 原生 `Intl.*` + 自研 key-value locale 文件 | zh-CN / zh-TW / en |
| 任务运行器 | [`just`](https://github.com/casey/just) | 系统级二进制工具，非 npm 包 |

## 依赖策略速览

> 完整版见 [ARCHITECTURE.md § 2 依赖策略（ADR-0001）](./ARCHITECTURE.md#2-依赖策略-adr-0001)。

| 分类 | 允许 | 禁止 |
|---|---|---|
| 前端运行时 | 无（浏览器原生 API） | 任何 npm 包 |
| 后端运行时 | `hono` | React/Vue、ORM（Prisma/Drizzle）、lodash、`@libsql/client` 等 |
| 平台原生能力 | Web Crypto、`node:sqlite`、D1 binding、`fetch`/`WebSocket`、`Intl` | — |
| 开发态工具 | `wrangler` / `vercel` CLI（作为独立 CLI 调用，非项目依赖）、`just` | ESLint/Stylelint/Prettier（用自研脚本替代） |

## 目录结构总览

```text
vanilla-js-template/
├── apps/
│   ├── web/                # 前端（纯 Vanilla JS）
│   └── server/              # 后端（Hono）
├── packages/
│   └── contracts/           # 前后端共享的纯 JS 契约（模块 ID、错误码、JSDoc 类型）
├── db/
│   └── migrations/          # 版本化 SQL 迁移（种子逻辑在 scripts/seed.mjs）
├── docs/
│   ├── decisions/           # ADR 架构决策记录
│   ├── bug/                 # 疑难 Bug 复盘
│   ├── deploy/               # 各平台部署手册
│   └── perf/                 # 性能优化记录
├── scripts/                  # 自研工具脚本（边界检查、迁移生成、CDP 驱动等）
├── .github/workflows/
├── justfile
├── ARCHITECTURE.md
├── AGENTS.md
└── README.md
```

完整目录树与每一层职责说明见 [ARCHITECTURE.md § 4](./ARCHITECTURE.md#4-目录结构详解)。

## 快速开始

**环境要求**：Node.js ≥ 22（提供 `node:sqlite` 与内置 Web Crypto / `node:test`）。

```bash
# 1. 克隆模板
git clone <your-fork-url> my-app && cd my-app

# 2. 安装（仅开发依赖：hono 运行时依赖已在 package.json）
npm install

# 3. 复制环境变量（按需修改；开发默认密码 admin123）
cp .env.example .env

# 4. 启动开发环境（单进程：API + 静态资源同源，启动时自动迁移 + 幂等种子）
just dev
```

首次启动后访问 `http://localhost:3199`（或 `.env` 中 `PORT`），会进入登录页。
开发默认密码为 `admin123`（`AUTH_PASSWORD_HASH` 为空时由服务端在内存生成并 `warn`，
仅限开发环境；生产环境务必用 `just auth-set-password` 生成自己的密码哈希并配置 `AUTH_PASSWORD_HASH`）。

## 环境变量

| 变量 | 说明 | 默认 / 示例 |
|---|---|---|
| `NODE_ENV` | `development` \| `production` | `development` |
| `DATABASE_DRIVER` | `auto` \| `sqlite` \| `d1` \| `turso` | `auto`（按部署平台自动探测，见 § 6.3） |
| `SQLITE_PATH` | 本地 SQLite 文件路径 | `./.data/app.db` |
| `TURSO_DATABASE_URL` | Turso HTTP 端点 | `libsql://xxx.turso.io` |
| `TURSO_AUTH_TOKEN` | Turso 鉴权 Token（存储时加密） | — |
| `AUTH_PASSWORD_HASH` | 网关密码的哈希（非明文） | 由 `just auth:set-password` 生成 |
| `AUTH_TOKEN_SECRET` | 会话令牌 HMAC 签名密钥 | 32 字节随机值 |
| `APP_ENCRYPTION_KEY` | 敏感字段 AES-GCM 主密钥（base64） | 32 字节随机值（未配置时开发环境自动生成） |
| `DEFAULT_LOCALE` | 默认语言 | `zh-CN` |
| `LOG_LEVEL` | `trace`\|`debug`\|`info`\|`warn`\|`error` | `debug`（开发）/ `info`（生产） |

## 常用命令（just）

| 命令 | 说明 |
|---|---|
| `just dev` | 单进程开发服务器（API + 静态资源同源，自动迁移 + 幂等种子） |
| `just dev-server` | 仅启动 API（Node 入口） |
| `just test` | 运行全部测试（unit + integration） |
| `just test-unit` / `just test-integration` / `just test-e2e` | 分层运行测试 |
| `just lint` | 模块边界检查 + 样式字面量检查 + i18n 键检查 |
| `just db-migrate` | 应用未执行的迁移 |
| `just db-new-migration <name>` | 生成新迁移文件骨架 |
| `just db-seed` | 写入种子数据 |
| `just auth-set-password` | 生成网关密码哈希并写入 `.env` |
| `just build` | 生成生产构建产物（前端指纹化 + 后端拷贝） |
| `just deploy-cloudflare` / `deploy-vercel` / `deploy-deno` / `deploy-docker` | 按平台部署 |
| `just fmt` | 格式检查（等价 lint） |

完整命令清单与实现约定见 [ARCHITECTURE.md § 8.2](./ARCHITECTURE.md#82-justfile-规范)。

## 部署

| 平台 | 前端托管 | 后端运行 | 数据库（默认） |
|---|---|---|---|
| Cloudflare | Pages / Workers Assets | Workers（`entry.cloudflare.js`） | **D1**（原生 binding） |
| Vercel | Static Hosting | Edge Function（`entry.vercel.js`） | Turso |
| Deno Deploy | 静态资源 + `Deno.serve` | `entry.deno.js` | Turso |
| Docker / VPS | 同容器内静态服务 | `entry.node.js`（自研 Node⇄Fetch 桥接，ADR-0002） | SQLite（卷挂载）或 Turso |

详细部署手册见 `docs/deploy/{node,cloudflare,vercel,deno}.md`，架构层适配器设计见 [ARCHITECTURE.md § 8](./ARCHITECTURE.md#8-部署与多平台适配)。

## 多语言

内置 `zh-CN`（简体中文）、`zh-TW`（繁体中文）、`en`（English）。语言文件按模块拆分懒加载，日期 / 数字格式化统一使用原生 `Intl.DateTimeFormat` / `Intl.NumberFormat`，无需任何 i18n 第三方库。新增语言的步骤见 [AGENTS.md](./AGENTS.md)。

## 文档索引

- [`ARCHITECTURE.md`](./ARCHITECTURE.md) —— 完整架构设计与决策依据
- [`AGENTS.md`](./AGENTS.md) —— 面向人类 / AI Agent 的开发操作手册（新增模块流程、提交规范、反模式清单）
- `docs/decisions/` —— ADR 架构决策记录
- `docs/deploy/` —— 各平台部署手册
- `docs/perf/` —— 性能与体积优化记录
- `docs/bug/` —— 疑难问题复盘（含定位过程，供后续排查参考）

## 开发规范速览

- 提交信息遵循 [Conventional Commits](https://www.conventionalcommits.org/)，正文**必须逐文件**说明改动到方法/组件级别，详见 [AGENTS.md § 13](./AGENTS.md#13-git-提交规范细则)。
- 单文件硬性上限 **500 行**，超限必须按业务逻辑拆分。
- 新增模块前请先阅读 [AGENTS.md § 4](./AGENTS.md#4-新增修改前端模块的标准流程)。

## License

MIT（或按你的实际选择替换）。
