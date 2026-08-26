# Bug 记录：overflow 裁剪祖先静默吞掉绝对定位弹层（下拉/飞出面板）

- 日期：2026-08-26
- 现象：侧边栏头像菜单「配置文件」改为 VS Code 风格子菜单后，右侧**飞出面板**（`.pf-flyout`，配置列表 + 配置文件管理）被遮挡——面板右边沿视觉上被截断，越过菜单右缘的内容看不到。
- 定位过程：
  1. `getBoundingClientRect()` 如实报告面板完整尺寸（宽/高/left 都正常）——**rect 不会撒谎但会误导**，只看 rect 永远发现不了问题；
  2. 用 `elementFromPoint()` 探测「面板 rect 内、但越过菜单右缘」的像素点 → 返回的是**侧边栏内容**而不是面板内容——证明面板被某个祖先的 overflow 盒**视觉裁剪**了（被裁掉的区域 elementFromPoint 穿透到下层元素）；
  3. 沿 DOM 父链查 overflow：面板挂在 `[data-dropdown-menu]` 内，而该菜单带全局类 `dropdownContentClass`（`overflow-y-auto overflow-x-hidden`）——`overflow-x:hidden` 把向右伸出的 `position:absolute` 面板裁掉；
  4. 同类事故盘点（都是「弹层被遮挡」，根因各不相同）：
     - LLM 设置页供应商卡片 `.sp-llm-card{overflow:hidden}` 裁掉覆盖参数下拉 → 改卡片 `overflow:visible`（圆角转移给头部）解决；
     - tasks 分页「每页行数」下拉被视口裁 → 根因是 `#root` 高度链断裂、滚动失效（见 `2026-08-26-root-height-chain-breaks-scroll.md`）；
     - 本次：`overflow-x:hidden` 的菜单裁掉内部绝对定位飞出面板。
- 根因：**绝对定位（`position:absolute`）弹层的视觉范围被任一祖先的 `overflow:hidden/auto/scroll` 或 `contain` 静默裁剪**，而 `getBoundingClientRect` 不受裁剪影响仍报真实尺寸，肉眼/代码都难察觉。越界方向（右侧/底部）正好是裁剪方向时即表现为「弹层被遮挡」。
- 修复：`.pf-flyout` 改为 **`position: fixed`**（只受视口约束，天然脱离所有祖先的 overflow 裁剪与层叠上下文）+ JS 按触发器 `getBoundingClientRect` 实时定位：`left = 触发器右缘 + 6`、`top = 触发器顶`（顶对齐）；**水平越界翻到触发器左侧、垂直越界整体上移贴合视口底部**；`z-index` 抬到 90。定位挂在 document 级 `mouseover`/`focusin` 委托（悬停/键盘聚焦即定位），点击（触屏）同样定位。
- 实测：`elementFromPoint` 越过菜单右缘的点返回面板内容（修复前返回侧边栏内容）；面板 `left/top` 与视口约束检查 `right ≤ innerWidth`、`bottom ≤ innerHeight` 全过；截图确认完整渲染。
- 预防（对所有模块通用）：
  - **弹层（下拉/飞出面板/tooltip）的定位链上，任何祖先不得带 `overflow:hidden/auto/scroll` 或 `contain`**；与滚动/裁剪容器共存的弹层一律 **`position:fixed` + JS 定位**，不要用 absolute 硬顶；
  - JS 定位必须做**视口防溢出**：水平放不下翻向另一侧，垂直放不下向上翻转/贴合底部；
  - 排查「弹层被遮挡」的标准手法：先 `getBoundingClientRect` 确认尺寸，再 **`elementFromPoint` 探测目标像素到底是谁**（rect 会撒谎、elementFromPoint 不会），必要时截图兜底——不要只靠代码推断 overflow 链。
