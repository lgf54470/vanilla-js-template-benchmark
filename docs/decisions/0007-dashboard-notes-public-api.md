# ADR-0007：dashboard 经 notes/public-api.js 读取笔记统计

- 状态：已废弃（2026-08-26，被 Stage 2 dashboard 移植取代）
- 相关代码：`apps/server/src/modules/notes/public-api.js`（已删除）、`apps/server/src/modules/dashboard/`（已删除）

> 废弃原因：dashboard 按参考项目移植为**纯静态展示**（Chart.js + 固定 mock 数据，ADR-0012），
> 不再需要 notes 统计。notes `public-api.js` 与 `getStats` 已整体删除（唯一消费者消失），
> 本 ADR 记录的历史决策保留备查。

## 背景

`AGENTS.md § 4/§ 5` 规定：模块之间禁止直接 import，跨模块协作只有三条合法通道：
事件总线、Store 命名空间、各自后端 API。dashboard 需要展示笔记总数/标签数/最近笔记，
属于"模块间读取数据"。

## 决策

- 按 `AGENTS.md § 5.7`，为 notes 模块新增 `public-api.js`，导出
  `getStats(limit)` 等受控函数，并写明输入输出契约（JSDoc）；
- dashboard 模块的 `service.js` 注入 `notesPublicApi` 后调用，**不 import notes 的
  其他任何文件、不直接访问 notes 的表**。

## 备选方案

- 前端直接 fetch 两个模块的接口再拼装：多一次网络往返，且统计口径分散在前端；
- dashboard 直接查 `notes_data` 表：破坏 repository 归属与模块边界。

## 后果

- dashboard 无自己的表，聚合逻辑收敛在 service 层，接口契约可单测；
- 边界检查强制：服务端跨模块 import 只允许指向 `public-api.js`。
