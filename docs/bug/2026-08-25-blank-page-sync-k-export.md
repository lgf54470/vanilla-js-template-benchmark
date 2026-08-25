# Bug 记录：整页空白——`sync.js` 导入不存在的命名导出 `K`

- 日期：2026-08-25
- 现象：`just dev` 后 http://localhost:3199/ 整页空白。控制台：
  `sync.js:11 Uncaught SyntaxError: The requested module './index.js' does not provide an export named 'K'`。
- 定位过程：
  1. ESM 模块加载是静态的，`import { K } from './index.js'` 在**模块求值阶段**就抛错，
     整个应用（含登录页）都不会渲染——所以是"全白"而非局部失效；
  2. 读 `index.js`：它 `import { K } from './defaults.js'` 但**没有 `export` 转发** K；
     `sync.js` 误以为 index.js 再导出了它。
- 根因：跨文件共享常量时只 import 未 re-export，调用方按错误来源导入。
- 修复：`sync.js` 改为直接从 `./defaults.js` 导入 `K`；
  并用脚本全量校验了所有新文件的 import 路径与命名导出（逐一 `node --check` + 模块图比对）。
- 预防：
  - 从"聚合入口"导入前先确认该入口确实 re-export 目标符号；
  - 新增一批文件后，用静态脚本比对每个 import 的命名导出是否存在（本次已固化进验证流程）。
