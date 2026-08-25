# ADR-0008：dashboard 经 chat/public-api.js 读取对话统计

- 状态：已废弃（2026-08-26，被 Stage 2 dashboard 移植取代）
- 相关代码：`apps/server/src/modules/chat/public-api.js`（已删除）、`apps/server/src/modules/dashboard/`（已删除）

> 废弃原因：同 ADR-0007 —— dashboard 移植为纯静态展示后不再需要 chat 统计，
> chat `public-api.js` 与 `getStats` 已整体删除。

## 背景

与 ADR-0007 对称：dashboard 需要对话总数/消息总数/最近消息。

## 决策

- chat 模块新增 `public-api.js`，导出 `getStats(limit)`（JSDoc 契约）；
- dashboard `service.js` 注入 `chatPublicApi` 后调用。

## 后果

- 两个聚合来源（notes/chat）接口形态一致，dashboard 用 `Promise.all` 并行取数；
- 后续若 chat 接入真实 LLM、消息结构变化，只需改 chat 模块内部，
  只要 `public-api.js` 契约不变，dashboard 无需改动。
