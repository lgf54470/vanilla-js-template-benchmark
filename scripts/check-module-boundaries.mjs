#!/usr/bin/env node
/**
 * scripts/check-module-boundaries.mjs —— 模块边界静态检查（ARCHITECTURE.md § 5.2）
 *
 * 规则清单：
 *  R1 模块间禁止直接 import；唯一例外是对方模块的 public-api.js
 *  R2 同模块内，views/<a> 不得 import views/<b> 的内部文件（子模块解耦）
 *  R3 前端禁止裸 fetch( —— 只允许 core/api-client
 *  R4 禁止裸 console.*（统一走 core/logger）
 *  R5 禁止 window.alert/confirm/prompt（用 composed/{Dialog,ConfirmDialog,Toast}）
 *  R6 Store 切片按模块命名空间隔离：禁止读写他人切片 / 越权 registerSlice
 *  R7 SQL 模板字符串内禁止变量插值（一律参数化，AGENTS.md § 8）
 *  R8 分层越权：service.js / routes.js 不得触碰 DB 适配器（仅 repository.js）
 *  R9 前端 src 内禁止裸包导入（零运行时依赖）；服务端仅允许 hono/*
 *  R10 单文件硬性上限 500 行（AGENTS.md § 12）
 *
 * 模块文件只允许引用：本模块内部、core/*、shared/*（web）、packages/contracts。
 * 框架装配点例外：apps/web/src/app.js、apps/server/src/app.js 允许 import 各模块的对外入口
 * （web 为 module.config.js，server 为 routes.js）—— 这是文档钦定的唯一装配处。
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import process from 'node:process';

const ROOT = process.cwd();
const MAX_LINES = 500;
const STORE_METHOD_ALLOWLIST = new Set(['registerSlice', 'subscribe', 'unsubscribe']);

/** @returns {string[]} 递归收集目录下指定后缀的文件（相对仓库根） */
function walk(dirRel, exts) {
  const dir = path.join(ROOT, dirRel);
  /** @type {string[]} */
  const out = [];
  let entries;
  try {
    entries = readdirSync(dir, { withFileTypes: true });
  } catch {
    return out;
  }
  for (const e of entries) {
    const rel = `${dirRel}/${e.name}`;
    if (e.isDirectory()) out.push(...walk(rel, exts));
    else if (exts.some((x) => e.name.endsWith(x))) out.push(rel);
  }
  return out.sort();
}

function relToAbs(rel) {
  return path.join(ROOT, rel);
}
function absToRel(abs) {
  return path.relative(ROOT, abs).split(path.sep).join('/');
}

