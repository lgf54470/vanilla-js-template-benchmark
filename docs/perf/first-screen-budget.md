# 性能：首屏 JS 体积（当前超预算，记录原因与方向）

## 背景

`ARCHITECTURE.md § 9` 预算：首屏 JS（core+shared+layout，不含业务模块）
**< 40 KB（未压缩）**；单个业务模块首次加载 **< 15 KB**。
超预算的变更必须在此记录原因与权衡。

## 现状（2026-08-25 实测）

`just build` 输出（`scripts/build-web.mjs` 统计，产物见 `size-report.json`）：

| 指标 | 预算 | 实测 | 结论 |
|---|---|---|---|
| 首屏 JS（core+shared+layout+main/app） | < 40 KB | **79.4 KB** | ❌ 超预算约 2 倍 |
| 总 JS | — | 126.4 KB | 参考值 |
| 单个模块最大（chat-conversation-view） | < 15 KB | 9.9 KB | ✅ |

`size-report.json` 为 gitignore 的生成物，CI 不 gate 该数字——这是超预算
未被发现的原因之一。

## 超预算原因分析

1. **无打包器/无压缩**（ADR-0005 决策的直接代价）：首屏字节数 ≈ 源码字节数，
   未做 minify，`core/logger`、`core/api-client`、`shared/utils` 等基础层
   自带较多注释与防御代码；
2. `main.js` 启动即 `Promise.all` 加载全部 4 个模块的 locale JSON
   （侧边栏需要全部菜单文案，属刻意取舍，见 `main.js` 注释）；
3. `app.js` 静态 import 全部 `module.config.js`（路由表驱动，无法懒加载）。

## 后续精简方向（未实施）

- 对 `scripts/build-web.mjs` 增加**体积预算断言**（首屏 > 40 KB 即 CI 失败），
  把预算变成机器校验而非文档约定；
- 评估把 `core/logger` 前端实现按级别精简（生产仅保留 info+，trace/debug
  分支可条件编译）；
- 评估 `shared/styles/*.css` 三份首屏样式按需合并（当前为一次性加载）；
- 若需压缩，仅对**产物做无损 minify**（不合并、不改栈帧）作为折中。

## 验证

- 复测：`just build` 后查看控制台输出的"首屏 JS（core+shared+layout）"。
