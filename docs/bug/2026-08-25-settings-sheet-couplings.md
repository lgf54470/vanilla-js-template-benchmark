# Bug 记录：主题设置面板两处设置联动（参考模板缺陷，按用户要求修复）

- 日期：2026-08-25
- 现象：
  1. 「侧边栏样式」选「内嵌」时，「布局」被强制跳回「默认」；
  2. 改「基础色」后，「强调色」色板的选中态消失（如 base=zinc 时 chart=zinc 默认选中，
     改 base=olive 后 zinc 不再出现在色板里，整行无选中项）。
- 定位过程：
  1. 全量点击矩阵审计（headless Chrome，点每项前后快照全部 11 个设置组的选中态）——
     只有这两处跨组影响，其余全部解耦；
  2. 「布局」选中态是**派生值**：`layout = variant === 'inset' ? 'default' : (collapsible === 'offcanvas' ? 'offcanvas' : 'icon')`
     —— 点「内嵌」必然把布局算成「默认」；
  3. 「强调色」色板列表是 `[baseColor].concat(CHART_COLORS)`（zinc 不在 17 色里，
     只在基础色为 zinc 时才以"首位"形式出现）—— 改基础色后原选中值掉出色板；
  4. 逐行对照参考项目源码：两处逻辑与参考项目**逐字一致**，属参考模板自身缺陷
     （用户已在浏览器里确认参考项目同样表现）。
- 根因：参考模板把"布局"显示派生自"侧边栏样式"，把"强调色"候选列表派生自"基础色"，
  移植时忠实复刻了这两处耦合。
- 修复（有意偏离参考模板，代码内已加注释防回改）：
  1. `settings-sheet.js`：布局显示不再参考 variant，只反映真实状态
     `layout = !sidebarOpen ? (collapsible === 'offcanvas' ? 'offcanvas' : 'icon') : 'default'`；
  2. `settings-sheet.js`：强调色色板固定为 `WORKSPACE_COLORS`（zinc + 17 色，
     与参考模板自己的工作空间选色同构），与基础色完全解耦。
- 验证：全量点击矩阵审计 `problems: []`；布局/侧边栏样式双向互不干扰；
  base=olive 时 chart=zinc 选中态保持。lint / unit / integration 全绿。
- 预防：
  - 设置面板的每个选项组必须是"选中态 = 自身存储值"的直接映射，禁止跨组派生显示；
  - 审计脚本 `/tmp/audit-panel-decoupling.mjs` 保留，任何面板改动后重跑。