/** 解析 packages/contracts/module-ids.js 中的模块 id 集合 */
function loadModuleIds() {
  try {
    const src = readFileSync(relToAbs('packages/contracts/module-ids.js'), 'utf8');
    return new Set([...src.matchAll(/['"]([a-z][\w-]*)['"]/g)].map((m) => m[1]));
  } catch {
    return new Set(['dashboard', 'notes', 'chat', 'settings']);
  }
}

/**
 * 判定一个 import 目标的归属。
 * @returns {{kind:'module',id:string}|{kind:'core'}|{kind:'shared'}|{kind:'contracts'}
 *   |{kind:'app-assembly'}|{kind:'other'}}
 */
function classify(absPath) {
  const p = absToRel(absPath);
  if (p.includes('packages/contracts/')) return { kind: 'contracts' };
  if (/\/apps\/web\/src\/shared\//.test(p)) return { kind: 'shared' };
  if (/\/apps\/(web|server)\/src\/core\//.test(p)) return { kind: 'core' };
  if (/\/apps\/web\/src\/layout\//.test(p)) return { kind: 'layout' };
  const m = p.match(/\/apps\/(web|server)\/src\/modules\/([^/]+)(?:\/(.*))?$/);
  if (m) return { kind: 'module', id: m[2], rest: m[3] ?? '', app: m[1] };
  if (/\/apps\/(web|server)\/src\/app\.js$/.test(p)) return { kind: 'app-assembly' };
  return { kind: 'other' };
}

/** 提取 JS 文件中的静态与动态 import 说明符及其行号 */
function collectImports(code) {
  /** @type {{spec:string,line:number}[]} */
  const found = [];
  const re = /(?:^|[\s;}])(?:import|export)\s[^;]*?from\s*['"]([^'"]+)['"]|(?:^|[\s;=])import\s*\(\s*['"]([^'"]+)['"]/g;
  let line = 1;
  let idx = 0;
  let match;
  while ((match = re.exec(code)) !== null) {
    const spec = match[1] ?? match[2];
    line += code.slice(idx, match.index).split('\n').length - 1;
    idx = match.index;
    if (spec) found.push({ spec, line: line + code.slice(idx, match.index).split('\n').length - 1 });
  }
  // 简化行号计算：重新按行扫描，保证行号准确
  found.length = 0;
  code.split('\n').forEach((text, i) => {
    const m1 = text.match(/from\s*['"]([^'"]+)['"]/);
    const m2 = text.match(/import\s*\(\s*['"]([^'"]+)['"]/);
    const spec = m1?.[1] ?? m2?.[1];
    if (spec) found.push({ spec, line: i + 1 });
  });
  return found;
}

function findLine(code, needle) {
  const i = code.indexOf(needle);
  if (i < 0) return 1;
  return code.slice(0, i).split('\n').length;
}

const moduleIds = loadModuleIds();
const webSrc = walk('apps/web/src', ['.js', '.css']);
const serverSrc = walk('apps/server/src', ['.js']);
const allSrc = [...webSrc.filter((f) => f.endsWith('.js')), ...serverSrc];
const violations = [];

const report = (rule, file, line, msg) => violations.push(`[${rule}] ${file}:${line} ${msg}`);

// ---- R1/R2/R9/R6：modules/** 逐文件检查 ----
for (const file of allSrc.filter((f) => f.includes('/src/modules/'))) {
  const code = readFileSync(relToAbs(file), 'utf8');
  const selfApp = file.startsWith('apps/web/') ? 'web' : 'server';
  const selfId = file.split('/src/modules/')[1].split('/')[0];

  for (const { spec, line } of collectImports(code)) {
    if (!spec.startsWith('.')) {
      const ok = selfApp === 'server' && /^hono(\/|$)/.test(spec);
      if (!ok) report('R9', file, line, `裸包导入 '${spec}' 不在依赖白名单内`);
      continue;
    }
    const targetAbs = path.resolve(path.dirname(relToAbs(file)), spec);
    const t = classify(targetAbs);
    if (t.kind === 'module') {
      if (t.app !== selfApp) {
        report('R1', file, line, `跨端引用了 ${t.app} 端模块 '${t.id}'`);
      } else if (t.id !== selfId) {
        if (t.rest !== 'public-api.js') {
          report('R1', file, line, `跨模块 import '${t.id}/${t.rest}' —— 仅 public-api.js 可被外部引用`);
        }
      } else {
        // 同模块：检查 views 子模块隔离
        const mView = file.match(/\/views\/([^/]+)\//);
        const tView = t.rest.match(/^views\/([^/]+)(?:\/|$)/);
        if (mView && tView && mView[1] !== tView[1]) {
          report('R2', file, line,
            `视图 '${mView[1]}' import 了兄弟视图 '${tView[1]}' 的内部文件 —— 请经由 state.js/api.js 协作`);
        }
      }
    } else if (t.kind === 'other' || t.kind === 'layout' || t.kind === 'app-assembly') {
      report('R1', file, line, `模块不得引用框架装配层/布局层之外的非白名单路径 '${absToRel(targetAbs)}'`);
    }
    // core / shared / contracts 一律放行
  }

  // R6 Store 命名空间（仅前端）
  if (selfApp === 'web') {
    for (const m of code.matchAll(/\bstore\.([A-Za-z_$][\w$]*)/g)) {
      const name = m[1];
      if (!STORE_METHOD_ALLOWLIST.has(name) && moduleIds.has(name) && name !== selfId) {
        report('R6', file, findLine(code, `store.${name}`),
          `越权访问他人切片 store.${name} —— 模块只能读写自己的命名空间`);
      }
    }
    for (const m of code.matchAll(/registerSlice\(\s*['"]([\w-]+)['"]/g)) {
      if (m[1] !== selfId) {
        report('R6', file, findLine(code, m[0]), `越权注册切片 '${m[1]}'（本模块 id 为 '${selfId}'）`);
      }
    }
  }
}

// ---- R3/R4/R5：全局卫生规则 ----
for (const file of webSrc.filter((f) => f.endsWith('.js'))) {
  const code = readFileSync(relToAbs(file), 'utf8');
  if (!file.includes('/core/api-client/')) {
    for (let i = 0; i < code.length; ) {
      const m = /\bfetch\s*\(/.exec(code.slice(i));
      if (!m) break;
      const at = i + m.index;
      report('R3', file, code.slice(0, at).split('\n').length, '裸 fetch() —— 前端只能经 core/api-client 发起请求');
      i = at + m[0].length;
    }
  }
  for (let i = 0; i < code.length; ) {
    const m = /\b(window\.)?(alert|confirm|prompt)\s*\(/.exec(code.slice(i));
    if (!m) break;
    const at = i + m.index;
    report('R5', file, code.slice(0, at).split('\n').length, `禁止使用 ${m[2]}()，请改用 shared/components/composed 的对话框组件`);
    i = at + m[0].length;
  }
}

for (const file of allSrc) {
  const isLoggerCore = /\/core\/logger\//.test(file);
  if (isLoggerCore) continue;
  const code = readFileSync(relToAbs(file), 'utf8');
  for (let i = 0; i < code.length; ) {
    const m = /\bconsole\.(log|debug|info|warn|error|trace)\s*\(/.exec(code.slice(i));
    if (!m) break;
    const at = i + m.index;
    report('R4', file, code.slice(0, at).split('\n').length, '裸 console.* —— 统一使用 createLogger() 记录日志');
    i = at + m[0].length;
  }
}

// ---- R7/R8：服务端分层与 SQL 参数化 ----
for (const file of serverSrc.filter((f) => f.includes('/src/modules/'))) {
  const code = readFileSync(relToAbs(file), 'utf8');
  const base = file.split('/').pop();

  for (const m of code.matchAll(/`[^`]*`/g)) {
    const tpl = m[0];
    if (/\$\{/.test(tpl) && /\b(select|insert|update|delete)\b/i.test(tpl)) {
      report('R7', file, findLine(code, tpl), 'SQL 模板字符串包含插值 —— 必须使用 ? 占位符 + params 数组');
    }
  }

  if (base === 'service.js' || base === 'routes.js') {
    if (code.includes('adapters/db')) {
      report('R8', file, findLine(code, 'adapters/db'), `${base} 不得引入 DB 适配器 —— 仅 repository.js 可访问数据`);
    }
    const dm = /\bdb\.(query|run|exec|transaction)\s*\(/.exec(code);
    if (dm) {
      report('R8', file, findLine(code, dm[0]), `${base} 出现 db.${dm[1]}() 直调 —— 数据访问必须下沉到 repository.js`);
    }
  }
}

// ---- R10 单文件行数上限 ----
for (const file of [...allSrc, ...webSrc.filter((f) => f.endsWith('.css')), ...walk('scripts', ['.mjs']), ...walk('packages', ['.js'])]) {
  const n = readFileSync(relToAbs(file), 'utf8').split('\n').length;
  if (n > MAX_LINES) report('R10', file, n, `文件共 ${n} 行，超过 ${MAX_LINES} 行硬性上限，请按 AGENTS.md § 12 拆分`);
}

if (violations.length > 0) {
  console.error(`\n❌ 模块边界检查失败（${violations.length} 处违规）：\n`);
  for (const v of violations) console.error('  ' + v);
  console.error('\n规则详见 ARCHITECTURE.md § 5.2 与 AGENTS.md § 15。\n');
  process.exit(1);
}
console.log(`✅ 模块边界检查通过（${allSrc.length} 个 JS 文件 + ${webSrc.filter((f) => f.endsWith('.css')).length} 个 CSS）`);
