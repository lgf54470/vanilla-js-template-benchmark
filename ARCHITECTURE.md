# ARCHITECTURE.md

> `vanilla-js-template` 架构设计文档。
> 本文档回答"为什么这样设计"，具体"怎么做"的操作手册见 [`AGENTS.md`](./AGENTS.md)。

**阅读约定**：本文档中出现的目录树、代码片段均为**契约 / 规范示例**，用于精确定义接口形状，不代表已实现的完整源码。文档本身不受正文第 13 条"单文件 500 行"约束（该约束针对项目**源代码**文件），但仍按主题拆分为多个 ADR 与子文档，避免无限膨胀。

---

## 目录

0. [设计哲学与目标](#0-设计哲学与目标)
1. [非目标（Non-Goals）](#1-非目标non-goals)
2. [依赖策略（ADR-0001）](#2-依赖策略-adr-0001)
3. [总体架构图](#3-总体架构图)
4. [目录结构详解](#4-目录结构详解)
5. [前端架构](#5-前端架构)
6. [后端架构](#6-后端架构)
7. [测试体系](#7-测试体系)
8. [部署与多平台适配](#8-部署与多平台适配)
9. [性能与体积预算](#9-性能与体积预算)
10. [安全基线](#10-安全基线)
11. [文档规范](#11-文档规范)
12. [Git 提交规范](#12-git-提交规范)
13. [新增能力 Checklist](#13-新增能力-checklist)
14. [附录](#14-附录)

---

## 0. 设计哲学与目标

1. **工程化优先于炫技**：不用框架不代表不讲工程化，架构边界、分层职责、契约接口必须比有框架时更明确，因为没有框架替你兜底。
2. **模块是一等公民**：侧边栏一级菜单 = 一个模块（前后端各有一份），二级菜单 = 子模块。模块必须能够被**单独删除**而不影响其余模块编译/运行。
3. **复用优先于重复**：任何两个模块出现相同 UI 片段/工具函数，第二次出现即应下沉到 `shared/`。
4. **约定优于配置，但约定必须可被机器校验**：模块边界、样式字面量、文件行数等规则不能只停留在文档，必须有脚本在 CI 中兜底（见 § 7、§ 11）。
5. **体积与性能是架构约束，不是后期优化项**：Serverless/Edge 平台对冷启动、包体积、请求次数敏感，因此"零依赖 + 懒加载 + 缓存"是一等设计目标，不是锦上添花。
6. **文档与代码同生命周期**：架构决策、疑难 Bug、部署差异、性能优化必须落盘为 `docs/` 下的 Markdown，防止"只有一个人知道为什么这样写"。

## 1. 非目标（Non-Goals）

明确边界，避免过度设计：

- **不做多用户 RBAC 账户体系**。鉴权模型是"单密码网关"（`X-Auth-Password`），面向个人 / 小团队自托管场景（类似 Uptime Kuma、Homepage 这类工具的鉴权哲学）。若未来需要多用户，参考 [ADR-0006](#adr-0006-鉴权模型的可扩展路径)。
- **不追求 SSR / 同构渲染**。前端是纯客户端渲染的 SPA，后端只提供 JSON API + 静态资源托管。
- **不追求"框架无关的可插拔渲染引擎"**这类过度抽象，Web Components 就是唯一的组件模型。

## 2. 依赖策略（ADR-0001）

### 背景

需求同时提出"不能安装任何第三方包"与"后端统一使用 Hono.js"，两者字面冲突；同时 Turso 官方 SDK、测试框架、Lint 工具在传统认知里也都是"包"。逐字执行会导致设计无法落地，因此需要一条**可执行、可审查**的依赖策略，而不是简单地违反或简单地放弃约束。

### 决策：三层依赖模型

| 层级 | 定义 | 允许清单 | 审批 |
|---|---|---|---|
| **Tier 0 运行时依赖** | 打进生产 bundle / 随请求执行的代码 | 仅 `hono`（用户显式指定，且 Hono 自身零依赖，符合精神） | 新增需要 ADR + 架构评审 |
| **Tier 1 平台原生能力** | 各运行时/浏览器内置、无需 `npm install` | Web Crypto (`crypto.subtle`)、`node:sqlite`、Cloudflare D1 binding、原生 `fetch`/`WebSocket`、`Intl.*`、`crypto.randomUUID()` | 默认允许 |
| **Tier 2 开发态工具** | 不进入生产运行时，仅本机/CI 使用 | `wrangler`、`vercel` CLI（作为独立可执行文件调用，不在 `dependencies` 中）、`just`（系统二进制） | 默认允许，但不得被 `import` 进 `apps/*/src` |

**明确排除清单**：React/Vue/Svelte 等前端框架、Tailwind/shadcn npm 包、Webpack/Vite/esbuild/Rollup 等打包器、Prisma/Drizzle 等 ORM、`@libsql/client`、lodash、dayjs、ESLint/Stylelint/Prettier、Jest/Vitest/Playwright/Puppeteer、jsonwebtoken。

### 三个关键的"零依赖替代方案"

1. **Turso 不装 SDK，走 HTTP 协议**：Turso/libSQL 提供 Hrana-over-HTTP 接口，用原生 `fetch` 直接发 SQL 请求即可，避免引入 `@libsql/client`。详见 § 6.3。
2. **不用打包器，直接发布原生 ESM**：模块本身要求懒加载解耦，天然契合浏览器原生 `import()` 做代码分割；副作用是线上报错栈的 `file:line:column` 与源码完全一致，反而增强了 § 6.7 日志系统的定位能力。生产环境仅做**资源指纹化（文件名 hash）+ 静态拷贝**，不做转译/合并。
3. **不用 Jest/Playwright，用运行时自带能力**：单元测试用 Node 内置 `node:test`；接口集成测试用 Hono 自带的 `app.request()`（内存级请求，无需启动服务器）；浏览器端 E2E 用自研的极简 Chrome DevTools Protocol（CDP）驱动，基于原生 `WebSocket` 直连本机已安装的 Chrome/Chromium 可执行文件（系统级二进制，非 npm 包）。该驱动是**唯一允许被团队替换为 Playwright 的可插拔层**（若团队认为测试工具链的零依赖收益不高），替换不影响生产运行时依赖。

### 后果

- 好处：生产 bundle 体积几乎只等于业务代码本身；无供应链攻击面；冷启动极快；调试体验因不打包而变好。
- 代价：一些"多写 30~80 行" 的自研粘合代码（Node HTTP↔Fetch 适配器、CDP 驱动、迁移执行器），这些代码本身是 Tier 0 白名单之外的**项目自有源码**，同样受 § 4 分层与 § 13 单文件行数约束。

## 3. 总体架构图

```text
┌──────────────────────────────── 浏览器 ────────────────────────────────┐
│  apps/web (纯 Vanilla JS, 原生 ESM, 无打包)                             │
│  ┌────────────┐  ┌───────────────────────────────┐                     │
│  │  layout/   │  │  modules/<id>/ (懒加载, 互相隔离) │                    │
│  │ Sidebar    │  │  dashboard  notes  chat  settings │                  │
│  │ Header     │  └───────────────────────────────┘                     │
│  │ MainSlot   │  ┌───────────────────────────────┐                     │
│  └────────────┘  │  core/ (router/state/i18n/     │                    │
│                   │  theme/api-client/logger)      │                    │
│                   └───────────────────────────────┘                     │
│                   ┌───────────────────────────────┐                     │
│                   │  shared/ (components/styles/   │                    │
│                   │  icons/utils)                  │                    │
│                   └───────────────────────────────┘                     │
└───────────────────────────────┬───────────────────────────────────────┘
                                  │ fetch, header: X-Auth-Password
┌───────────────────────────────▼───────────────────────────────────────┐
│  apps/server (Hono)                                                     │
│  entry.cloudflare.js │ entry.vercel.js │ entry.deno.js │ entry.node.js  │
│  ┌───────────────────────────────┐  ┌───────────────────────────────┐   │
│  │  modules/<id>/                │  │  core/                        │   │
│  │  routes → service → repository│  │  adapters/db/auth/cache/      │   │
│  │  (与前端模块一一对应)           │  │  crypto/logger/http           │   │
│  └───────────────────────────────┘  └───────────────────────────────┘   │
└───────────────────────────────┬───────────────────────────────────────┘
                                  │ 统一 DB Adapter 接口
                  ┌───────────────┼────────────────┐
                  ▼               ▼                ▼
         本地 SQLite      Cloudflare D1        Turso (HTTP/Hrana)
        (node:sqlite)    (原生 binding)        (原生 fetch)
```

分层职责（自上而下）：

| 层 | 职责 | 不允许做的事 |
|---|---|---|
| `layout/` | 渲染骨架（Sidebar/Header/Main），挂载当前激活模块 | 不写业务逻辑 |
| `modules/*` | 业务视图、模块私有状态、调用本模块 API | 不 import 其它模块 |
| `core/*` | 框架级能力（路由/状态/事件总线/i18n/主题/日志/API 客户端） | 不含具体业务、不含视觉样式细节 |
| `shared/*` | 可复用 UI 组件、样式 token、工具函数、图标 | 不含业务语义（如不能叫 `NotesCard`，只能叫 `Card`） |

后端同构对称，见 § 6.1。

## 4. 目录结构详解

```text
vanilla-js-template/
├── apps/
│   ├── web/
│   │   ├── src/
│   │   │   ├── core/
│   │   │   │   ├── router/            # 原生 History API 路由，模块清单驱动
│   │   │   │   ├── state/             # 自研响应式 Store（Proxy + pub-sub）
│   │   │   │   ├── event-bus/         # 模块间通信唯一合法通道之一
│   │   │   │   ├── component/         # BaseComponent 基类（HTMLElement 派生）
│   │   │   │   ├── api-client/        # fetch 封装：鉴权头注入/重试/错误归一化
│   │   │   │   ├── i18n/              # t()、locale 加载器
│   │   │   │   ├── theme/             # system|dark|light 逻辑
│   │   │   │   └── logger/            # 前端日志器
│   │   │   ├── shared/
│   │   │   │   ├── components/
│   │   │   │   │   ├── primitives/    # Button/Input/Checkbox/Select/Switch/Badge...
│   │   │   │   │   ├── composed/      # Dialog/Toast/Tabs/SegmentedControl/Table...
│   │   │   │   │   └── layout/        # Stack/Grid/ScrollArea/Container
│   │   │   │   ├── styles/
│   │   │   │   │   ├── tokens.css     # design tokens（颜色/圆角/间距/字号/阴影）
│   │   │   │   │   ├── base.css       # reset + 基础排版
│   │   │   │   │   └── utilities.css  # 由 token 生成的有限工具类集合
│   │   │   │   ├── icons/             # SVG sprite
│   │   │   │   └── utils/             # 纯函数（格式化/校验/防抖等）
│   │   │   ├── layout/
│   │   │   │   ├── app-shell.js       # 整体骨架装配
│   │   │   │   ├── sidebar.js
│   │   │   │   ├── header.js
│   │   │   │   └── main-slot.js
│   │   │   ├── modules/
│   │   │   │   ├── dashboard/
│   │   │   │   ├── notes/
│   │   │   │   │   ├── module.config.js   # 菜单/路由/权限清单
│   │   │   │   │   ├── index.js           # mount()/unmount() 生命周期入口
│   │   │   │   │   ├── components/        # 模块私有组件
│   │   │   │   │   ├── views/
│   │   │   │   │   │   ├── notes-list/
│   │   │   │   │   │   └── notes-tags/    # 子模块 = 子菜单
│   │   │   │   │   ├── state.js           # 模块私有状态切片
│   │   │   │   │   ├── api.js             # 仅调用本模块后端 API
│   │   │   │   │   └── locales/{zh-CN,zh-TW,en}.json
│   │   │   │   ├── chat/
│   │   │   │   └── settings/
│   │   │   ├── app.js               # 模块注册表装配
│   │   │   └── main.js              # 入口：挂载 app-shell
│   │   ├── public/                  # favicon、manifest 等静态资源
│   │   └── tests/
│   │       ├── unit/
│   │       └── e2e/
│   │
│   └── server/
│       ├── src/
│       │   ├── core/
│       │   │   ├── adapters/
│       │   │   │   ├── platform/    # cloudflare/vercel/deno/node 平台差异封装
│       │   │   │   └── db/          # sqlite/d1/turso 三种 DB Adapter 实现
│       │   │   ├── auth/            # X-Auth-Password 中间件、令牌签发校验
│       │   │   ├── cache/           # 进程内 TTL/LRU 缓存
│       │   │   ├── crypto/          # AES-GCM 字段加密工具
│       │   │   ├── logger/          # 后端日志器
│       │   │   ├── http/            # 统一响应封装、错误处理中间件
│       │   │   └── i18n/            # 服务端错误消息本地化
│       │   ├── modules/
│       │   │   ├── dashboard/
│       │   │   ├── notes/
│       │   │   │   ├── routes.js       # Hono 子应用
│       │   │   │   ├── service.js      # 业务逻辑
│       │   │   │   ├── repository.js   # 仅经由 core/adapters/db 访问数据
│       │   │   │   ├── schema.sql      # 表结构片段（被迁移生成器收集）
│       │   │   │   └── public-api.js   # （可选）受控对外接口，见 § 5.2
│       │   │   ├── chat/
│       │   │   └── settings/
│       │   ├── app.js                # Hono 实例装配 + 模块路由挂载
│       │   ├── entry.cloudflare.js
│       │   ├── entry.vercel.js
│       │   ├── entry.deno.js
│       │   └── entry.node.js
│       └── tests/
│           ├── unit/
│           └── integration/
│
├── packages/
│   └── contracts/                   # 前后端共享、无运行时依赖的纯 JS 契约层
│       ├── module-ids.js            # 模块 ID 常量（前后端必须一致）
│       ├── error-codes.js
│       └── types/                   # JSDoc @typedef，供编辑器类型提示
│
├── db/
│   ├── migrations/                  # 0001_init.sql, 0002_notes_module.sql ...
│   └── seeds/
│
├── docs/
│   ├── decisions/                   # ADR-0001-dependency-policy.md ...
│   ├── bug/
│   ├── deploy/{cloudflare,vercel,deno,docker}.md
│   └── perf/
│
├── scripts/
│   ├── check-module-boundaries.mjs  # 模块边界静态检查
│   ├── check-style-literals.mjs     # 硬编码颜色/圆角/间距检查
│   ├── generate-migration.mjs
│   ├── cdp-client.mjs               # 自研 E2E 浏览器驱动
│   └── node-http-adapter.mjs        # Node ⇄ Fetch Request/Response 桥接
│
├── .github/workflows/
├── justfile
├── .env.example
├── ARCHITECTURE.md
├── AGENTS.md
└── README.md
```

**为什么 `apps/web` 和 `apps/server` 目录结构镜像对称**：降低认知负担——找到 `modules/notes` 下的前端视图后，去 `apps/server/src/modules/notes` 就一定能找到对应接口，不需要额外的映射表。这也是需求 17"前后端目录组织方式尽量保持一致"的落地方式。

## 5. 前端架构

### 5.1 布局系统

固定骨架：`Sidebar + Header + Main`，用 CSS Grid 实现，**仅 Main 区域允许出现滚动条**：

```css
.app-shell {
  display: grid;
  grid-template-columns: var(--sidebar-width) 1fr;
  grid-template-rows: var(--header-height) 1fr;
  grid-template-areas: "sidebar header" "sidebar main";
  block-size: 100dvh;      /* 移动端浏览器地址栏收起/展开也不跳动 */
  overflow: hidden;         /* 根节点禁止滚动 */
}
.app-shell__sidebar { grid-area: sidebar; overflow: hidden; }
.app-shell__header  { grid-area: header;  position: sticky; inset-block-start: 0; }
.app-shell__main    { grid-area: main;    overflow-y: auto; } /* 唯一滚动区域 */
```

响应式规则：

| 断点 | Sidebar 行为 |
|---|---|
| `≥ --bp-lg`（桌面） | 常驻展开，宽度 `var(--sidebar-width)` |
| `--bp-md ~ --bp-lg`（平板） | 收起为仅图标窄栏，`var(--sidebar-width-collapsed)` |
| `< --bp-md`（移动端） | 完全隐藏，Header 汉堡按钮触发覆盖式抽屉（Drawer），点击遮罩关闭 |

**新增模块只允许在 `.app-shell__main` 内实现**（需求 11 硬约束），模块不得渲染任何脱离 Main 区域的全局 UI（除非通过 `shared/components/composed/Dialog`、`Toast` 这类显式允许的"浮层通道"，它们由 `core` 统一管理挂载点，避免每个模块自己 `appendChild(document.body)` 造成的样式冲突）。

### 5.2 模块系统与解耦规则

**模块契约**（`modules/<id>/module.config.js`）：

```js
export default {
  id: 'notes',                       // 必须与 packages/contracts/module-ids.js 一致
  order: 20,
  icon: 'notebook-pen',              // shared/icons 中的图标名
  labelKey: 'notes.menu.title',      // i18n key
  permissions: ['authenticated'],
  children: [                        // 子菜单 = 子模块
    { id: 'notes-list', path: '/notes',      labelKey: 'notes.menu.list', default: true },
    { id: 'notes-tags', path: '/notes/tags', labelKey: 'notes.menu.tags' },
  ],
  mount: () => import('./index.js'), // 懒加载入口，天然做到代码分割
};
```

模块生命周期契约（`modules/<id>/index.js`）：

```js
export async function mount(container, ctx) { /* ctx: { store, eventBus, api, t, theme, logger } */ }
export function unmount() { /* 清理定时器、事件监听、DOM */ }
```

**边界规则（硬性）**：

| 允许 | 禁止 |
|---|---|
| `modules/x/*` → `core/*` | `modules/x/*` → `modules/y/*`（任意 y ≠ x） |
| `modules/x/*` → `shared/*` | `modules/x/views/*` → `modules/x/views/其它子模块内部文件`（子模块之间同样解耦，只能经由 `modules/x/state.js` 或 `modules/x/api.js` 间接协作） |
| `modules/x/index.js` → `modules/x/其余任意文件` | — |
| 任意模块 → `modules/y/public-api.js`（**受控例外**，见下） | 任意模块 → `modules/y/其它任意文件` |

**受控例外机制**：完全零协作在真实业务中不现实（例如"仪表盘"模块可能需要"笔记"模块的统计数字）。允许模块显式导出一个 `public-api.js` 作为**唯一**对外窗口，且新增 `public-api.js` 必须附带一条 ADR（`docs/decisions/`）说明为什么不通过后端接口聚合数据。默认优先级永远是：**优先通过各自后端 API 聚合，其次才考虑 `public-api.js`**。

**自动化兜底**：`scripts/check-module-boundaries.mjs` 静态扫描所有 `import` 语句，按上表规则判定非法引用，在 `just lint` 与 CI 中强制执行，PR 无法合并。

**模块间通信的三条合法通道**：

1. **Event Bus**（`core/event-bus`）：命名空间化事件，如 `notes:created`、`auth:session-expired`，发布者/订阅者互不知道对方存在。
2. **全局 Store**（`core/state`）：按模块划分命名空间切片（`store.notes`、`store.auth`），模块只能读写自己的切片，读取其它模块切片视为跨模块耦合，同样被 lint 规则禁止（检查脚本同时扫描 `store.<非本模块 id>` 的直接赋值）。
3. **各自后端 API**：真正需要聚合数据时，由后端模块之间通过 § 5.2 对称的 `public-api.js` 机制协作，前端始终只 fetch 自己模块的接口。

### 5.3 组件与样式复用体系

**三层组件库**（`shared/components/`）：

| 层 | 内容 | 示例 |
|---|---|---|
| `primitives/` | 不可再分的基础控件 | `Button` `Input` `Checkbox` `RadioGroup` `Switch` `Select` `Badge` `Avatar` |
| `composed/` | 由 primitives 组合而成的复合控件 | `Dialog` `ConfirmDialog` `Toast` `Tabs` `Table` `Pagination` `EmptyState` `SegmentedControl` |
| `layout/` | 布局辅助 | `Stack` `Grid` `ScrollArea` `Container` |

**复用示例**（体现需求 3"避免重复工作"）：三态深色模式开关（`ThemeSwitch`）与登录页"会话时长选择"网格，底层都复用同一个 `SegmentedControl` / `Button` primitive，只是数据源不同——这是判断"该不该下沉到 `shared/`"的黄金标准：**同一个视觉/交互模式出现第二次，立刻抽象**。

**Design Tokens**（`shared/styles/tokens.css`）：shadcn "New York" 风格的 zinc 主题变量化落地：

```css
:root {
  /* zinc 灰阶（shadcn zinc 主题映射） */
  --color-background: 0 0% 100%;
  --color-foreground: 240 10% 3.9%;
  --color-primary: 240 5.9% 10%;
  --color-primary-foreground: 0 0% 98%;
  --color-muted: 240 4.8% 95.9%;
  --color-border: 240 5.9% 90%;
  --color-destructive: 0 72% 51%;

  --radius: 0.5rem;
  --radius-sm: calc(var(--radius) - 4px);
  --radius-lg: calc(var(--radius) + 4px);

  --space-1: 0.25rem; --space-2: 0.5rem; --space-3: 0.75rem;
  --space-4: 1rem;    --space-6: 1.5rem; --space-8: 2rem;

  --font-size-sm: 0.8125rem; --font-size-base: 0.9375rem; --font-size-lg: 1.125rem;
}
[data-theme='dark'] {
  --color-background: 240 10% 3.9%;
  --color-foreground: 0 0% 98%;
  --color-primary: 0 0% 98%;
  --color-primary-foreground: 240 5.9% 10%;
  --color-muted: 240 3.7% 15.9%;
  --color-border: 240 3.7% 15.9%;
}
```

**CSS 层叠架构（@layer 分层，2026-08 修订）**：vendored 设计系统（`design-system/app.css`，Tailwind v4 构建产物）的全部规则都在层内，顺序为 `properties → theme → base → components → utilities`；本仓库自有样式与它共存的关键是**把每类规则放进语义正确的层**，最终层序：

```text
old → properties → theme → base → components → utilities
```

| 文件 | 层 | 内容 |
|---|---|---|
| `shared/styles/layer-order.css` | 锚点 | 最先加载，声明 `@layer old;` 把 old 固定在最低优先级 |
| `tokens.css` / `base.css` / `utilities.css` | `@layer old` | design tokens、element reset（`*{margin:0}`、`button{...}`）、旧工具类 —— 必须让位给设计系统 |
| `primitives.css` / `composed.css` / `layout.css` / `layout/shell.css` | `@layer components` | 组件类（`.fb-btn`/`.fb-dialog`/`.ui-search` 等）—— 压过 base reset，又允许 utilities 覆盖 |
| `modules/*/styles.css`（模块私有） | 非 layer | 直接加载，非 layer 压过一切（不与设计系统工具类同名即可） |

五条不可违背的原则（事故换来的教训，详见 `docs/bug/2026-08-26-css-layer-components-vs-base-reset.md`、`docs/bug/2026-08-26-base-reset-p-foreground-traps-text-in-dark-containers.md` 与 `docs/bug/2026-08-26-overflow-clips-absolutely-positioned-popovers.md`）：

1. **层序优先于特异性**：`@layer base` 的 `input{font:inherit}`、`*,:before,:after{padding:0}`、`button{background-color:#0000;border-radius:0}` 会按层序压过 `@layer old` 里**任何**再具体的组件类。组件类（按钮/弹窗/搜索框/表格行）必须放 `@layer components` 或非 layer，**严禁进 `@layer old`**；只有 reset/变量/旧工具类才属于 old。
2. **CSS 注释陷阱**：注释里出现字面 `*/` 序列会提前闭合块注释，吞掉 `layer-order.css` 末尾的 `@layer old;` 锚点 → old 层退化为由后续 `@layer old{}` 块首次声明（排到最高优先级）→ 全站按钮/弹窗被 base reset 清空。引用路径时用 `modules/<module>/styles.css` 写法；改动锚点后必须验证 `link[href*=layer-order].sheet.cssRules.length > 0`。
3. **挂载点高度链**：app.css 只给参考项目的 `#app` 设了 `height:100%`，本项目挂 `#root` —— `base.css` 里的 `#root{height:100%}` 不可删，否则 shell 的 `h-full` 高度链断裂、内部滚动失效、底部内容（分页等）溢出视口不可达（见 `docs/bug/2026-08-26-root-height-chain-breaks-scroll.md`）。
4. **reset 禁止给正文元素写显式 `color`，颜色一律交给继承**：`base.css`（`@layer old`）里曾经有 `p { color: var(--color-foreground) }`（`h1..h4` 同款）——它是通用 `p`/`h` 元素选择器，即便在最低优先级层，也会波及全站所有正文元素，**切断容器继承**。一旦某 `<p>` 位于深色/非默认背景的容器内（用户消息气泡、深色卡片、tooltip 等），文字被强制回退到 `--foreground` 深色，与深色容器背景**同色不可见**。它本身是冗余的——`body` 已设 `color: var(--foreground)`，裸 `<p>`/`<h1..>` 靠继承天然获得默认前景色。因此：body/内容区容器负责设 `color`，正文元素靠**继承**；**严禁在 base reset 里给 `p/h1..h4/li` 等正文元素写显式 `color`**。reset 只做结构性清零（margin/box-sizing），颜色归语义化容器规则（见 `docs/bug/2026-08-26-base-reset-p-foreground-traps-text-in-dark-containers.md`）。
5. **弹层不得挂在会裁剪的祖先里，溢出裁剪链内一律 `position:fixed` + JS 定位**：绝对定位弹层（下拉/飞出面板/tooltip）会被任一祖先的 `overflow:hidden/auto/scroll` 或 `contain` **静默裁剪**，而 `getBoundingClientRect` 不受裁剪影响仍报真实尺寸（rect 会撒谎），只有 `elementFromPoint` 能发现。已三次踩坑：LLM 卡片 `overflow:hidden` 裁下拉（改 visible）、下拉菜单自身 `overflow-x:hidden` 裁内部飞出面板（改 fixed + JS 定位）、挂载点高度链断裂致分页下拉被视口裁。规则：**与滚动/裁剪祖先共存的弹层一律 `position:fixed`**，JS 按触发器 `getBoundingClientRect` 计算坐标（水平越界翻侧、垂直越界上移贴合视口，`z-index` 高于同级）；排查「弹层被遮挡」先量 rect 再 `elementFromPoint` 探测边界外像素归属（见 `docs/bug/2026-08-26-overflow-clips-absolutely-positioned-popovers.md`）。

诊断手法备忘：遍历 CSSOM 判嵌套一律用 `r.cssRules && r.cssRules.length`（`CSSStyleRule` 也有空的 `cssRules`，只判 truthy 会永远读不到规则）；怀疑层序时用成对注入探针（`@layer a{...}` vs `@layer b{...}` + 一个 div）实测谁胜出，不要只靠代码推断。写选择器覆盖“自身带目标类”的元素（如气泡类同时是 `chat-md`、文字是直接子级）前，先用 `parentElement === target` 确认 DOM 层结构，不要凭类名猜层级——隔层多写一个祖先选择器会永远不命中、连 `!important` 也不生效。

**"三段式"深色模式**：`data-theme-pref` 存三种状态 `system | dark | light`（存于 `app_settings` 的 `settings:display`），实际生效的 `data-theme` 由 `core/theme` 计算：`system` 时监听 `matchMedia('(prefers-color-scheme: dark)')`。为避免首屏闪烁（FOUC），`index.html` 内联一段极小的阻塞脚本，先同步读取 `localStorage` 缓存值设置 `data-theme`，随后再用服务端 `app_settings` 的值做最终校准（服务端为准，本地仅做首屏乐观展示）。

**禁止硬编码字面量的落地机制**：`scripts/check-style-literals.mjs` 扫描所有 `.css` 文件，正则匹配 `#[0-9a-fA-F]{3,8}\b`、裸 `px` 圆角/间距数值（`border-radius:\s*\d`、`padding:\s*\d`、`gap:\s*\d` 等未使用 `var(--...)` 的情况），命中即 CI 失败。`utilities.css` 中的工具类（如 `.gap-2 { gap: var(--space-2); }`）是**唯一**允许"看起来像字面量"的地方，因为它本身就是把 token 映射为类名，且这些工具类是手工维护的有限集合（不做 Tailwind 式的任意值 JIT 生成，避免引入构建步骤）。

**响应式与信息密度规范**（对应需求 4"减少留白"）：

- 卡片类组件（`Card`）默认内边距使用 `--space-4`（而非更大的 `--space-6/8`），标题区与正文之间用**字号层级差**（`--font-size-lg` 标题 / `--font-size-sm` 元信息）制造视觉区分，而不是靠加大空白。
- 统计类卡片（Dashboard 常见）强制搭配图标（`shared/icons`）与数值强调色，用图标 + 强调数字压缩留白空间，而不是用大量空白让卡片"看起来干净"。
- 断点变量：`--bp-sm: 480px; --bp-md: 768px; --bp-lg: 1024px; --bp-xl: 1280px`，组件内部优先用 **Container Query**（`@container`）而非全局媒体查询，保证同一组件在 Sidebar 收起/展开导致 Main 宽度变化时也能正确响应（这是很多"仅监听视口宽度"的响应式设计会踩的坑）。

**为什么组件基类不用 Shadow DOM**：Shadow DOM 的样式隔离会阻断全局 `tokens.css` 的 CSS 变量继承（变量本身能穿透，但许多全局工具类、状态类不能），且要求每个组件重复 `adoptedStyleSheets` 引入 token 文件，增加体积与维护成本。改为**轻量约定隔离**：`core/component/BaseComponent` 生成的组件根节点自动附加 `data-component="notes-list-item"` 属性，配合原生 CSS `@scope (rule) to (...)` 或简单的类名前缀约定做样式隔离，牺牲一点点隔离强度换取 token 体系的自然级联与更小的运行时开销。

### 5.4 状态管理

`core/state` 是一个 ~150 行的自研响应式 Store（`Proxy` + 发布订阅），非 Redux 风格的单一巨大 reducer，而是**按模块命名空间的切片集合**：

```js
store.registerSlice('notes', { items: [], loading: false });
store.notes.loading = true;           // 触发响应
store.subscribe('notes', (state) => { /* 重渲染相关组件 */ });
```

模块只能 `registerSlice(自己的 id, ...)`，边界检查脚本同时会拒绝 `store.registerSlice('notes', ...)` 出现在 `modules/chat/**` 下。

### 5.5 路由系统

基于原生 `History API`（`pushState` + `popstate`），路由表由所有模块的 `module.config.js` 的 `children[].path` 汇总生成，不需要单独维护一份路由配置文件（避免"新增模块要改两个地方"的重复劳动）。路由匹配后调用对应模块的懒加载 `mount()`，切换路由时先调用上一个模块的 `unmount()` 做清理，防止内存泄漏与事件监听残留。

**深链接 / 刷新**：客户端路由（如 `/notes/:id`）在浏览器刷新或直达时由静态服务器**回退返回 `index.html`**（dev 与生产反代均需配置，见 § 10），由前端路由接管渲染。服务端不为客户端路由生成页面或文件——新增模块**不需要也不允许**在服务端加静态文件，否则会造成文件泄露面或深链接 404（S-01 修复先例）。

### 5.6 i18n 系统

- 全局公共文案（导航、通用按钮、错误提示）：`core/i18n/locales/{zh-CN,zh-TW,en}.json`。
- 模块私有文案：`modules/<id>/locales/{zh-CN,zh-TW,en}.json`。侧边栏菜单需要全部模块的 `menu.*` 标签，启动时预载所有模块语言文件（体积小）；业务文案仍随模块懒加载按需拉取。
- `t(key, params)` 是一个 ~40 行的极简实现，日期/数字/相对时间格式化一律委托给原生 `Intl.DateTimeFormat` / `Intl.NumberFormat` / `Intl.RelativeTimeFormat`，**不引入任何 i18n 库**。
- 当前语言存于 `app_settings.settings:display.locale`，切换后更新 `<html lang>` 并广播 `i18n:locale-changed` 事件。**持有渲染后文案的一方必须订阅该事件并重建**（layout 侧边栏/顶栏、各模块视图）；最稳妥是文案一律经 `t()` 惰性求值、不缓存翻译结果。

### 5.7 API 通信层

`core/api-client` 是唯一允许发起 `fetch` 的地方（模块通过自己的 `api.js` 调用它，不直接裸调 `fetch`），职责：

- 自动注入 `X-Auth-Password` 头（从 `sessionStorage`/`localStorage` 读取当前会话令牌）。
- 统一错误归一化：非 2xx 响应转换为带 `code`/`message`/`traceId` 的标准错误对象。
- 401 时自动广播 `auth:session-expired` 事件，由 `layout` 层监听并跳转登录页，模块自身无需处理鉴权失效逻辑。
- 请求自动携带 `X-Trace-Id`（`crypto.randomUUID()` 生成），与后端日志贯穿关联，见 § 6.7。
- **GET 响应缓存（stale-while-revalidate，内置）**：默认 TTL 30s、上限 100 条（FIFO）。新鲜命中零网络请求；过期立即返回旧值并后台静默刷新；未命中合并并发重复请求。POST/PUT/DELETE 按集合前缀失效缓存，且 `notes`/`chat` 的写同时失效 `dashboard` 聚合。失败响应不缓存；确需实时数据时用 `{ cache: false }` 显式绕过。

### 5.8 前端性能与体积优化

- **代码分割**：模块 `mount: () => import('./index.js')` 天然分割，未激活模块的 JS/CSS 不会被下载。
- **样式懒加载**：模块私有样式通过 `import.meta.url` 定位并用 `CSSStyleSheet` + `adoptedStyleSheets` 懒加载注入，避免一次性加载所有模块的 CSS。
- **无打包器但不等于无优化**：`just build` 阶段做"按文件内容指纹化 + 目录拷贝"——每个 `.js/.css` 以内容 sha1 前 8 位改名（`name.<hash>.ext`），只有内容变化的文件才换 URL，任意单文件改动不会击穿其余文件的 1 年 immutable 缓存；构建器同步重写全部相对 `import`/`new URL(...)` 引用，目标缺失即构建失败（产物无悬挂引用）。`index.html` 保持 `no-cache`。
- **首屏关键路径**：`index.html` 内联最小化的 `tokens.css` 关键子集 + 主题探测脚本，其余样式异步加载，避免白屏。

## 6. 后端架构

### 6.1 Hono 应用装配与分层

`apps/server/src/app.js` 创建唯一的 Hono 实例，注册全局中间件（顺序固定）：

```text
1. requestId 中间件（生成/透传 X-Trace-Id）
2. logger 中间件（记录方法/路径/耗时/traceId）
3. errorHandler（统一 try/catch 与响应契约）
4. auth 中间件（除 /api/auth/login、/api/health 外全部校验 X-Auth-Password）
5. 按模块注册表遍历 modules/*/routes.js，挂载到 /api/<module-id>
```

每个后端模块严格分层：`routes.js`（仅做参数校验与调用 service，不写 SQL）→ `service.js`（业务逻辑，不直接碰数据库连接对象）→ `repository.js`（唯一允许调用 `core/adapters/db` 的地方）。这一分层同样受边界检查脚本约束：`service.js` 中出现 `db.query(` 视为违规。

### 6.2 平台适配器模式

四个 `entry.<platform>.js` 都是**薄封装**，唯一职责是把平台原生的请求/环境对象转换为 `app.fetch` 能理解的标准 `Request`，并把平台的环境变量/绑定注入到请求上下文：

```js
// entry.cloudflare.js —— D1 binding 原生可用
export default {
  fetch: (req, env, ctx) => app.fetch(req, { ...env, __platform: 'cloudflare' }, ctx),
};

// entry.vercel.js —— Vercel Edge 原生支持 Fetch 标准，复用 hono/vercel（属于 hono 包自身子路径导出，非额外依赖）
import { handle } from 'hono/vercel';
export const config = { runtime: 'edge' };
export default handle(app);

// entry.deno.js —— Deno 原生 Fetch-compatible serve
Deno.serve((req) => app.fetch(req, { __platform: 'deno' }));

// entry.node.js —— 无 @hono/node-server 依赖，自研 30~50 行的 Node↔Fetch 桥接（scripts/node-http-adapter.mjs）
import http from 'node:http';
import { toFetchRequest, sendFetchResponse } from '../../../scripts/node-http-adapter.mjs';
http.createServer(async (req, res) => {
  const response = await app.fetch(toFetchRequest(req), { __platform: 'node' });
  await sendFetchResponse(response, res);
}).listen(process.env.PORT ?? 3000);
```

**为什么自研 Node 适配器而不用 `@hono/node-server`**：后者是独立 npm 包，违反 Tier 0 白名单；手写 `IncomingMessage`/`ServerResponse` ⇄ `Request`/`Response` 的转换并不复杂（详见 ADR-0002），换来的是运行时依赖树里**只有 `hono` 一个包**。

### 6.3 数据库适配层

**统一接口**（`core/adapters/db`）：

```ts
interface DbAdapter {
  query<T>(sql: string, params: unknown[]): Promise<T[]>;
  run(sql: string, params: unknown[]): Promise<{ changes: number; lastInsertId?: number }>;
  transaction<T>(fn: (tx: DbAdapter) => Promise<T>): Promise<T>;
}
```

三种实现：

| Adapter | 运行环境 | 实现方式 | 依赖 |
|---|---|---|---|
| `SqliteAdapter` | 本地开发 | `node:sqlite`（Node 22+ 内置） | 无 |
| `D1Adapter` | Cloudflare Workers | `env.DB.prepare(sql).bind(...params).all()`（原生 binding） | 无 |
| `TursoAdapter` | Vercel / Deno / Docker | **Hrana-over-HTTP**：`fetch(TURSO_DATABASE_URL + '/v2/pipeline', { method: 'POST', body: JSON.stringify({ requests: [{ type: 'execute', stmt: { sql, args: params } }] }) })` | 无（原生 `fetch`，见 ADR-0003） |

**环境自动选择逻辑**（`DATABASE_DRIVER=auto` 时）：

```text
1. 存在 env.DB（Cloudflare D1 binding）             → D1Adapter
2. 存在 TURSO_DATABASE_URL + TURSO_AUTH_TOKEN        → TursoAdapter
3. 否则（本地开发 / 未配置远程库）                    → SqliteAdapter（SQLITE_PATH）
```

**命名规范**（需求 8 落地）：

| 类别 | 规则 | 示例 |
|---|---|---|
| 全局配置 KV 表 | 固定表名 `app_settings(key TEXT PRIMARY KEY, value TEXT, is_encrypted INTEGER DEFAULT 0, updated_at INTEGER)` | — |
| KV 的 key 命名 | `<domain>:<name>`，domain 常见取值 `settings` `accounts` | `settings:profile`、`settings:display`、`settings:auth`、`accounts:webdav`、`accounts:llm:openai` |
| 模块业务表 | `[module]_[entity]` | `notes_data`、`notes_tags`、`chat_conversations`、`chat_messages` |
| 关联表 | `[module]_[entityA]_[entityB]` | `notes_data_tags` |
| 索引 | `idx_[table]_[column(s)]` | `idx_notes_data_created_at` |
| 迁移文件 | `db/migrations/NNNN_description.sql`，编号由 `scripts/generate-migration.mjs` 统一分配，避免多人并行开发时手写编号冲突 | `0001_init.sql`、`0007_notes_module.sql` |

每个后端模块把自己的表结构写在 `modules/<id>/schema.sql`，由迁移生成脚本在 `just db:new-migration` 时收集、编号、写入 `db/migrations/`，模块删除时其表结构定义与迁移历史一并可追溯，不需要去 `db/migrations` 里翻找散落在各处的 SQL。

**参数化 SQL（硬性）**：三种 Adapter 的 `query`/`run` 方法签名都**只接受 `params` 数组**，`repository.js` 中任何形如 ``sql += `WHERE id = ${id}` `` 的字符串拼接会被 `scripts/check-module-boundaries.mjs` 的附属规则（模板字符串内嵌变量且紧邻 SQL 关键字）标记为违规，CI 阻断合并。

**敏感数据加密**（`core/crypto`）：

- 算法：AES-256-GCM，密钥来自环境变量 `APP_ENCRYPTION_KEY`（32 字节，base64），**永不入库**。
- 实现：纯 `crypto.subtle.encrypt`/`decrypt`，四端（浏览器构建期不涉及，仅服务端）行为一致。
- 存储格式：`{ v: <密钥版本>, iv: <base64>, ct: <base64> }` 序列化为字符串存入对应字段，`app_settings.is_encrypted=1` 标记该行需要解密。
- 密钥轮换：`settings:crypto:key-version` 记录当前密钥版本，支持多版本密钥并存以便平滑轮换（旧数据按其 `v` 字段选择对应密钥解密，重写时统一升级到最新版本）。
- **必须加密的字段清单**：用户 profile 中的邮箱/姓名/性别/年龄/地址/电话/用户名密码等一切 PII、大模型 API Key、第三方服务 Token（如 WebDAV 密码）、`TURSO_AUTH_TOKEN` 若存库（推荐仅存环境变量，若必须持久化则加密存储）。该清单在 `packages/contracts/` 中以常量数组维护，`repository.js` 写入前统一经过 `encryptFields(record, ENCRYPTED_FIELDS[table])` 工具函数，避免遗漏。

### 6.4 鉴权系统：X-Auth-Password

**总体流程**：

```text
POST /api/auth/login
  body: { password, duration }         # duration ∈ 预设枚举 或 'until-browser-close'
  →  校验 password（与 AUTH_PASSWORD_HASH 常数时间比较）
  →  签发会话令牌：base64url(header).base64url(payload{exp,sid,dur,jti}).signature
     signature = HMAC-SHA256(header+"."+payload, AUTH_TOKEN_SECRET) 经 crypto.subtle 计算
     jti = 每令牌唯一 UUID，用于服务端撤销（登出即失效）
  →  响应 { token, expiresAt }

后续所有请求：
  Header: X-Auth-Password: <token>
  → auth 中间件校验：签名（常数时间比较）→ exp → jti 未入撤销黑名单
     → payload 形态（dur 合法枚举、sid/jti 短字符串），失败返回 401
```

未使用标准 `Authorization: Bearer`，而是复用自定义头 `X-Auth-Password` 承载会话令牌——这是需求 9 明确指定的方案名，好处是前后端只需认识**一个头**，登录态与后续鉴权语义统一，不需要区分"首次登录传密码、之后传 token 用另一个头"这类双头模式。

**登录页 UI 规范**（2×4 网格 + 大按钮，前端组件复用 `SegmentedControl`/`Button` primitives）：

```text
┌─────────────── 会话有效期 ───────────────┐
│  [ 4 小时 ]  [ 8 小时 ]  [ 12 小时 ]  [ 24 小时 ] │   ← 4 列
│  [ 7 天  ]  [ 14 天 ]  [ 30 天  ]  [ 90 天  ] │   ← 2 行
└──────────────────────────────────────────┘
┌────────────────────────────────────────┐
│         直到下次浏览器打开前保持登录          │   ← 独立大按钮，等同一次直接提交
└────────────────────────────────────────┘
```

- 网格中任一选项被选中后，主"登录"按钮的语义即为"以该时长登录"。
- 底部大按钮是**独立的提交动作**（等效于选中一个特殊的 `duration='until-browser-close'` 并立即登录），移动端下网格自动收缩为 2 列 4 行。

**令牌存储策略**：

| 用户选择 | 存储位置 | 原因 |
|---|---|---|
| 8 个固定时长之一 | `localStorage` | 需要跨浏览器重启保持登录，过期时间由服务端签名保证，本地存储仅是载体 |
| "直到下次浏览器打开前" | `sessionStorage` | 浏览器/标签页关闭即清空，语义与存储介质天然匹配，无需服务端做特殊处理 |

**已知取舍**：Header 承载令牌（而非 httpOnly Cookie）意味着令牌对 XSS 可见，这是为了满足"自定义头 `X-Auth-Password`"这一明确方案而接受的权衡，缓解措施见 § 10 安全基线（严格 CSP、禁止 `innerHTML` 注入未转义内容）。

**暴力破解防护**：登录接口按来源 IP + 时间窗口计数（进程内缓存，Cloudflare 场景可选配 KV 做跨实例计数），连续失败触发指数退避锁定，日志以 `warn` 级别记录并附带 `X-Trace-Id`。

**来源 IP 信任模型（S-02）**：来源 IP 默认取传输层 socket 地址（`env.__clientIp`，node 入口注入）；**仅当显式配置 `TRUST_PROXY=true`（服务位于可信反向代理之后）才解析 `X-Forwarded-For`**。否则客户端可任意伪造该头，绕过按 IP 锁定并撑爆计数 Map（计数 Map 有容量上限 + TTL 惰性清理）。

**默认凭据 fail-closed（S-06）**：生产模式（`NODE_ENV=production` 或 cloudflare/vercel/deno 平台）未配置 `AUTH_PASSWORD_HASH` 时**拒绝启动**；开发默认密码 `admin123` 仅在非生产环境的内存中生成（不写库、不写 `.env`）。

**会话撤销（S-04）**：令牌 payload 含 `jti`，登出（`POST /api/auth/logout`）把该 jti 加入 `core/auth/revocation` 进程内黑名单直到过期，令牌立即失效。多实例/无状态平台下黑名单为尽力而为（每实例独立），跨实例一致性需外部存储。

### 6.5 缓存系统

两层进程内缓存（`core/cache`，一个 ~100 行的 Map + TTL 工具，无需 Redis）；前端另有 api-client 内置的 GET SWR 缓存（§ 5.7，写路径按集合前缀失效）：

1. **请求级缓存（Request-scoped）**：同一个请求内多次读取同一份 `app_settings` 只查一次库，用 Hono `c.set`/`c.get` 存取，请求结束后自动失效，避免单请求内的 N+1。
2. **热数据缓存（Process-wide TTL）**：`app_settings` 整表、鉴权密码哈希等高频读取数据常驻内存，TTL 默认 60s，写操作（`PUT /api/settings/*`）执行**写穿透（write-through）**：先写库，成功后立即更新/失效缓存，不等待下一次 TTL 过期。

**边缘一致性说明**：Cloudflare Workers 是多实例分布式运行，进程内缓存天然是"尽力而为的最终一致"，因此 TTL 刻意设得较短（60s）且限定在读多写少的数据（配置类），避免对强一致性敏感的数据（如鉴权状态）使用长 TTL 缓存。

**查询优化（性能红线，新增模块/查询前对照）**：

- 所有分页一律使用**游标分页（keyset pagination）**：`WHERE created_at < ? ORDER BY created_at DESC LIMIT ?`，索引命中 O(log n)，替代 `OFFSET n LIMIT m` 的 O(n) 扫描；列表必须带 `LIMIT`，禁止无界全表。
- 严禁在 `repository.js` 的循环体内发起数据库调用（N+1 反模式）。列表需要"计数/最新一条"等每行聚合字段时，用窗口函数（`ROW_NUMBER() OVER (PARTITION BY ...)`）或对本页数据做 2 次批量查询，**禁止每行相关子查询**（chat 会话列表先例：旧实现每行 3 个子查询 → 窗口函数 + 本页 IN）。
- 批量 IN 用**固定块大小**（notes 仓库 `queryInChunks`：50 个/块 + 空串填充），使 SQL 字符串恒定，命中 SQLite 适配器的 prepared statement 缓存；动态长度 IN 会生成不定 SQL，既无法命中缓存又让缓存键无限膨胀。
- 批量写用单条多行 INSERT（如 `INSERT ... VALUES (?, ?), (?, ?) ...`），禁止循环内逐条 `db.run`。
- 删除/更新的 404 判断用 DELETE/UPDATE 的 `changes` 计数，禁止"先读后写"。
- 统计/聚合类接口（全表 COUNT 等，数据量增大后为 O(n)）必须走进程内 TTL 缓存（dashboard 5s 先例），避免每次请求重算。
- 每条新增索引必须在对应迁移文件注释中说明命中的查询场景，便于后续审查是否为"无用索引"（写放大代价）；游标/排序键建复合索引（如 `(created_at, id)`）。
- 写路径尽量在事务内完成并直接构造返回值，避免事务后再整读（如 `updateNote` 返回 DTO 而非重新 `getNote`）。

### 6.6 日志系统

**统一契约**（前后端共用同一套级别与格式语义，`core/logger` 前后端各自实现但接口一致）：

```js
const log = createLogger({ app: 'server', module: 'notes' }); // file/function 自动从调用栈推断
log.info('note created', { noteId, traceId });
log.error('failed to persist note', err, { noteId, traceId });
```

输出格式：

```text
[14:32:07.418] [ERROR] [server] [notes] [notes.repository.js] [createNote] Failed to persist note noteId=42 traceId=8f1c...
  at notes.repository.js:58:12
  at notes.service.js:23:9
```

**颜色 / 级别映射**（终端 ANSI，浏览器端用 `%c` CSS 样式实现同等效果）：

| 级别 | 颜色 | 使用场景 |
|---|---|---|
| `TRACE` | 灰色/dim | 极细粒度调试，默认关闭 |
| `DEBUG` | 青色 cyan | 开发期排查 |
| `INFO` | 绿色 | 正常业务事件 |
| `WARN` | 黄色 | 可自愈的异常（重试成功、限流触发） |
| `ERROR` | 红色 | 请求失败但进程存活 |
| `FATAL` | 红底白字 | 进程即将不可用（启动失败等） |

模块名额外做**颜色哈希**（同一模块名在同一次进程运行中始终对应同一个高亮色），方便在密集日志流中肉眼快速分组。

**自动定位到文件/行号**：由于生产环境不做打包混淆（§ 2 决策的直接收益），`new Error().stack` 解析出的 `file:line:column` 与源码物理位置完全一致，`core/logger` 内部统一实现"跳过 logger 自身调用帧，取第一条业务代码调用帧"的栈帧解析逻辑，因此调用方无需手动传 `file`/`function`，也不会因为打包而失真。

**TraceID 全链路贯穿**：后端为每个请求生成 `X-Trace-Id`（`crypto.randomUUID()`），通过响应头回传；前端 `core/api-client` 发起请求时若无进行中的 traceId 则生成一个新的并携带，使得"一次用户点击 → 前端日志 → 网络请求 → 后端日志"可以用同一个 ID 串联排查。

**自动脱敏（S-10）**：`logger` 对字段名匹配 `ip`/`password`/`token`/`apiKey`/`secret`/`authorization`/`cookie` 的值一律输出 `[REDACTED]`（含顶层字符串字段，`ip` 用词边界匹配避免误伤 `skip` 等普通词）。敏感数据只放附加字段（fields），**不拼进 message 字符串**。

### 6.7 错误处理与统一响应契约

```json
// 成功
{ "ok": true, "data": { "id": 42 } }
// 失败
{ "ok": false, "error": { "code": "NOTES_NOT_FOUND", "message": "笔记不存在", "traceId": "8f1c..." } }
```

错误码常量集中定义在 `packages/contracts/error-codes.js`，服务端错误消息按 `Accept-Language`/`X-Locale` 走 `core/i18n` 本地化，前端 `core/api-client` 统一解析该契约，模块代码不需要各自处理 HTTP 状态码分支。

## 7. 测试体系

| 层级 | 工具 | 覆盖范围 |
|---|---|---|
| 单元测试 | `node:test` + `node:assert`（Node 内置） | `core/*`、`shared/utils`、各模块 `service.js`/纯函数 |
| 集成测试（后端） | Hono `app.request()`（内存请求，无需起服务器） | `routes.js` 端到端到 `repository.js`（配合内存态 `SqliteAdapter`） |
| E2E（浏览器） | 自研 `scripts/cdp-client.mjs`（原生 WebSocket 直连本机 Chrome 的 CDP） | 登录流程、模块切换、深色模式切换等关键路径 |

- 测试文件与源码同目录同名 `*.test.js`（`notes.service.js` ↔ `notes.service.test.js`），便于"改代码时顺手看到同级测试"。
- 覆盖率使用 Node 内置 `node --test --experimental-test-coverage`，无需 nyc/istanbul。
- E2E 驱动是白名单中**唯一允许被团队替换为 Playwright** 的部分（见 ADR-0001），因为它与生产运行时完全隔离，替换只影响 `devDependencies`。
- CI Gate 顺序：`边界检查` → `样式字面量检查` → `单元测试` → `集成测试` → `E2E（仅 main 分支/发版前）`。

## 8. 部署与多平台适配

### 8.1 平台矩阵

| 维度 | Cloudflare | Vercel | Deno Deploy | Docker/VPS |
|---|---|---|---|---|
| 后端运行时 | Workers（`hono/cloudflare-workers`） | Edge Function（`hono/vercel`） | `Deno.serve`（`hono/deno`） | 自研 Node 适配器 或 容器内 Deno |
| 前端托管 | Pages / Workers Assets | Static Hosting | 同进程静态文件 | 同容器 Nginx 或同进程静态文件 |
| 默认数据库 | **D1** | Turso | Turso | Turso（或本地 SQLite + 卷挂载，适合单机自托管） |
| 冷启动特性 | 极快，V8 isolate | 快，Edge Runtime | 快 | 依赖容器常驻，无冷启动 |
| 适用场景 | 免费额度充足的公开小工具 | Next.js 生态用户 | 简洁运行时偏好者 | 完全自托管、数据不出私有网络 |

### 8.2 justfile 规范

`justfile` 是任务入口的**唯一权威来源**（CI 与本地开发共用同一套 recipe，避免"CI 脚本"和"本地脚本"两套逻辑漂移）。规范示例：

```just
set dotenv-load

dev:
    node --run dev:web & node --run dev:server & wait

build:
    node scripts/build-web.mjs
    node scripts/build-server.mjs

test: test-unit test-integration
test-unit:
    node --test apps/web/tests/unit apps/server/tests/unit
test-integration:
    node --test apps/server/tests/integration
test-e2e:
    node scripts/run-e2e.mjs

lint:
    node scripts/check-module-boundaries.mjs
    node scripts/check-style-literals.mjs

db-migrate:
    node scripts/migrate.mjs
db-new-migration name:
    node scripts/generate-migration.mjs {{name}}

deploy-cloudflare: build
    wrangler deploy
deploy-vercel: build
    vercel deploy --prod
deploy-deno: build
    deployctl deploy --project=vanilla-js-template apps/server/src/entry.deno.js
deploy-docker: build
    docker build -t vanilla-js-template . && docker push vanilla-js-template
```

> 以上为规范示例，实际 recipe 需与 `scripts/` 下脚本的真实参数保持一致，新增/修改 recipe 必须同步更新 `docs/deploy/`。

### 8.3 GitHub Actions 规范

`.github/workflows/ci.yml`（PR 触发，跑 lint + unit + integration）示例骨架：

```yaml
name: CI
on: [pull_request]
jobs:
  verify:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with: { node-version: 22 }
      - run: just lint
      - run: just test-unit
      - run: just test-integration
```

`deploy-cloudflare.yml` / `deploy-vercel.yml` / `deploy-docker.yml` 均在 `main` 分支合并后触发，各自调用对应的 `just deploy-<platform>`，密钥（`CLOUDFLARE_API_TOKEN`、`VERCEL_TOKEN`、镜像仓库凭据等）经 GitHub Encrypted Secrets 注入，**不出现在任何仓库文件中**。Deno Deploy 也可选择使用其官方 GitHub 集成自动部署，`deploy-deno.yml` 视团队选择保留或省略。

## 9. 性能与体积预算

| 指标 | 预算 | 度量方式 |
|---|---|---|
| 首屏 JS（`core`+`shared`+`layout`，不含业务模块） | < 40KB（未压缩，因不做 minify，靠代码本身精简） | `just build` 后统计产物体积，写入 `docs/perf/` |
| 单个业务模块首次加载 JS | < 15KB | 同上 |
| 后端冷启动到首次响应 | Cloudflare < 50ms / Node 容器 < 200ms | 部署后实测记录 |
| 数据库单请求查询复杂度 | 关键路径 O(1)/O(log n)，杜绝全表扫描 | 迁移文件索引审查 + `EXPLAIN QUERY PLAN` |
| `app_settings` 读取 | 命中进程内缓存时 O(1)，未命中时单次索引查询 | 见 § 6.5 |
| 列表/统计接口 | 本页 O(log n)，统计走 TTL 缓存，禁止每行相关子查询 | 见 § 6.5 性能红线 |

任何导致预算超出的变更，必须在 `docs/perf/` 下新增记录说明原因与权衡（例如"引入某功能导致首屏 +8KB，因为省去了一次额外请求"）。

## 10. 安全基线

- **XSS**：组件库统一使用安全的 DOM API（`textContent`、显式转义后的 `innerHTML` 辅助函数），`shared/utils` 提供唯一允许的 `renderSafeHTML()` 转义工具，禁止裸用 `innerHTML` 拼接用户输入。
- **CSP**：后端为所有 HTML 响应下发严格 `Content-Security-Policy`（禁止内联脚本、限制 script-src 为自身域），缓解 § 6.4 中"令牌存于 Web Storage"带来的 XSS 风险敞口；平台部署（Vercel/Pages/静态托管）必须在静态侧显式配置同等 CSP（见 `docs/deploy/`）。
- **安全响应头（S-03）**：API 响应统一经 `securityHeadersMiddleware` 下发 `X-Content-Type-Options: nosniff`、`X-Frame-Options: DENY`、`Referrer-Policy: no-referrer`。
- **静态资源边界（S-01）**：任何静态服务只允许白名单目录（`apps/web`、`packages`），拒绝点文件路径（`.env`/`.data`/`.git` 等）；非资源路径 SPA 回退到 `index.html`。**绝不把仓库根/文件系统根暴露为静态根**——否则密钥与数据库文件可被直接下载（已实测复现并修复）。
- **来源 IP 信任（S-02）**：默认取 socket 地址；仅显式 `TRUST_PROXY=true`（可信反代之后）解析 `X-Forwarded-For`。所有进程内 Map/Set（限流计数、撤销黑名单、缓存）必须有容量上限 + TTL 惰性清理，防内存耗尽 DoS。
- **默认凭据 fail-closed（S-06）**：生产模式未配置 `AUTH_PASSWORD_HASH` 拒绝启动；开发默认密码只存在于非生产内存中。
- **会话撤销（S-04）**：令牌带 `jti`，登出即入 `core/auth/revocation` 黑名单；校验时防御性检查 `dur`/`sid`/`jti` 形态，拒绝畸形但签名有效的 payload。
- **设置 key 白名单（S-05）**：`app_settings` key 必须 `<domain>:<name>`（`assertValidKey`），畸形 key 一律 400；解密后的敏感项读取留审计日志。
- **日志脱敏（S-10）**：`ip`/`password`/`token`/`apiKey`/`secret` 等字段名自动输出 `[REDACTED]`。
- **已接受风险（ADR-0009）**：令牌存 Web Storage（以严格 CSP + jti 撤销缓解）与笔记/聊天内容明文存储（敏感字段仍走 AES-GCM）记录在案；出现多用户/合规审计需求时触发重估（Cookie 会话、字段级加密）。
- **CSRF**：由于鉴权走自定义头而非 Cookie 自动携带，天然不受传统 CSRF 攻击影响（跨站请求无法设置自定义头）。
- **SQL 注入**：§ 6.3 参数化 SQL 硬约束 + 静态检查。
- **敏感信息**：§ 6.3 字段级加密 + 环境变量存放密钥，`.env` 强制加入 `.gitignore`，仓库仅保留 `.env.example`。
- **禁用原生弹窗**：`window.alert/confirm/prompt` 一律禁止（无法主题化、阻塞主线程、不可测试），检查脚本一并扫描并拦截，统一使用 `shared/components/composed/{Dialog,ConfirmDialog,Toast}`。
- **依赖供应链**：Tier 0 依赖仅 `hono` 一项，显著降低供应链攻击面；`package.json` 中 `dependencies` 字段与本文档白名单强制保持一致，新增任何一项都需要 ADR。

## 11. 文档规范

`docs/` 下四类文档，命名与模板：

| 目录 | 命名规则 | 何时新增 |
|---|---|---|
| `decisions/` | `NNNN-kebab-case-title.md`（ADR 格式：背景/决策/后果） | 任何架构级取舍（新依赖、放弃某方案、跨模块例外机制启用等） |
| `bug/` | `YYYY-MM-DD-kebab-case-summary.md`（现象/定位过程/根因/修复/预防） | 排查耗时 > 30 分钟的疑难问题，重点记录"定位过程"供复用 |
| `deploy/` | `<platform>.md` | 平台部署方式或环境变量变更时更新 |
| `perf/` | `kebab-case-topic.md` | 触及 § 9 性能预算的变更 |

## 12. Git 提交规范

见 [`AGENTS.md` § 13](./AGENTS.md#13-git-提交规范细则) 获取完整示例，本节仅定义类型枚举与作用域约定：

- **type**：`feat|fix|refactor|perf|style|docs|test|build|ci|chore|revert`
- **scope**：模块 id（如 `notes`）或基础设施域（`core`|`shared`|`infra`|`docs`|`db`）
- **body（强制）**：逐文件列出改动，精确到方法/组件级别，格式见 AGENTS.md

## 13. 新增能力 Checklist

新增前端模块 / 后端模块 / 语言 / 部署平台的具体操作步骤见 [`AGENTS.md`](./AGENTS.md)（本文档只定义"是什么"，AGENTS.md 定义"怎么做"）。新增任何能力前，对照本文档以下红线逐条自检：

- **静态边界（§ 5.5、§ 10）**：不把仓库根当静态根，不新增任何"服务端静态文件"；客户端路由刷新/直达靠 SPA 回退。
- **鉴权（§ 6.4）**：新增接口默认过 `X-Auth-Password`；令牌统一 `core/auth/tokens` 签发（含 `jti`）；撤销走 `core/auth/revocation`；生产 fail-closed 无内置默认凭据。
- **来源 IP（§ 6.4）**：任何按 IP 判定只用注入的 `clientIp`，默认不信 `X-Forwarded-For`（仅 `TRUST_PROXY=true`）。
- **内存有界（§ 6.5）**：任何进程内 Map/Set（计数、黑名单、缓存）设容量上限 + TTL。
- **设置 KV（§ 6.3）**：`app_settings` key 必须 `<domain>:<name>`，敏感项登记加密清单。
- **日志（§ 6.6）**：敏感字段名自动脱敏；敏感数据只放 fields，不拼进 message。
- **数据与查询（§ 6.3、§ 6.5）**：SQL 参数化；敏感字段加密；游标分页；列表带 LIMIT；禁 N+1 与循环内 DB 调用；统计走 TTL 缓存。
- **前端渲染（§ 10）**：禁裸 `innerHTML`/`alert/confirm/prompt`；`bindSlice` 传选择器；写操作本地更新不整表重拉；同一视图内同一资源只发一次读请求（多组件复用 Promise）。
- **文档同步（§ 11）**：架构级取舍写 ADR；疑难 Bug 写 `docs/bug/`；性能超预算写 `docs/perf/`；默认密码/种子/环境变量语义变更同步 README 与 `docs/deploy/`（默认密码漂移先例）。

## 14. 附录

### ADR 索引

- **ADR-0001**：依赖策略与三层依赖模型（本文 § 2）
- **ADR-0002**：为何自研 Node HTTP 适配器而非 `@hono/node-server`（本文 § 6.2）
- **ADR-0003**：Turso 走 HTTP/Hrana 协议而非 `@libsql/client`（本文 § 6.3）
- **ADR-0004**：为何组件基类不使用 Shadow DOM（本文 § 5.3）
- **ADR-0005**：为何不使用打包器，直接发布原生 ESM（本文 § 2、§ 5.8）
- **ADR-0006（占位）**：鉴权模型的可扩展路径 —— 若未来需要从"单密码网关"升级为多用户账户体系，建议路径：新增 `accounts` 表（复用 § 6.3 加密规范存储凭据）、`X-Auth-Password` 语义收窄为"管理员紧急访问口令"，会话令牌 payload 增加 `userId` 字段，鉴权中间件保持接口不变（`core/adapters/db` 与 `core/crypto` 均可直接复用），前端 `core/api-client` 无需改动。

> 实际落地时，请在 `docs/decisions/` 下为每条 ADR 建立独立文件，本附录仅作索引与摘要。

### 术语表

| 术语 | 含义 |
|---|---|
| 模块 (Module) | 侧边栏一级菜单对应的前后端功能单元 |
| 子模块 (Sub-module) | 侧边栏二级菜单，隶属于某个模块 |
| Design Token | 用 CSS 变量表达的视觉基础单位（颜色/圆角/间距/字号） |
| 边界检查 (Boundary Check) | `scripts/check-module-boundaries.mjs` 对非法跨模块 import 的静态扫描 |
| Tier 0/1/2 依赖 | 见 § 2 三层依赖模型 |
