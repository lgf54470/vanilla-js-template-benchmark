# Bug 记录：非 layer 旧样式覆盖设计系统 utilities（顶栏控件贴不齐右上角）

- 日期：2026-08-25
- 现象：顶栏右侧控件簇（语言/主题/设置/退出）没有顶到右上角——右侧留白。
  实测 `.ms-auto` 的 `margin-inline-start` 计算值为 0，退出按钮右缘 530，而视口右缘 780。
  此前误判为 CSP/布局问题，实为级联覆盖。
- 定位过程：
  1. 用 CDP 遍历 CSSOM：`.ms-auto{margin-inline-start:auto}` 规则在 app.css 中**存在**且非嵌套，
     但页面上任何 `.ms-auto` 元素的 `margin-inline-start` 都是 0；
  2. 插探针元素 `.ms-auto` 同样无效——排除选择器/特定元素问题；
  3. 对比 `base.css:13` 的 `* { margin: 0 }`：该规则**不在任何 @layer 内**，
     而设计系统 app.css 的 `.ms-auto` 在 `@layer utilities` 内。
     按 CSS Cascade 5，**非 layer 的作者样式无条件优先于任何 layer 内规则**（与特异性无关），
     所以 `*{margin:0}` 压过 `.ms-auto`。
- 根因：旧项目样式表（tokens/base/utilities/primitives/composed/layout/shell）均为非 layer 规则，
  与 vendored 设计系统（全部在 @layer 内）共存时，按级联规范旧样式必胜——这是**系统性问题**，
  不止 `.ms-auto` 一处，任何设计系统 layer 规则都可能被旧样式覆盖。
- 修复：
  - 新增 `shared/styles/layer-order.css`：`@layer old, properties, theme, base, components, utilities;`
    并在 index.html **最先**引入，把"旧样式"层固定到最低优先级；
  - 7 个旧样式表整体包进 `@layer old { ... }`（脚本包裹，无 @import/@font-face 前置指令，安全）；
  - 层序：old → properties → theme → base → components → utilities，设计系统冲突时必胜；
    旧模块专属类（`.stat-card`、`.sidebar__item` 等）与设计系统无同名规则，不受影响。
- 预防：
  - 新写的自定义样式表默认包进 `@layer old`（或明确声明层序），不要裸写非 layer 规则；
  - 任何"旧样式 + 新设计系统共存"的改动，验证一个设计系统工具类的计算样式（如 `.ms-auto`），
    别只看视觉是否"大致正常"。

---

> **2026-08-26 更正**：本文的修复方向（全部旧样式包进 `@layer old`）后来被证明过于一刀切——
> 组件类（`.fb-btn`/`.fb-dialog`/`.ui-search` 等）放在最低优先级层会被 `@layer base` 的
> element reset 按层序清空（实测搜索框样式全废、按钮背景消失，见
> `2026-08-26-css-layer-components-vs-base-reset.md`）。最终分层架构：reset / 变量 / 旧工具类
> 在 `@layer old`，**组件类在 `@layer components`（或模块 styles.css 直接非 layer）**；
> `layer-order.css` 锚点注释中禁止出现字面 `*/`（会吞掉 `@layer old;` 声明使层序翻转）。
> 当前规范以 `ARCHITECTURE.md § 5.3` 与 `AGENTS.md § 7` 为准。
