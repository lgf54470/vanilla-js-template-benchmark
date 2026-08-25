# Bug 记录：base.css 全局 `p{color:var(--foreground)}` 强制前景色，深底容器内文字与背景同色不可见

- 日期：2026-08-26
- 现象：chats 聊天页**用户消息气泡内文字不可见**——light 模式下气泡背景是深色（`--primary` ≈ 近黑），文字也是深色（`--foreground` ≈ 近黑），深底黑字完全看不清。助手消息、其它页正文均正常。
- 定位过程：
  1. `getComputedStyle` 读气泡本身：`.chat-bubble-user{background:var(--primary); color:var(--primary-foreground)}` —— 背景 `oklch(0.21)` 深色、自身 color `oklch(0.985)` 白色，**样式写对了**；
  2. 读气泡内 markdown 渲染出的 `<p>`：文字色 `rgb(9,9,11)`（≈ `--foreground`）、背景透明——**问题在内部 `<p>` 被单独上色**，而非气泡；
  3. 追到 `shared/styles/base.css`：全局 reset 里有 `p { color: hsl(var(--color-foreground)); }`（同批还有 `h1..h4{color:var(--color-foreground)}`）。这是移植共享层时自加的 reset，参考项目**没有**（参考项目靠完整 color 继承，裸 `<p>` 从 `body{color}` 继承到默认前景色）。它属 `@layer old`，但因为是通用 `p` 元素选择器，波及全站所有 `<p>`，一旦 `<p>` 位于「非默认背景的容器」内就被强制改回深色——继承被显式声明切断；
  4. **排查陷阱**：第一版修复想用 `.chat-bubble-user .chat-md p { color: … }` 覆盖，却选中不了——因为气泡自身就带 `chat-md` 类（`<div class="chat-bubble chat-bubble-user chat-md"` 直接包 `<p>`），中间没有独立 `.chat-md` 祖先，`<p>` 是气泡的**直接子级**，选择器路径错一层就永远不命中、`!important` 也不生效。
- 根因：**base.css 的通用元素级 `color` reset 强制覆盖了容器继承**。它在 `@layer old`（最低优先级）对无冲突规则确实只提供默认值；但一旦某模块用非默认背景容器 + 靠 color 继承给子级上色，这条通用 `p` 规则就破坏继承、造成文字与背景同色。它本身是**冗余**的（`body` 已设 `color: var(--foreground)`，裸 `<p>`/`<h1..>` 靠继承天然获得默认色），唯一作用就是埋坑。
- 修复（根因根治，不打逐模块补丁）：
  - `shared/styles/base.css`：删除 `p { color: hsl(var(--color-foreground)); }` 及 `h1,h2,h3,h4` 声明块里的 `color: hsl(var(--color-foreground))`（保留 font-weight/line-height），交还 CSS 正常分类化继承。`body{color:var(--color-foreground)}` 保留作为继承源头，`a{color:var(--color-primary)}` 保留（链接需区别于正文的强调色，非同类问题）。
  - chats 侧临时加的 `chat-bubble-user` 覆盖规则一并删除——根因既除，`<p>` 自动继承气泡的 `--primary-foreground` 白色，无需特判。
- 审计方法 / 验证：
  - **降级模拟**：对 10 个模块页注入临时 style `p { color: inherit !important; }`（等价于删除规则），按 WCAG 对比度（<3 判疑似）逐个计算可见 `<p>` 与其最近不透明背景的对比——**浅色全站 0 低对比**；`h1..h4` 同样审计 0；
  - **深色模式**：切 `data-theme=dark` 再跑，7 个核心路由 p/h 全部 0 低对比，chats 用户气泡深 bg + 白字正常；
  - 移除 chats 本地覆盖后复测：`<p>` 颜色 `oklch(0.985)`（继承气泡 `--primary-foreground`）、bg `oklch(0.21)`，正常；
  - `just lint` ✅、单元 190 ✅、集成 53 ✅、`build-web` ✅。
- 预防：
  - **base reset 里禁止再写通用元素级 `color`/显式视觉声明给 `p`/`h1..h4`/`li` 等正文元素**——它们应靠 `body` 继承，写进 `@layer old` 也会因通用选择器破坏一切深背景容器的继承。reset 应只做结构性清零（margin/box-sizing），颜色交给语义化容器规则或继承；
  - **涉及「背景非默认的容器 + 内含正文」的视觉，先确认容器自身已设 `color`**，让子级靠继承，而不是依赖 base 的全局默认——若某处确实需要局部前景色，用**作用域选择器**（如 `.xxx-container p`）显式声明，不要期望或者手往 base 加全局 reset；
  - 改这类 reset 前**先做降级模拟审计**（注入 `inherit !important` + 遍历可见元素算对比度），确认没有回归再动 base；写选择器覆盖「某种类名自己也带 target 类」的元素时，先确认 DOM 层结构（`<p>` 是直接子级还是隔层），不要凭类名猜层级。