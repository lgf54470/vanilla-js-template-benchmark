# Bug 记录：严格 CSP 拦截内联 CSS 变量导致布局塌缩

- 日期：2026-08-25
- 现象：移植设计系统后整页布局错乱——侧边栏宽度塌成 0。控制台刷屏：
  `Applying inline style violates the following Content Security Policy directive 'style-src 'self''`。
- 定位过程：
  1. 先看页面报错：CSP 拦截的是 `style` 属性（`element.style.setProperty(...)`），不是 `<style>` 标签；
  2. 列出运行期会写内联样式的调用点：`applySettings` 写 `--radius`/`--font-*`/`--sidebar-width`，
     PREPAINT 写主题色变量，`toggleDropdown` 写定位，拖拽调宽写 `--sidebar-width`——
     设计系统的运行模型**本质依赖内联 CSS 变量**（参考项目同样如此）；
  3. 查安全基线：CSP 的核心诉求是 `script-src 'self'`（防令牌窃取 XSS），`style-src` 严格化收益有限。
- 根因：`style-src 'self'` 禁止一切内联样式（含 `style=""` 属性），而设计系统（shadcn 风格）
  的宽度/圆角/字体/下拉定位都通过运行时 `style.setProperty` 驱动，被整体拦截 → `--sidebar-width`
  保持未定义 → 布局塌缩。
- 修复：
  - 仅放宽 `style-src 'self' 'unsafe-inline'`（5 处：static-server + vercel/deno/cloudflare/node 部署文档）；
  - **`script-src 'self'` 保持严格不变**（令牌防窃取主防线）；
  - 按 AGENTS.md 补 ADR `docs/decisions/0011-style-src-unsafe-inline-for-design-system.md`，
    并在 `docs/security/audit-2026-08-25.md` 登记豁免理由。
- 预防：
  - 部署配置的 CSP 改动先查运行期是否依赖内联样式（PREPAINT/主题变量/拖拽）；
  - 放宽任何 CSP 指令必须同步 ADR + 审计文档（AGENTS.md § 16）。
