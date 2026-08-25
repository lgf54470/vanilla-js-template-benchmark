# ADR-0012：vendored Chart.js v4.4.7（100% 复刻参考项目 Dashboard 图表）

- **日期**：2026-08-26
- **状态**：已接受
- **关联**：`apps/web/index.html`、`apps/web/public/vendor/chart.umd.js`、ADR-0011（style-src 放宽）

## 背景

参考项目（html-template）的 Dashboard 页含 Chart.js 柱状图 / 面积图，图表库以
单文件 UMD 构建（`js/lib/chart.umd.js`，Chart.js v4.4.7）随入口同步加载。
按用户 100% 复刻移植要求，Dashboard 页必须原样呈现这些图表。

AGENTS.md 黄金法则 1 规定"不装第三方运行时包"（唯一例外 hono）。Chart.js 属于
第三方运行时库，但参考项目本身以 **vendored 单文件**方式携带（非包管理器依赖），
与已落地的设计系统（app.css/patch.css）、字体、lucide 图标数据同属"构建产物移植"，
不引入 `npm install`、不改变零依赖打包链路。

## 决策

- 将参考项目的 `js/lib/chart.umd.js` 原样拷贝到 `apps/web/public/vendor/chart.umd.js`
  （205KB，版本 v4.4.7），在 `index.html` 中以 `<script src>` 同步加载（早于模块脚本）；
- 图表组件只通过全局 `window.Chart` 使用，配色/字体实时读取设计系统 CSS 变量，
  主题变化后经 `app:themechange` 重建（与参考项目一致）；
- 静态服务白名单：`apps/web` 目录本身即白名单根，`/apps/web/public/vendor/` 同源可访问，
  CSP `script-src 'self'` 允许（无需新增豁免）。

## 后果

- 正面：Dashboard 图表与参考项目像素级一致；不改变零依赖/多平台部署模型
  （Turso/SQLite/D1 适配器不受影响）；升级 Chart.js 只需替换单文件。
- 负面：新增一个 vendored 第三方运行时文件（与设计系统/字体同性质，可审计）；
  图表 DOM 依赖 `window.Chart` 全局（入口加载保证时序，无需动态 import）。
- 备选方案：不引入 Chart.js、改用自绘 SVG——无法满足 100% 复刻（交互/渲染不一致），
  故不接受。
