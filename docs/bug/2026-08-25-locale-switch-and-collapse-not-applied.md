# Bug 记录：语言切换从未真正生效 + 侧边栏折叠不生效（onChange 链路丢 keys）

- 日期：2026-08-25
- 现象（两个独立 bug，同一次排查发现）：
  1. 点顶栏语言切换后，页面文案毫无变化（`<html lang` 变了、设置里也记了，但界面不换）；
  2. 点侧边栏折叠按钮，侧边栏不折叠（`data-state` 不更新）。
- 定位过程：
  1. 先用 headless Chrome 验证语言切换：`document.documentElement.lang` 已变、
     localStorage 已写，但渲染文本没变——说明 `t()` 用的词典没换；
  2. 读 `setLocale`：只改了设置 + `<html lang>`，**从未调用 `i18n.setLocale`**，
     所以核心词典不换、模块文案不加载、`i18n:locale-changed` 不广播，`t()` 一直返回旧语言；
  3. 折叠按钮：点击确实写入了 `localStorage('sidebar-open')='false'`，但 `data-state` 不变——
     `setSidebarOpen` 传了 `noRerender: true` 挡住重建，且 `onChange` 回调链
     （service → main → shell）把 `keys` 参数丢弃了，shell 的局部重建逻辑从不触发。
- 根因：
  1. 移植参考项目的设置内核时，语言切换只做了"存储层"，没接 i18n 运行时；
  2. 局部重建协议（`onChange({ keys })`）在 service → main → shell 三层透传中丢参。
- 修复：
  - service `setLocale` 增加 `onLocaleChange` 钩子，main.js 注入：先 `loadModule(新语言)`
    再 `i18n.setLocale`（广播 `i18n:locale-changed`，shell 整树重建）——顺序保证重渲染时
    `t()` 已拿到新词典；
  - service `updateSettings` 透传 `Object.keys(patch)` 作 `keys`；`setSidebarOpen` 去掉
    `noRerender`；main.js 的 onChange 不再丢弃 `keys`。
- 预防：
  - 任何"写入设置 → 驱动界面重建"的链路，验收标准是真实浏览器里界面确实变化，
    不能只看 localStorage 写没写；
  - 回调链跨层透传参数时，逐层确认没有解构丢弃。
