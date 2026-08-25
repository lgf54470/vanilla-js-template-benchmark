# Bug 记录：#root 高度链断裂导致主区无法滚动、分页下拉被裁切

- 日期：2026-08-26
- 现象：tasks 页分页栏（含「每页行数」下拉）在较短窗口下**滚不到**——内容溢出视口且内部滚动不生效；强行点开下拉时菜单向上弹出、底部选项（30/40/50）被视口底边裁掉只剩 10/20，视觉上"弹出框被遮挡"。
- 定位过程：
  1. 下拉菜单本身渲染正常（白底 `bg-popover`、阴影、ring、`z-50`，菜单 5 项全在 DOM 里 `visible:true`）——排除菜单样式问题；
  2. `elementFromPoint` 在菜单坐标上返回 **null**——菜单其实位于**可见视口之外**（`innerHeight=849` 而菜单在 y=764~932），浏览器只截了顶部一小条；
  3. 检查滚动容器 `[data-slot=scroll-area-viewport]`：`scrollHeight === clientHeight`（1026 === 1026）——**容器根本没有可滚动的溢出**，但内容（分页在 953~1050）超出视口 849；
  4. 追高度链：wrapper 是 `min-h-svh h-full min-h-0!`，`h-full`(height:100%) 逐级向上解析——`#root` 上没有 height 约束，100% 落到 auto = 按内容撑高，整个 shell 撑到内容高度，`overflow-y-auto` 形同虚设，底部内容被 `html,body{overflow:hidden}` 裁掉；
  5. 对照参考项目：参考项目挂载点是 `<div id="app">`，vendored app.css 有 `#app{height:100%}`——高度链完整、内部滚动正常。本项目挂载点是 `<div id="root">`，**没有任何样式给 `#root` 高度**（app.css 只写了 `#app`），移植 shell 时漏掉了这个挂载点差异。
- 根因：`#root` 缺少 `height: 100%`，使 shell 的 `h-full` 高度链断裂——主滚动容器随内容撑高、内部滚动失效，分页等底部内容溢出视口不可达，下拉菜单随之被视口裁切。
- 修复：`shared/styles/base.css` 增加 `#root { height: 100% }`（镜像参考项目的 `#app{height:100%}`），高度链恢复：html→body→#root→wrapper→main→scroll-area，内部滚动激活（实测 `scrollHeight 1026 > clientHeight 793`），分页可滚动到达，下拉完整弹出 5 项并可点击（选 50 → 50 行/共 2 页）。
- 附带修复（同一排查中发现）：`core/styles/index.js` 的 `loadStylesheet` 缓存只在 `onload` 后写入，路由重挂载时同一 URL 并发调用会**注入重复 `<link>`**（实测 dashboard/tasks 的 styles.css 各出现两份）→ 增加 pending Promise 去重，实测只注入 1 份。
- 预防：
  - 移植参考项目 shell 时必须核对**挂载点 id**（`#app` vs `#root`）及配套高度样式，`height:100%` 链上任一环断裂都会让内部滚动静默失效；
  - 凡"内容在视口外不可达/弹层被裁切"类问题，先量 `scrollHeight/clientHeight` 与 `elementFromPoint`，再顺高度链找断点；
  - 动态加载资源（样式/脚本）的去重缓存必须在**发起时**建立 pending，不能等完成回调。
