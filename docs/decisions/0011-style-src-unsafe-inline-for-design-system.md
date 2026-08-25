# ADR-0011：style-src 放宽 `'unsafe-inline'`（html-template 设计系统运行时 CSS 变量）

- **日期**：2026-08-25
- **状态**：已接受（附约束，script-src 维持严格）
- **关联**：`docs/security/audit-2026-08-25.md` S-03 / S-08；ADR-0009

## 背景

移植 html-template 设计系统（ADR-0009 中提到的 vendored app.css/patch.css）后，
新 Shell 依赖**运行时内联 CSS 变量**完成外观控制：

- `theme-init.js` PREPAINT 首帧脚本：设置 `--sidebar-width`、`--radius`、
  `--font-sans-base` / `--font-heading-base`，防止 FOUC；
- 拖拽调宽（`interactions.js`）：把 `--sidebar-width` 写到 wrapper；
- 主题设置面板：半径/字体/菜单外观等通过 `--radius`、`--font-*` 变量实时切换；
- 下拉菜单定位（`app-shell.js`）：用 `menu.style.top/bottom` 做朝向翻转。

这些 CSS 变量写的是**值**（长度/字体栈），不是任意样式注入。但严格 CSP
（`style-src 'self'`）会拦截一切 `element.style.*` 写入（Chrome 报
`Applying inline style violates...`），导致：侧边栏 `--sidebar-width` 未定义 → 宽度塌缩
（布局完全错乱）、圆角/字体选择器失效、下拉定位失效。

参考项目（html-template）是纯静态模板，本身无 CSP，所有外观切换都靠内联 CSS 变量；
要 100% 复刻其交互（拖拽调宽、PREPAINT、实时圆角/字体切换），内联 CSS 变量是
设计内建机制，无法在 `style-src 'self'` 下运行。

## 决策

将 CSP 中 `style-src 'self'` 放宽为 `style-src 'self' 'unsafe-inline'`，
**其余指令（尤其 `script-src 'self'`）保持不变**。同步更新
`scripts/static-server.mjs` 的 `STRICT_CSP` 与全部平台部署文档（vercel.json /
Pages `_headers` / deno.md / node.md）。

保留的约束：

1. **`script-src 'self'` 维持严格**：禁止内联脚本、禁止 `eval`。这是令牌防窃取的
   主防线（ADR-0009 S-08），不因本次放宽而松动。`theme-init.js` 仍是独立文件引入，
   不退回内联 `<script>`。
2. 内联样式仅用于**设计系统 CSS 变量与组件定位**，禁止把用户可控内容拼进
   `style` 属性（前端渲染仍走 `textContent`/转义，无注入面）。
3. 样式层不引入用户数据（`--sidebar-width` 数值经白名单钳制 160~480px）。

## 后果

- **收益**：html-template 设计系统的外观/布局能力（拖拽调宽、PREPAINT 防闪烁、
  半径/字体/菜单外观实时切换、下拉朝向）在严格 CSP 下完整可用，与参考项目 100% 对齐。
- **代价**：`style-src` 允许内联样式，理论上存在“CSS 注入”侧信道（属性值提取、
  点击劫持样式化）风险。但：`script-src 'self'` 仍封死脚本执行，无法借 CSS 直接
  窃取令牌；前端无任何把用户输入写入 `style` 属性的代码路径；相比令牌被 XSS
  窃取（S-08 主威胁）的风险模型，这是可接受的、常见于 Tailwind/utility-CSS 应用的取舍。
- **回退条件**：若未来把会话迁移到 HttpOnly Cookie（ADR-0009 触发条件），或设计系统
  改为 data-attribute 驱动变量（可枚举的半径/字体），可将 `style-src` 收回 `'self'`。
