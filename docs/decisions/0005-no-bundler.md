# ADR-0005：不使用打包器，直接发布原生 ESM

- 状态：已接受（2026-08-25）
- 相关代码：`scripts/build-web.mjs`、`apps/web/index.html`、`apps/web/src/main.js`

## 背景

模板要求零运行时依赖（ADR-0001 Tier 0 仅 `hono`），前端是纯 Vanilla JS 的 SPA。
引入 Webpack/Vite/esbuild 等打包器会带来：构建产物与源码栈帧不一致、构建步骤与
产物分析成为额外维护面，且与“生产环境报错栈 `file:line:column` 与源码一致”
（用于日志定位，见 ARCHITECTURE.md § 6.6）的目标直接冲突。

## 决策

- 前端以**原生 ESM** 直接发布，不做转译、不做合并、不做树摇；
- 模块懒加载依赖浏览器原生 `import()` 做代码分割（`module.config.js` 的
  `mount: () => import('./index.js')`）；
- `just build` 仅做两件事：目录拷贝 + 按“根目录内容哈希”做资源指纹化
  （`/static/<hash>/` 前缀），`index.html` 的引用同步重写；静态资源
  `Cache-Control: immutable`，`index.html` `no-cache`；
- 体积预算与产物清单由 `scripts/build-web.mjs` 产出的 `size-report.json` 度量
  （见 ARCHITECTURE.md § 9 与 `docs/perf/`）。

## 备选方案

- 引入 esbuild/Vite 做打包：单文件产物 + 自动 tree-shaking，但引入构建工具链、
  源码映射维护，且破坏“栈帧即源码行号”的调试收益（ADR-0001 明确排除打包器）。

## 后果

- 每个文件即一个模块，浏览器按需下载，未激活模块的 JS/CSS 不会进入首屏；
- 代价：首屏 JS 体积几乎等于源码字节数（无压缩/无合并），必须在 § 9 预算内
  靠“代码本身精简”控制——超预算必须在 `docs/perf/` 记录原因与权衡；
- 收益：无需 sourcemap，线上报错可直接对应源码物理位置，增强日志定位能力。
