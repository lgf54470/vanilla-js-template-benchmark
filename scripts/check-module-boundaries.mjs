#!/usr/bin/env node
/**
 * scripts/check-module-boundaries.mjs —— 模块边界静态检查（ARCHITECTURE.md § 5.2 / AGENTS.md § 4、§ 5）。
 *
 * 在 `just lint` 与 CI 中强制执行，违规即退出码 1：
 *
 * 1. 跨模块 import：modules/x → modules/y（x≠y）只允许服务端 y/public-api.js；
 *    前端模块禁止 import 任何其他模块；同模块内 views/<a> → views/<b>（a≠b）禁止。
 * 2. core/ 不得 import 具体模块（app.js / entry.* 是组合根，不受限）。
 * 3. 前后端不得互相 import；packages/contracts 任何一侧都可 import。
 * 4. 禁止裸依赖：前端只允许相对 import；服务端仅允许 hono / hono/* / node:*。
 * 5. 裸 fetch 只允许出现在 core/api-client、core/i18n（JSON locale 加载）。
 * 6. 裸 console.* 只允许出现在 core/logger；alert/confirm/prompt 全库禁止。
 * 7. 前端直接读写 localStorage/sessionStorage 只允许出现在 core/api-client。
 * 8. db.* 调用只允许出现在 core/adapters/db 与模块的 repository 文件。
 * 9. repository 文件中模板字符串禁止出现 ${}（SQL 必须参数化，AGENTS.md § 8）。
 * 10. 模块只能操作自己的 store 切片（store.<id> / registerSlice('<id>')）。
 * 11. 源码文件硬性上限 500 行（AGENTS.md § 12）。
 * 12. 前端模块必须含 module.config.js/index.js/api.js；后端模块必须含 routes.js/service.js。
 * 13. 前端模块 id 必须与目录名、packages/contracts/module-ids.js 三者一致。
 */

import { readdirSync, readFileSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const LINE_LIMIT = 500;

const errors = [];
const warnings = [];

function rel(p) {
  return path.relative(ROOT, p).split(path.sep).join('/');
}

function err(file, message) {
  errors.push(`${rel(file)}: ${message}`);
}

function warn(file, message) {
  warnings.push(`${rel(file)}: ${message}`);
}

/** 收集目录下全部源码文件。 */
function collectFiles(dir, exts, out = []) {
  let entries;
  try {
    entries = readdirSync(dir, { withFileTypes: true });
  } catch {
    return out;
  }
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === 'node_modules') continue;
      collectFiles(full, exts, out);
    } else if (exts.includes(path.extname(entry.name).toLowerCase())) {
      out.push(full);
    }
  }
  return out;
}

/** 去掉注释后解析 import 说明符（静态 + 动态 + re-export）。
 *  先剥离注释，避免 JSDoc 里的 import('...') 类型引用被误判为依赖。 */
function extractSpecifiers(source) {
  const stripped = source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
  const specs = [];
  const reStatic = /import\s+(?:[^'"]*?\s+from\s+)?['"]([^'"]+)['"]/g;
  const reDynamic = /import\s*\(\s*['"]([^'"]+)['"]\s*\)/g;
  const reExport = /export\s+[^'"]*?\s+from\s+['"]([^'"]+)['"]/g;
  for (const re of [reStatic, reDynamic, reExport]) {
    let m;
    while ((m = re.exec(stripped)) !== null) specs.push(m[1]);
  }
  return specs;
}

/** 把相对说明符解析为绝对路径（相对则相对文件解析；非相对返回 null）。 */
function resolveSpecifier(file, spec) {
  if (spec.startsWith('./') || spec.startsWith('../')) {
    return path.normalize(path.join(path.dirname(file), spec));
  }
  return null;
}

function isUnder(p, dir) {
  const r = path.relative(dir, p);
  return r !== '' && !r.startsWith('..') && !path.isAbsolute(r);
}

// ---------- 收集模块清单 ----------

const WEB_MODULES_DIR = path.join(ROOT, 'apps/web/src/modules');
const SERVER_MODULES_DIR = path.join(ROOT, 'apps/server/src/modules');
const CONTRACTS_IDS = [];{
  const contractsFile = path.join(ROOT, 'packages/contracts/module-ids.js');
  const source = readFileSync(contractsFile, 'utf8');
  const re = /^\s*[A-Z_]+\s*:\s*'([^']+)'/gm;
  let m;
  while ((m = re.exec(source)) !== null) CONTRACTS_IDS.push(m[1]);
}

const webModuleDirs = [];
for (const entry of readdirSync(WEB_MODULES_DIR, { withFileTypes: true })) {
  if (entry.isDirectory()) webModuleDirs.push(entry.name);
}

// ---------- 逐文件检查 ----------

const files = [
  ...collectFiles(path.join(ROOT, 'apps/web/src'), ['.js', '.css']),
  ...collectFiles(path.join(ROOT, 'apps/server/src'), ['.js', '.css']),
  ...collectFiles(path.join(ROOT, 'packages/contracts'), ['.js']),
];

