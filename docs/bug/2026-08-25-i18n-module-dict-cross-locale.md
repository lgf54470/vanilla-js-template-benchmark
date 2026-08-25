# Bug 记录：切换语言后侧边栏菜单名停留旧语言（中英/简繁混排）

- 日期：2026-08-25
- 现象：切换语言后界面中英混着——核心文案（顶栏 跟随系统/浅色/深色、侧边栏组名 主選單）正确切换，
  但**模块菜单名**（仪表板/笔记/对话/设置）永远停留在首次加载的语言。具体一例：
  繁中已持久化 → 重载后切英文，核心变英文（System/Light/Dark），模块标签仍锁在繁中（總覽/筆記/對話/設定）。
- 定位过程：
  1. 先排除词典缺键：`just lint` 的 check-i18n-keys 通过，三语言文件键集合一致，
     zh-TW 文件里 `header.system: 跟隨系統` 等值都在——排除"缺翻译"；
  2. 用 headless Chrome 复现并逐项 dump：切 zh-TW 后 `html.lang=zh-TW`、顶栏按钮 aria 为繁中、
     但侧边栏 `[data-slot=sidebar-menu-button]` 文本仍是简体（概览/笔记/对话/设置）——
     证明**核心词典切换成功、模块词典没切**；
  3. 读 `t()` 实现：核心词典按 `coreMessages.get(locale)` 取（按语言精确命中），
     模块词典却是 `[...moduleMessages.values()]` 全量遍历——`moduleMessages` 是
     `\`${moduleId}:${locale}\`` 键的 Map，**含所有加载过的语言**，且按插入顺序命中，
     启动时先缓存的 zh-CN 词典永远先返回。
- 根因：移植自参考项目 `App.i18n.makeT(locale)`（t 函数显式绑定目标语言）时，丢失了语言隔离——
  我实现的 `t()` 对模块词典不按 locale 过滤，导致模块标签被"第一个缓存的词典"锁定，
  与当前语言脱钩。参考项目 `translate(locale, key, arg, extra)` 只查 `dict[locale]` 与 `extra[locale]`。
- 修复：`core/i18n/index.js` 的 `t()` 改为只查「当前语言核心词典 + 当前语言模块词典」
  （`moduleMessages` 按 `:locale` 后缀过滤），缺失再回退默认语言兜底；
  新增回归单测：先缓存 zh-CN 模块词典再依次切 zh-TW/en/zh-TW，断言标签始终跟随当前语言（修复前必挂）。
- 预防：
  - 移植参考项目时，凡涉及"按 locale 取数据"的逻辑必须保留其显式 locale 绑定，不可用全局可变状态代替；
  - i18n 改动后跑真实 Chrome 的语言往返测试（zh-CN → zh-TW → en → zh-TW）+ `i18n.test.js`。
