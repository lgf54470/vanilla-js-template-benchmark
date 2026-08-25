# Bug 记录：组件类放错 @layer 被 base reset 清空 + layer-order.css 注释陷阱

- 日期：2026-08-26
- 现象（两个用户报告的症状，同一根因）：
  1. tasks 页工具栏**搜索框样式全废**：无边框、无背景、padding 为 0、字号变成继承值——占位文字从 x=0 起写，与绝对定位在 left:9px 的搜索图标**重叠**；
  2. 进一步检查发现**旧模块全部 `.fb-btn` 按钮背景透明、无边框无圆角**（notes 页「新建笔记」主按钮只剩一行文字），`.fb-dialog__header` 等弹窗组件 padding 被清零——静默破坏，视觉上很难一眼看出。
- 定位过程：
  1. 计算样式诊断：`getComputedStyle` 显示 `.ui-search-input` 的 `padding: 0px`、`font-size: 15px`（继承值）、`border: 0`——组件样式**整体没有生效**，而非部分覆盖；
  2. 遍历 `document.styleSheets` 确认 `composed.css` 内 `.ui-search*` 规则存在且值正确，排除"规则没写对"；
  3. 读层结构：`composed.css` 整个包在 `@layer old`（意图为最低优先级），vendored `app.css` 的 `@layer base` 有 `input{font:inherit}`、`*,:before,:after{padding:0}`、`button{background-color:#0000;border-radius:0}` 等 element reset——CSS **层序优先于特异性**，base(第 4 层) 无条件压过 old(第 1 层)，无论选择器多具体；
  4. **排查陷阱**：CDP/JS 遍历样式表时 `CSSStyleRule` 也有空的 `cssRules` 数组（truthy），`if (r.cssRules)` 会无限递归空列表、永远读不到 selectorText——必须判 `r.cssRules.length`；
  5. 用成对注入探针（`@layer base{...} vs @layer components{...}`，div 元素）实测真实层序，发现 **`old` 层竟压过 `base`/`components`/`utilities`（最高优先级）**——与设计意图完全相反；
  6. 追到 `layer-order.css`：该文件**只有 0 条规则**（`link.sheet.cssRules.length === 0`），文件末尾的 `@layer old;` 锚点根本没生效。逐字节检查发现注释里写了 `` `modules/*/styles.css` `` —— 其中的 **`*/` 提前闭合了块注释**，把后面的 `@layer old;` 吞成无效内容。于是 `old` 层改由 tokens/base/utilities.css 里的 `@layer old{...}` 块**首次声明**（这些文件在 app.css 之后加载），排到层序**末尾 = 最高优先级**。
- 根因（两层）：
  - **架构缺陷（本仓库原有）**：把"必须让位的 reset/旧工具类"和"需要压过 base reset 的组件类"一股脑全塞进 `@layer old`。组件类（按钮/弹窗/搜索框）在 old 层必然被 `@layer base` 的 element reset 按层序清空（搜索框、dialog padding 是受害者）。
  - **注释陷阱（本次修改引入）**：`layer-order.css` 的注释里出现字面 `*/` 序列，吞掉锚点声明，导致层序翻转、全站按钮被清空——一个字符的注释错误放大成全站视觉事故。
- 修复（`shared/styles/` 分层重构）：
  - `layer-order.css`：修正注释，禁止出现「星号紧接斜杠」序列；`@layer old;` 锚点恢复生效（实测 1 条 CSSLayerStatementRule，`old` 回到最低优先级）；
  - 组件类文件改为 `@layer components`（位于 base 之后、utilities 之前）：`primitives.css`（.fb-btn 等）、`composed.css`（.fb-dialog/.ui-search 等）、`layout.css`、`layout/shell.css`；
  - `tokens.css`/`base.css`/`utilities.css` 保留在 `@layer old`（reset/变量/旧工具类必须让位）；
  - 最终层序：`old → properties → theme → base → components → utilities`。
- 验证：
  - 层序探针：`old` vs `components` → components 胜（修复前 old 胜）；`base` vs `components` → components 胜；
  - notes「新建笔记」按钮恢复 `rgb(24,24,27)` 实心背景 + 白字 + 边框圆角；tasks 搜索框 padding 0 30px / 13px 字号 / 图标与文字不重叠；抽屉输入框正常；
  - `just lint` ✅、unit 161 ✅、integration 42 ✅、E2E 2/2 ✅。
- 预防：
  - **新增组件/模块私有类一律放 `@layer components`（或模块样式直接非 layer），严禁再往 `@layer old` 塞组件类**；新增 reset/旧工具类才进 `@layer old`；
  - **CSS 注释里禁止出现字面 `*/` 序列**（引用路径时用 `modules/<module>/styles.css` 写法），改完 layer-order.css 必须确认 `link.sheet.cssRules.length > 0`；
  - 遍历 CSSOM 判嵌套一律用 `r.cssRules && r.cssRules.length`，不要只判 truthy；
  - 改层结构后用成对探针实测层序（不能只看代码推断），并逐页抽查旧模块按钮/弹窗/输入框计算样式。
