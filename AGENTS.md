# AGENTS.md

> 本文件面向**在这个仓库里实际写代码的人或 AI Agent**（Claude Code 等）。
> `ARCHITECTURE.md` 回答"为什么这样设计"，本文件回答"我现在要改一个东西，具体该怎么做、有哪些红线"。
> 两份文档冲突时，以 `ARCHITECTURE.md` 为准，并应在此提交一个 Issue/ADR 校正本文件。

---

## 目录

1. [黄金法则（先读这十三条）](#1-黄金法则先读这十三条)
2. [开始任何任务前的检查清单](#2-开始任何任务前的检查清单)
3. [目录速查](#3-目录速查)
4. [新增/修改前端模块的标准流程](#4-新增修改前端模块的标准流程)
5. [新增/修改后端模块的标准流程](#5-新增修改后端模块的标准流程)
6. [组件复用决策树](#6-组件复用决策树)
7. [样式编写规范](#7-样式编写规范)
8. [数据库变更流程](#8-数据库变更流程)
9. [鉴权/敏感数据处理红线](#9-鉴权敏感数据处理红线)
10. [日志埋点规范](#10-日志埋点规范)
11. [测试要求](#11-测试要求)
12. [文件行数与拆分规则](#12-文件行数与拆分规则)
13. [Git 提交规范细则](#13-git-提交规范细则)
14. [Code Review 自检清单](#14-code-review-自检清单)
15. [常见反模式清单](#15-常见反模式清单)
16. [何时需要写文档](#16-何时需要写文档)
17. [新增语言 / 新增部署平台](#17-新增语言--新增部署平台)

---

## 1. 黄金法则（先读这十三条）

1. **不装第三方运行时包**。唯一例外是 `hono`。拿不准某个能力是否有零依赖替代方案，先去 `ARCHITECTURE.md § 2` 查，没有就先写 ADR 提案，不要直接 `npm install`。
2. **模块之间禁止直接 `import`**。`modules/x` 只能 `import` 自己内部文件、`core/*`、`shared/*`，跨模块协作走事件总线 / Store 命名空间 / 各自后端 API（详见 § 4）。
3. **新增 UI 只能长在 Main 区域**。不允许脱离 `.app-shell__main` 渲染任何常驻 UI（浮层组件走 `shared/components/composed` 提供的挂载通道除外）。
4. **单文件不超过 500 行**，写着写着超了立刻按 § 12 拆分，不要"先写完再说"。
5. **颜色/圆角/间距/字号一律用 CSS 变量**，不写字面量。写之前先看 `tokens.css` 里有没有对应 token，没有再新增 token，而不是直接写死数值。
6. **SQL 一律参数化**，`sql` 字符串里绝不能出现变量拼接。
7. **敏感字段必须走加密工具**，不能直接 `INSERT` 明文（判断标准见 § 9）。
8. **禁止 `alert/confirm/prompt`**，用 `shared/components/composed/{Dialog,ConfirmDialog,Toast}`。
9. **每次改动都要打日志**，用统一 `logger`，禁止裸 `console.log`（调试完要么删掉要么升级为正式日志调用）。
10. **提交信息必须逐文件说明改动到方法/组件级别**，不允许"fix bug"这种空洞描述（§ 13 有完整模板）。
11. **静态服务只走白名单目录，绝不把仓库根当静态根**。静态文件只能来自 `apps/web` 与 `packages`，任何静态处理器必须拒绝点文件路径（`.env`/`.data`/`.git` 等）。新增前端路由是 History API **客户端路由**：**不需要也不允许**在服务端加对应文件，刷新/直达由静态服务器的 SPA 回退（返回 `index.html`）兜底，否则深链接 404。
12. **任何"按 IP"判定（限流/计数/锁定）只能用 core 注入的 `clientIp`**：默认取 socket 地址，仅当显式 `TRUST_PROXY=true`（位于可信反代之后）才解析 `X-Forwarded-For`。禁止在模块里自己读该头——客户端可任意伪造，绕过按 IP 防护。
13. **任何进程内 Map/Set（失败计数、撤销黑名单、缓存等）必须内存有界**：设容量上限 + 条目 TTL/惰性清理，防止被无限增长耗尽内存（DoS）。

## 2. 开始任何任务前的检查清单

- [ ] 这个改动属于哪个模块？如果涉及两个模块，先确认协作方式是否符合 § 4 的三条合法通道，而不是图省事直接互相 import。
- [ ] `shared/` 里有没有已经能用的组件/工具函数？先搜索再动手写，避免重复造轮子（需求 3 的核心诉求）。
- [ ] 涉及新增/修改 CSS 吗？组件类进 `@layer components`（或模块 styles.css 非 layer），reset/工具类才进 `@layer old`，层序红线见 § 7。
- [ ] 涉及新表/新字段吗？先看 § 8 的命名与加密判断标准。
- [ ] 涉及登录态或密码/密钥吗？先看 § 9 红线。
- [ ] 涉及文案渲染/语言切换吗？持有文案结果的视图需订阅 `i18n:locale-changed` 重建（§ 4 第 10 条）。
- [ ] 涉及静态文件服务 / 按 IP 判定 / 进程内计数缓存吗？对照黄金法则 11~13 条。
- [ ] 新增 `app_settings` 敏感 key 吗？必须同步登记到 `ENCRYPTED_SETTING_KEYS` 并保持 `<domain>:<name>` 格式。
- [ ] 预计新文件会不会超过 300 行？如果预计会超 500 行，动手前先规划拆分方式（见 § 12），不要写到超限再回头拆。
- [ ] 这个改动是否是一次架构级取舍（新依赖、新的跨模块例外、放弃某方案）？是的话先写 ADR 草稿，不要代码和文档分开两次提交。

## 3. 目录速查

| 我要做的事 | 去这里 |
|---|---|
| 新增一个侧边栏一级菜单功能 | `apps/web/src/modules/<new>/` + `apps/server/src/modules/<new>/`，见 § 4、§ 5 |
| 新增一个可复用 UI 组件 | `apps/web/src/shared/components/{primitives|composed|layout}/`，见 § 6 |
| 新增一个通用工具函数 | `apps/web/src/shared/utils/`（前端）或后端等价目录 |
| 新增/修改数据库表 | `apps/server/src/modules/<id>/schema.sql` + `just db:new-migration <name>`，见 § 8 |
| 新增一条日志 | `core/logger` 的 `createLogger()`，见 § 10 |
| 新增一种语言 | 见 § 17 |
| 新增一个部署平台 | 见 § 17 |
| 记录一次架构决策 | `docs/decisions/NNNN-title.md` |
| 记录一次疑难 Bug 排查 | `docs/bug/YYYY-MM-DD-summary.md` |

## 4. 新增/修改前端模块的标准流程

1. 在 `packages/contracts/module-ids.js` 新增模块 id 常量（前后端唯一真源）。
2. 创建 `apps/web/src/modules/<id>/`，至少包含：`module.config.js`（菜单/路由/权限清单）、`index.js`（`mount()`/`unmount()`）、`locales/{zh-CN,zh-TW,en}.json`。`children[].path` 即 History API 客户端路由（支持 `:param`），**不要**在服务器/静态配置里为它建文件——刷新/直达由 SPA 回退处理（黄金法则 11）。
3. 子菜单对应 `views/<sub-id>/`，每个子模块自成一个视图目录，**子模块之间同样不能互相 import**，共享逻辑经由本模块的 `state.js`/`api.js`。
4. 模块所有对外数据请求必须经过本模块的 `api.js`，`api.js` 内部调用 `core/api-client`，**不允许模块文件里出现裸 `fetch(`**。
5. 模块私有组件放 `modules/<id>/components/`；如果这个组件与业务无关、别的模块很可能也要用，直接放到 `shared/components/`，不要先放模块私有"以后再说"——按 § 6 决策树立刻判断。
6. 如果本模块确实需要读取另一个模块的数据用于展示（如 Dashboard 需要 Notes 的统计数），**优先方案**是新增/调用后端聚合接口；只有明确理由（如强实时性、避免多一次网络往返）才使用 `public-api.js` 例外机制，且必须同步写一条 ADR。
7. 在开发过程中随时用 `just lint` 校验模块边界，不要等到提交前才发现违规。
8. 完成后运行 `just test-unit`，为 `state.js`、纯函数逻辑补充单元测试。
9. **视图性能红线（新增任何视图前对照）**：
   - `bindSlice` 必须传选择器（只订阅渲染字段），禁止整切片订阅导致无关字段变更触发整树重建；
   - 写操作后用响应数据本地更新视图（如 chat `sendMessage` 直接追加返回的消息），禁止再整表重拉；
   - 长列表/长会话必须分页或虚拟滚动，禁止一次性渲染全部节点；
   - GET 已由 `core/api-client` 自动 SWR 缓存并按集合前缀失效，除非强实时性否则不要 `cache: false`；
   - 同一视图/挂载路径对同一资源的读请求只发一次：多组件共用结果时复用同一个 Promise（编辑页重复 `getNote` 先例），禁止重复发起相同 GET。
10. **i18n 文案契约**：视图/布局若持有渲染后的文案（菜单标签、标题等），必须订阅 `i18n:locale-changed` 事件并重建（layout 侧边栏/顶栏先例）；最稳妥是文案一律经 `t()` 惰性求值，不缓存翻译结果。切换语言由 `core/i18n` 统一广播，模块不要自己监听 storage 或自行刷新。

## 5. 新增/修改后端模块的标准流程

1. 创建 `apps/server/src/modules/<id>/`：`routes.js`（Hono 子应用，只做参数校验+调用 service）、`service.js`（业务逻辑）、`repository.js`（唯一可调用 `core/adapters/db` 的文件）、`schema.sql`。
2. `routes.js` 中不写 SQL、不直接操作加密工具，这些必须下沉到 `service.js`/`repository.js`。
3. 在 `apps/server/src/app.js` 的模块注册表中挂载新路由（这是**唯一**允许"框架代码认识具体模块"的地方，其余任何 core 文件都不应该 `import` 某个具体模块）。
4. 新表按 § 8 命名规范写入 `schema.sql`，运行 `just db:new-migration <name>` 生成正式迁移文件。
5. 涉及敏感字段，先查 § 9 判断是否需要加密，写入前调用 `encryptFields()`，读出后调用 `decryptFields()`，不要在 `service.js` 里手写零散的加解密调用。
6. 为 `routes.js` 补充集成测试（用 Hono `app.request()`，不需要真实起服务器），为 `service.js` 补充单元测试。
7. 如果本模块需要被其他模块调用，新增 `public-api.js` 并写清楚它导出的每个函数的输入输出契约（JSDoc），其余文件保持模块私有。
8. 新增任何"按 IP"逻辑（限流/计数）必须用注入的 `clientIp`（黄金法则 12）；任何进程内计数/黑名单必须设容量上限 + TTL（黄金法则 13）。

## 6. 组件复用决策树

```text
这个 UI 片段 / 交互模式，之前在别的模块出现过吗？
│
├─ 是 → 直接下沉到 shared/components/，删除重复实现，两处都改为引用它
│
└─ 否，但它明显与"notes 是什么"这种具体业务语义无关（比如又是一个弹窗/又是一个分段控件）
   │
   ├─ 是 → 直接放进 shared/components/{primitives|composed|layout}/，
   │        即使现在只有一个模块用，因为它下一次被复用的概率很高
   │
   └─ 否（强业务语义，比如"笔记卡片"） → 放模块私有 modules/<id>/components/
```

判断组件应归入 `primitives` 还是 `composed`：**是否依赖别的 shared 组件**。不依赖任何其它组件的最小单元 → `primitives`；组合了至少一个 primitive 才能工作 → `composed`。

## 7. 样式编写规范

| ❌ 不要这样 | ✅ 应该这样 |
|---|---|
| `border-radius: 8px;` | `border-radius: var(--radius);` |
| `color: #18181b;` | `color: hsl(var(--color-foreground));` |
| `padding: 16px 24px;` | `padding: var(--space-4) var(--space-6);` |
| `margin-bottom: 40px;`（为了"看起来干净"堆大量空白） | 用字号层级（`--font-size-lg`/`--font-size-sm`）和图标区分信息层次，间距控制在 `--space-3`~`--space-6` |
| 手写一个新的深色模式判断逻辑 | 复用 `core/theme` 提供的能力，新组件只需响应 `data-theme` 属性变化 |
| 全局媒体查询判断组件内部布局 | 优先用 `@container` 让组件响应自己容器的宽度，而不是整个视口宽度 |

新增 design token 前，先确认 `tokens.css` 里真的没有语义相近的变量；新增后必须同时在浅色 `:root` 和 `[data-theme='dark']` 两处补全取值，遗漏任一处会被 `just lint` 的样式检查脚本拦截（脚本会比对两个作用域下的变量名集合是否一致）。

**CSS 层叠（@layer）红线**（层序 `old → properties → theme → base → components → utilities`，详见 `ARCHITECTURE.md § 5.3`）：

- **新增组件/模块私有类（按钮、弹窗、搜索框、表格行等）→ 包进 `@layer components`，或模块 `styles.css` 直接非 layer；严禁放进 `@layer old`。** 层序优先于特异性：`@layer base` 的 element reset（`input{font:inherit}`、`*,:before,:after{padding:0}`、`button{background-color:#0000;border-radius:0}`）会按层序清空 old 里再具体的组件类——实测搜索框 padding/边框/字号被清、图标与文字重叠、全站按钮背景消失。只有 reset / design token / 旧工具类才属于 `@layer old`（tokens/base/utilities.css）。
- **`shared/styles/layer-order.css` 是层序锚点，必须最先加载；注释中禁止出现字面 `*/` 序列**（引用路径用 `modules/<module>/styles.css` 写法）——否则会提前闭合块注释、吞掉文件末尾的 `@layer old;`，old 层退化为最高优先级（全站样式事故）。改动后必须验证 `document.querySelector('link[href*=layer-order]').sheet.cssRules.length > 0`。
- **`base.css` 里的 `#root{height:100%}` 不可删**：app.css 只给参考项目的 `#app` 设了高度，删掉会让 shell 内部滚动失效、分页等底部内容溢出视口（下拉菜单被裁切）。
- **reset 禁止给正文元素写显式 `color`，颜色交给继承**：base.css 里曾有过 `p{color:var(--color-foreground)}`（`h1..h4` 同款）——它是通用 `p`/`h` 元素选择器，即便在 `@layer old` 也会波及全站所有正文元素、切断容器继承。一旦 `<p>` 位于深色/非默认背景容器内，文字被强制回退成 `--foreground` 深色，与深色容器背景同色不可见（chats 用户气泡曾因此深底黑字）。`body` 已设默认前景色，裸正文元素靠继承天然有色，故 reset **只做结构性清零，严禁给 `p/h1..h4/li` 写显式 `color`**；颜色归 `body`/容器语义规则（详见 `docs/bug/2026-08-26-base-reset-p-foreground-traps-text-in-dark-containers.md`）。
- **弹层（下拉/飞出面板/tooltip）严禁挂在带 `overflow:hidden/auto/scroll` 或 `contain` 的祖先内**：绝对定位弹层会被该祖先**静默裁剪**，而 `getBoundingClientRect` 仍报真实尺寸、完全察觉不到（rect 会撒谎）。凡弹层定位链上存在滚动/裁剪容器（卡片、下拉菜单、表格卡等），一律 **`position:fixed` + JS 按触发器坐标定位**，并做视口防溢出（水平越界翻侧、垂直越界上移贴合视口、`z-index` 抬高）；排查「弹层被遮挡」先量 rect 再用 `elementFromPoint` 探测边界外像素归属（LLM 卡片下拉、头像菜单飞出面板两次踩坑，详见 `docs/bug/2026-08-26-overflow-clips-absolutely-positioned-popovers.md`）。
- 诊断手法：遍历 CSSOM 判嵌套用 `r.cssRules && r.cssRules.length`（`CSSStyleRule` 也有空的 `cssRules`，只判 truthy 会永远读不到规则）；怀疑层序时用成对注入探针（`@layer a{...}` vs `@layer b{...}` + 一个 div）实测谁胜出，不要只靠代码推断。写选择器覆盖“自身带目标类”的元素前，用 `parentElement === target` 确认 DOM 层结构（如气泡类同时是 `chat-md`、文字是直接子级），隔层多写一个祖先选择器会永远不命中、连 `!important` 也不生效。

## 8. 数据库变更流程

1. 判断表归属：全局配置 → 写入 `app_settings`（key 必须 `<domain>:<name>` 且通过 `assertValidKey`，敏感项必须同步登记 `ENCRYPTED_SETTING_KEYS`）；业务数据 → 新表，命名为 `[module]_[entity]`。
2. 判断是否需要加密：只要字段属于下表任一类别，**必须**加密：

   | 类别 | 示例字段 |
   |---|---|
   | 用户身份信息 | 邮箱、姓名、性别、年龄、地址、电话、用户名 |
   | 凭据类 | 密码（存哈希而非加密，见下方说明）、大模型 API Key、第三方服务 Token、数据库账号密码 |

   > 密码类字段用**单向哈希**（不可逆），API Key/Token 等**需要被读回原文使用**的字段用 § 6.3 的 AES-GCM **对称加密**（可逆）。两者都不能明文入库，但实现方式不同，写代码前先分清楚是哪一种。

3. 在 `apps/server/src/modules/<id>/schema.sql` 追加表结构（如果是全新模块）或字段变更。
4. 运行 `just db:new-migration <name>`，检查生成的迁移文件编号与内容。
5. `repository.js` 中所有 SQL 使用 `?` 占位符 + `params` 数组，**运行 `just lint` 确认没有触发字符串拼接检查**。
6. 涉及高频读取路径，评估是否需要走 § 6.5 的进程内缓存，并在迁移注释中说明新增索引对应的查询场景。
7. 分页接口一律使用游标分页，不使用 `OFFSET`。
8. **查询性能红线（新增任何查询前对照，详见 ARCHITECTURE.md § 6.5）**：
   - 列表必须带 `LIMIT`（游标分页），禁止无界全表；
   - 列表附带"计数/最新一条"等聚合字段时，对本页数据做批量查询（窗口函数 / 固定块 IN），禁止每行相关子查询（N+1）；
   - 批量 IN 用固定块大小 + 空串填充（见 notes 仓库 `queryInChunks`，50 个/块），保证 SQL 形状恒定、命中 prepared statement 缓存；
   - 批量写用单条多行 INSERT，禁止循环内逐条 `db.run`；
   - 404 判断用 DELETE/UPDATE 的 `changes` 计数，禁止"先读后写"；
   - 游标/排序键必须建复合索引（如 `(created_at, id)`）并在迁移注释说明命中场景。
9. 统计/聚合类接口（全表 COUNT 等）必须接入 `core/cache` 的 TTL 缓存（如 dashboard 5s 先例），禁止每次请求都重算 O(n) 聚合。

## 9. 鉴权/敏感数据处理红线

- 会话令牌只能通过 `core/api-client`（前端）/`core/adapters/auth`（后端）读写，不要在业务模块代码里直接操作 `localStorage`/`sessionStorage` 里的 token 字段。
- 任何新增的对外接口，默认必须经过 `X-Auth-Password` 中间件校验；新增"公开接口"（无需鉴权）必须在 PR 描述与提交正文中显式说明原因。
- **客户端 IP 一律取 core 注入的 `clientIp`**（默认 socket 地址，仅 `TRUST_PROXY=true` 时解析 `X-Forwarded-For`）；禁止在模块里自读 `X-Forwarded-For` 作为来源（可被伪造绕过按 IP 锁定）。
- **生产模式（`NODE_ENV=production` 或 cloudflare/vercel/deno 平台）禁止任何内置默认密码/密钥**：`AUTH_PASSWORD_HASH` 未配置必须拒绝启动（fail-closed），杜绝默认凭据上生产。
- 会话令牌统一由 `core/auth/tokens` 签发/校验（payload 含 `jti`）；登出/吊销必须走 `core/auth/revocation` 黑名单，禁止自造令牌格式或绕过撤销。
- 任何进程内计数/黑名单 Map（失败次数、撤销 jti 等）必须设容量上限 + TTL 清理，防止内存耗尽 DoS。
- 打印日志时，**严禁把密码、token、API Key、加密密钥输出到日志**，哪怕是 `debug` 级别。`logger` 会对 `ip`/`password`/`token`/`apiKey`/`secret` 等字段名自动脱敏为 `[REDACTED]`；敏感数据只放 fields，不要拼进 message 字符串。
- 不要自己实现新的加解密逻辑，统一调用 `core/crypto` 暴露的 `encryptField`/`decryptField`/`encryptFields`/`decryptFields`。

## 10. 日志埋点规范

| 场景 | 级别 | 示例 |
|---|---|---|
| 正常业务事件完成 | `info` | `log.info('note created', { noteId, traceId })` |
| 可自愈的异常（重试后成功、限流触发） | `warn` | `log.warn('rate limit hit, retrying', { attempt, traceId })` |
| 请求处理失败但进程存活 | `error` | `log.error('failed to persist note', err, { noteId, traceId })` |
| 进程即将不可用（启动失败、DB 连不上） | `fatal` | `log.fatal('failed to init db adapter', err)` |
| 开发期临时排查 | `debug`/`trace` | 提交前检查是否需要保留，多数情况下应删除或降级 |

- 使用 `createLogger({ app, module })` 创建，**不要每次手写前缀字符串**，文件/函数/行号由 logger 内部通过调用栈自动解析。
- 涉及跨前后端的一次交互，务必透传 `traceId`（前端从 `core/api-client` 拿，后端从请求头拿），日志里带上它。
- 禁止 `console.log`：调试用的临时输出提交前必须清理，正式日志一律走 `logger`。

## 11. 测试要求

| 改动类型 | 最低测试要求 |
|---|---|
| 新增/修改 `shared/utils` 纯函数 | 单元测试覆盖主要分支 |
| 新增/修改 `service.js` 业务逻辑 | 单元测试（mock repository） |
| 新增/修改 `routes.js` | 集成测试，覆盖成功与至少一种失败路径（400/401/404） |
| 新增/修改数据库查询 | 集成测试验证参数化 SQL 行为正确，必要时补充索引命中说明 |
| 修改登录/鉴权流程、深色模式切换等关键路径 | 补充或更新 E2E 用例 |
| 纯文档改动 | 无需测试 |

提交前本地至少跑：`just lint && just test-unit && just test-integration`。触及鉴权、数据库迁移、部署配置的改动，额外跑一次 `just test-e2e`。

## 12. 文件行数与拆分规则

单文件硬性上限 **500 行**（含注释与空行）。接近 400 行时就应该规划拆分，具体按以下维度选择拆分方式：

| 文件类型 | 拆分维度 |
|---|---|
| `routes.js` 过大 | 按子资源拆分为 `routes.<sub-resource>.js`，在主 `routes.js` 里聚合挂载 |
| `service.js` 过大 | 按业务用例拆分为多个 `<use-case>.service.js`，或抽出纯函数到本模块的 `helpers.js` |
| `repository.js` 过大 | 按实体拆分（`notes.repository.js` / `notes-tags.repository.js`） |
| 前端某个 `view` 组件过大 | 拆分子组件到同目录 `components/` 子文件夹，主文件只保留组合逻辑 |
| `tokens.css`/`utilities.css` 过大 | 按 token 类别拆分为 `tokens.color.css`、`tokens.spacing.css` 等，通过 `@import` 聚合（仅限样式文件允许 `@import` 聚合，JS 一律用显式模块 import） |

拆分后各文件职责必须单一、可独立描述（如果一句话说不清这个文件是干什么的，说明还需要再拆）。

## 13. Git 提交规范细则

基于 [Conventional Commits](https://www.conventionalcommits.org/)，格式：

```text
<type>(<scope>): <subject>

<body：逐文件说明改动，精确到方法/组件级别>

<footer：BREAKING CHANGE / Closes #xxx，可选>
```

- **type**：`feat|fix|refactor|perf|style|docs|test|build|ci|chore|revert`
- **scope**：模块 id（`notes`）或基础设施域（`core`|`shared`|`infra`|`docs`|`db`）
- **subject**：动词开头、祈使句、不超过 50 字符、不加句号
- **body**：**强制**，每个改动文件一行，说明改了什么方法/组件、为什么改；不允许"修复一些问题"这类空泛描述

**完整示例**：

```text
feat(notes): 支持笔记按标签游标分页

- apps/server/src/modules/notes/repository.js: 新增 `listNotesByTag(tagId, cursor, limit)`，
  使用 `created_at` 游标分页替代原 `listAllByTag` 的 OFFSET 分页，避免大数据量下的全表扫描。
- apps/server/src/modules/notes/routes.js: `GET /api/notes` 新增查询参数 `cursor`，
  移除已废弃的 `page` 参数处理分支。
- apps/server/src/modules/notes/service.js: `getNotes()` 适配新的游标分页返回结构
  `{ items, nextCursor }`。
- apps/web/src/modules/notes/api.js: `fetchNotes()` 更新请求参数与响应类型解析。
- apps/web/src/modules/notes/views/notes-list/notes-list-view.js: 列表滚动到底部时
  调用 `loadMore()`，接入新的 `nextCursor` 字段实现无限滚动。
- db/migrations/0012_notes_cursor_index.sql: 新增复合索引
  `idx_notes_data_tag_created_at (tag_id, created_at)` 支撑游标查询。
- docs/perf/notes-pagination.md: 记录从 OFFSET 分页切换到游标分页的性能对比数据。

Closes #128
```

- 一次提交只做一件逻辑上完整的事，**不要把多个模块的无关改动混在一个提交里**（呼应模块解耦哲学：连提交历史也应该是解耦的）。
- Pre-commit hook（原生 git hook，非 husky）自动跑 `just lint` 与受影响范围的单元测试，失败则阻止提交。

## 14. Code Review 自检清单

- [ ] 有没有引入新的 `dependencies`？如果有，是否在白名单内 / 是否附带 ADR？
- [ ] 有没有出现跨模块 `import`？`just lint` 是否已通过？
- [ ] 有没有硬编码的颜色/圆角/间距/字号字面量？
- [ ] SQL 是否全部参数化？敏感字段是否已加密？
- [ ] 是否有裸 `fetch`、裸 `console.log`、`alert/confirm/prompt`？
- [ ] 静态服务是否只暴露白名单目录、拒绝点文件、SPA 路由有回退？（黄金法则 11）
- [ ] "按 IP"判定是否走 core `clientIp`（未直接信任 `X-Forwarded-For`）？（黄金法则 12）
- [ ] 进程内 Map/Set 是否有容量上限与 TTL？（黄金法则 13）
- [ ] 生产是否 fail-closed（无内置默认密码/密钥）？令牌撤销、设置 key 白名单是否覆盖？
- [ ] 新文件是否有超过 500 行的风险？
- [ ] 是否补充了对应层级的测试？
- [ ] 提交信息是否逐文件说明到方法/组件级别？
- [ ] 是否违反查询性能红线（每行相关子查询 / 无 LIMIT / 缺索引 / 先读后写 / 循环内 DB 调用）？
- [ ] 新视图 `bindSlice` 是否传选择器？写操作后是否本地更新而非整表重拉？
- [ ] 视图挂载路径是否对同一资源发起重复读请求？是否残留无调用方的导出/错误码/死状态字段、与实际断言不符的测试名？
- [ ] 改过默认值/种子/环境变量语义后，README 与 docs/deploy 是否同步？（默认密码漂移先例）
- [ ] 是否触及性能预算（§ 9 of ARCHITECTURE.md）？如是，是否补充了 `docs/perf/` 记录？
- [ ] 是否是一次架构级取舍？如是，是否补充了 ADR？

## 15. 常见反模式清单

| ❌ 反模式 | ✅ 正确做法 |
|---|---|
| `import { NoteCard } from '../../notes/components/note-card.js'`（在 `chat` 模块里） | 通过后端聚合接口获取数据，或把 `NoteCard` 抽象为与业务无关的 `shared/components/composed/Card` |
| `store.notes.items = [...]`（写在 `modules/chat/*` 里） | 只操作 `store.chat.*`，需要笔记数据经由后端聚合接口 |
| `` db.query(`SELECT * FROM notes_data WHERE id = ${id}`) `` | `db.query('SELECT * FROM notes_data WHERE id = ?', [id])` |
| `localStorage.setItem('apiKey', rawKey)` | 敏感值只应存在服务端加密存储，前端最多持有短期会话令牌 |
| `if (confirm('确定删除吗？'))` | `await confirmDialog.show({ title: '确定删除吗？' })` |
| `console.log('debug here', data)` 留在提交里 | 删除，或改为 `log.debug('...', data)` 并评估是否真的需要保留 |
| 组件里写 `padding: 12px 20px;` | `padding: var(--space-3) var(--space-5);` |
| 一个 `notes.service.js` 写到 650 行还在加功能 | 提前按 § 12 拆分为多个 use-case 文件 |
| 会话列表每行 3 个相关子查询取计数/最新消息（N+1） | 窗口函数 `ROW_NUMBER() OVER (PARTITION BY ...)` 或对本页数据批量 IN |
| 循环内逐条 `INSERT` 写关联表 | 单条多行 INSERT |
| 删除/更新前先 `SELECT` 判断存在 | 用 DELETE/UPDATE 的 `changes` 计数判断 404 |
| 动态长度 IN 生成不定 SQL | 固定块大小 + 空串填充，SQL 形状恒定命中语句缓存 |
| `bindSlice` 整切片订阅 / 写后整表重拉 | 选择器订阅渲染字段 + 用响应数据本地更新 |
| 把仓库根目录当静态根（`/.env`、`/.data/app.db` 可被直接下载） | 静态服务只暴露 `apps/web`/`packages` 白名单 + 拒绝点文件 + SPA 回退（黄金法则 11） |
| 直接读 `X-Forwarded-For` 当来源 IP | 用 core `clientIp`（默认 socket；`TRUST_PROXY=true` 才解析 XFF，黄金法则 12） |
| 无上限的 Map 记失败次数/黑名单 | 设容量上限 + TTL 惰性清理（黄金法则 13） |
| 生产漏配密码哈希时用内置默认密码 | 生产模式未配置即拒绝启动（fail-closed，见 § 9） |
| 设置 key 任意字符串直接读写 | 必须 `<domain>:<name>`（`assertValidKey`）+ 敏感项登记加密清单 |
| PR 描述"优化了一些代码" | 逐文件列出改动，见 § 13 示例 |
| README 写"默认密码 admin"而代码实际是 `admin123` | 修改默认密码/种子/环境变量语义时同步 README 与 docs/deploy |
| 编辑页挂载时对同一 `getNote` 发两次请求 | 同一视图内同一资源只发一次读请求，多组件复用同一 Promise |
| 模块文案渲染后缓存字符串，切语言不更新 | 订阅 `i18n:locale-changed` 重建，或保证文案一律走 `t()` 惰性求值 |
| 留下无调用方的导出/错误码/死状态字段、误导性测试名 | 无引用即删（死代码），测试名如实描述断言内容 |

## 16. 何时需要写文档

| 触发条件 | 写在哪 |
|---|---|
| 引入新依赖、放弃某个技术方案、启用 `public-api.js` 跨模块例外 | `docs/decisions/NNNN-title.md`（ADR：背景/决策/后果） |
| 排查耗时超过 30 分钟的问题 | `docs/bug/YYYY-MM-DD-summary.md`（现象/定位过程/根因/修复/预防），**重点写定位过程**，这是最有复用价值的部分 |
| 新增/修改部署方式、环境变量 | `docs/deploy/<platform>.md` |
| 改动影响 § 9 性能预算的指标 | `docs/perf/<topic>.md` |
| 修改默认密码/种子行为/环境变量语义 | 同步更新 `README.md` 与 `docs/deploy/<platform>.md`（文档与代码同生命周期） |

## 17. 新增语言 / 新增部署平台

**新增语言**：

1. 在 `apps/web/src/core/i18n/locales/` 与每个 `modules/*/locales/` 下新增对应语言 JSON 文件（键与现有语言完全一致，不允许缺键）。
2. 语言选择器（`settings` 模块）的选项列表新增一项。
3. 日期/数字格式化无需改动（原生 `Intl` 自动按 locale 处理）。
4. 补充 `just lint` 的 i18n 完整性检查（可扩展 `scripts/check-module-boundaries.mjs` 或新增 `scripts/check-i18n-keys.mjs`，校验各语言文件键集合一致）。

**新增部署平台**：

1. 在 `apps/server/src/entry.<platform>.js` 新增薄适配层，职责仅限"把平台请求对象转成标准 `Request`，把平台环境变量/绑定注入上下文"，不写业务逻辑。
2. 如该平台有自己的数据库最佳实践（例如某平台原生支持某种存储），评估是否需要新增 `core/adapters/db` 的第四种 Adapter，并更新 `ARCHITECTURE.md § 6.3` 的自动选择逻辑表。
3. 在 `justfile` 新增 `deploy-<platform>` recipe，在 `.github/workflows/` 新增对应部署工作流。
4. 补充 `docs/deploy/<platform>.md`，更新 `README.md` 的部署矩阵表。
5. 更新 `ARCHITECTURE.md § 8.1` 平台矩阵表。