for (const file of files) {
  const source = readFileSync(file, 'utf8');
  const relPath = rel(file);
  const isWeb = isUnder(file, path.join(ROOT, 'apps/web/src'));
  const isServer = isUnder(file, path.join(ROOT, 'apps/server/src'));

  // 11. 行数上限
  const lineCount = source.split('\n').length;
  if (lineCount > LINE_LIMIT) {
    err(file, `文件超过 ${LINE_LIMIT} 行（当前 ${lineCount} 行），请按 AGENTS.md § 12 拆分`);
  }

  // 模块归属
  const webModuleMatch = relPath.match(/apps\/web\/src\/modules\/([^/]+)\//);
  const serverModuleMatch = relPath.match(/apps\/server\/src\/modules\/([^/]+)\//);
  const moduleId = webModuleMatch?.[1] ?? serverModuleMatch?.[1] ?? null;
  const isCore = relPath.includes('/core/');
  const isLogger = relPath.includes('/core/logger/');
  const isApiClient = relPath.includes('/core/api-client/');
  const isTheme = relPath.includes('/core/theme/');
  // core/settings 是设置内核（外观/工作空间/配置文件，参考项目存 localStorage），允许直读写；会话令牌仍只走 api-client
  const isSettingsKernel = relPath.includes('/core/settings/');
  const isI18n = relPath.includes('/core/i18n/');
  const isDbAdapter = relPath.includes('/core/adapters/db/');
  const isRepository = /repository[\w.-]*\.js$/.test(relPath);
  const basename = path.basename(file);

  // 4/5/6/7/8/9/10：源码级模式检查
  if (isWeb) {
    const bareFetch = /\bfetch\s*\(/.test(source);
    if (bareFetch && !isApiClient && !isI18n) {
      err(file, '裸 fetch( 只允许出现在 core/api-client 与 core/i18n（模块请经由自己的 api.js → core/api-client）');
    }
    const storage = /\b(localStorage|sessionStorage)\b/.test(source);
    if (storage && !isApiClient && !isTheme && !isSettingsKernel) {
      err(file, '禁止直接读写 localStorage/sessionStorage（会话令牌只能经 core/api-client，AGENTS.md § 9；core/theme 主题偏好与 core/settings 设置内核除外）');
    }
    const popups = /\b(alert|confirm|prompt)\s*\(/.test(source);
    if (popups) err(file, '禁止 alert/confirm/prompt，改用 shared/components/composed/{Dialog,ConfirmDialog,Toast}');
    const consoleUse = /\bconsole\.(log|debug|info|warn|error)\s*\(/.test(source);
    if (consoleUse && !isLogger) err(file, '禁止裸 console.*，统一使用 core/logger（AGENTS.md 黄金法则 9）');
    const bareImport = /\bfrom\s+['"][^./][^'"]*['"]/.test(source);
    if (bareImport) err(file, '前端禁止任何裸依赖 import（零运行时依赖，只能相对 import）');
  }
  if (isServer) {
    const popups = /\b(alert|confirm|prompt)\s*\(/.test(source);
    if (popups) err(file, '禁止 alert/confirm/prompt');
    const consoleUse = /\bconsole\.(log|debug|info|warn|error)\s*\(/.test(source);
    if (consoleUse && !isLogger) err(file, '禁止裸 console.*，统一使用 core/logger');
    // 8. db.* 调用位置
    const dbCall = /\bdb\.(query|run|exec|prepare|transaction|batch)\s*\(/.test(source);
    if (dbCall && !isDbAdapter && !isRepository) {
      err(file, 'db.* 调用只允许出现在 core/adapters/db 与 modules/*/repository*.js（分层违规，AGENTS.md § 5）');
    }
  }
  // 9. repository 内 SQL 参数化
  if (isServer && isRepository) {
    if (/\$\{/.test(source)) {
      err(file, 'repository*.js 中禁止模板字符串插值 ${}（SQL 一律参数化，AGENTS.md 黄金法则 6）');
    }
  }
  // 10. store 切片归属
  if (moduleId) {
    const sliceRe = /store\.([a-z0-9-]+)\s*[.[]/g;
    let sm;
    while ((sm = sliceRe.exec(source)) !== null) {
      if (sm[1] !== moduleId) err(file, `跨模块 store 切片访问 store.${sm[1]}（本模块为 ${moduleId}）`);
    }
    const regRe = /registerSlice\(\s*['"]([^'"]+)['"]\s*,/g;
    let rm;
    while ((rm = regRe.exec(source)) !== null) {
      if (rm[1] !== moduleId) err(file, `registerSlice('${rm[1]}') 与模块 id ${moduleId} 不一致`);
    }
  }

  // import 方向检查
  for (const spec of extractSpecifiers(source)) {
    // 4. 裸依赖白名单（服务端）
    if (!spec.startsWith('./') && !spec.startsWith('../')) {
      if (isWeb) {
        err(file, `非法裸 import "${spec}"（前端零依赖）`);
      } else if (!spec.startsWith('hono') && !spec.startsWith('node:')) {
        err(file, `非法依赖 import "${spec}"（仅允许 hono / hono/* / node:*，见 ADR-0001）`);
      }
      continue;
    }
    const target = resolveSpecifier(file, spec);
    if (!target) continue;

    // 相对 import 必须指向真实存在的文件（含 .js 后缀补全）
    const targetExists =
      statSync(target, { throwIfNoEntry: false }) !== undefined ||
      statSync(`${target}.js`, { throwIfNoEntry: false }) !== undefined;
    if (!targetExists) {
      err(file, `import 目标不存在："${spec}"（解析为 ${rel(target)}）`);
      continue;
    }

    // 3. 前后端互不 import
    if (isWeb && isUnder(target, path.join(ROOT, 'apps/server'))) {
      err(file, '前端禁止 import 服务端代码');
    }
    if (isServer && isUnder(target, path.join(ROOT, 'apps/web'))) {
      err(file, '服务端禁止 import 前端代码');
    }

    // 1. 跨模块
    const targetWebModule = rel(target).match(/apps\/web\/src\/modules\/([^/]+)\//);
    const targetServerModule = rel(target).match(/apps\/server\/src\/modules\/([^/]+)\//);
    const targetModule = targetWebModule?.[1] ?? targetServerModule?.[1] ?? null;
    if (moduleId && targetModule) {
      if (targetModule === moduleId) {
        // 同模块：子视图之间禁止互相 import
        const myView = relPath.match(/\/views\/([^/]+)\//)?.[1];
        const otherView = rel(target).match(/\/views\/([^/]+)\//)?.[1];
        if (myView && otherView && myView !== otherView) {
          err(file, `子模块（视图）之间禁止互相 import：${myView} → ${otherView}（经 state.js/api.js 间接协作）`);
        }
      } else if (isWeb) {
        err(file, `前端模块 ${moduleId} 禁止 import 其他模块 ${targetModule}（跨模块协作走事件总线/Store/后端 API）`);
      } else if (path.basename(target) !== 'public-api.js') {
        err(file, `服务端模块 ${moduleId} 只能 import ${targetModule}/public-api.js（受控例外，需 ADR），实际引用了 ${rel(target)}`);
      }
    }

    // 2. core 不得认识具体模块
    if (isCore && targetModule) {
      err(file, `core/ 文件不得 import 具体模块 ${targetModule}（唯一例外：app.js/entry.* 组合根）`);
    }
  }
}

// ---------- 前端模块结构一致性 ----------

for (const id of webModuleDirs) {
  const dir = path.join(WEB_MODULES_DIR, id);
  if (!CONTRACTS_IDS.includes(id)) {
    err(dir, `模块目录 ${id} 未在 packages/contracts/module-ids.js 注册`);
    continue;
  }
  for (const required of ['module.config.js', 'index.js', 'api.js']) {
    const p = path.join(dir, required);
    if (!statSync(p, { throwIfNoEntry: false })) {
      err(dir, `前端模块 ${id} 缺少必需文件 ${required}`);
    }
  }
  const configPath = path.join(dir, 'module.config.js');
  const config = statSync(configPath, { throwIfNoEntry: false }) ? readFileSync(configPath, 'utf8') : '';
  const idMatch = config.match(/^\s*id:\s*'([^']+)'/m);
  if (idMatch && idMatch[1] !== id) {
    err(configPath, `module.config.js 的 id "${idMatch[1]}" 与目录名 "${id}" 不一致`);
  }
  const locales = readdirSync(path.join(dir, 'locales'), { withFileTypes: true })
    .filter((e) => e.isFile() && e.name.endsWith('.json'))
    .map((e) => e.name);
  for (const required of ['zh-CN.json', 'zh-TW.json', 'en.json']) {
    if (!locales.includes(required)) err(dir, `前端模块 ${id} 缺少语言文件 ${required}`);
  }
}

for (const entry of readdirSync(SERVER_MODULES_DIR, { withFileTypes: true })) {
  if (!entry.isDirectory()) continue;
  const id = entry.name;
  const dir = path.join(SERVER_MODULES_DIR, id);
  for (const required of ['routes.js', 'service.js']) {
    const p = path.join(dir, required);
    if (!statSync(p, { throwIfNoEntry: false })) {
      err(dir, `后端模块 ${id} 缺少必需文件 ${required}`);
    }
  }
}

// ---------- 汇总 ----------

for (const w of warnings) console.warn(`⚠  ${w}`);
for (const e of errors) console.error(`✖  ${e}`);

if (errors.length > 0) {
  console.error(`\n模块边界检查失败：${errors.length} 个问题`);
  process.exit(1);
}
console.log('✔ 模块边界检查通过');
