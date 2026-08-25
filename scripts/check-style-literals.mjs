#!/usr/bin/env node
/**
 * scripts/check-style-literals.mjs —— 硬编码样式字面量检查（ARCHITECTURE.md § 5.3 / AGENTS.md § 7）。
 *
 * 规则：
 * 1. 十六进制颜色（#rrggbb / #rgb）全库禁止（含注释外的任意位置）。
 * 2. border-radius / padding / margin / gap / font-size 属性值禁止裸 px 数值
 *    （0 与 calc(var(--x) ...) 允许；tokens*.css 作为 token 定义源豁免）。
 * 3. 颜色值必须是 hsl(var(--color-*)) 形式；禁止手写数值型 hsl()/rgb()（tokens 豁免）。
 * 4. tokens.css 中 :root 与 [data-theme='dark'] 的 --color-* 变量名集合必须一致
 *    （AGENTS.md § 7：浅色/深色两处补全取值，遗漏任一处即失败）。
 * 5. utilities.css 允许“看起来像字面量”的类名（如 .gap-2），但属性值仍须使用 var()。
 *
 * 例外：apps/web/src/shared/styles/design-system/ 目录为参考项目（html-template）
 * Tailwind v4 构建产物（app.css/patch.css）的 vendored 副本，非手写代码，
 * 整体豁免（见 docs/decisions/ADR-0009-port-html-template-design-system.md）。
 */

import { readFileSync, readdirSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CSS_ROOT = path.join(ROOT, 'apps/web/src');
// vendored 设计系统产物（参考项目构建产物），豁免字面量检查
const VENDORED_DIR = path.join(CSS_ROOT, 'shared/styles/design-system');
const errors = [];

function err(file, message) {
  errors.push(`${path.relative(ROOT, file).split(path.sep).join('/')}: ${message}`);
}

/** 收集 .css 文件。 */
function collectCss(dir, out = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) collectCss(full, out);
    else if (entry.name.endsWith('.css') && !isVendored(full)) out.push(full);
  }
  return out;
}

/** 是否为 vendored 设计系统产物（app.css / patch.css）。 */
function isVendored(file) {
  return file.startsWith(VENDORED_DIR + path.sep);
}

/** 去掉注释（保留字符串内注释标记不处理，本项目 CSS 无该场景）。 */
function stripComments(css) {
  return css.replace(/\/\*[\s\S]*?\*\//g, '');
}

/** 提取指定作用域块 { ... } 内定义的变量名集合。 */
function extractVarsInBlock(css, blockStartRe) {
  const m = css.match(blockStartRe);
  if (!m) return new Set();
  const start = m.index + m[0].length;
  // 从块起始匹配到第一个配平的大括号
  let depth = 1;
  let i = start;
  while (i < css.length && depth > 0) {
    if (css[i] === '{') depth += 1;
    else if (css[i] === '}') depth -= 1;
    i += 1;
  }
  const block = css.slice(start, i - 1);
  const vars = new Set();
  const re = /(--[\w.-]+)\s*:/g;
  let vm;
  while ((vm = re.exec(block)) !== null) vars.add(vm[1]);
  return vars;
}

const files = collectCss(CSS_ROOT);
let tokensFile = null;

for (const file of files) {
  const basename = path.basename(file);
  const isTokens = basename.startsWith('tokens');
  if (isTokens) tokensFile = file;
  const css = stripComments(readFileSync(file, 'utf8'));

  // 1. 十六进制颜色
  const hexRe = /#[0-9a-fA-F]{3,8}\b/g;
  let hm;
  while ((hm = hexRe.exec(css)) !== null) {
    err(file, `硬编码颜色字面量 ${hm[0]}（使用 hsl(var(--color-*))）`);
  }

  // 2. 间距/圆角/字号裸 px
  const propRe = /\b(border-radius|padding|margin|gap|font-size)(?:-(?:top|right|bottom|left|block|inline|start|end|tl|tr|bl|br|x|y))?\s*:\s*([^;{}]+)/g;
  let pm;
  while ((pm = propRe.exec(css)) !== null) {
    const value = pm[2].trim();
    if (isTokens) continue; // token 定义源豁免
    if (/^\s*0\s*$/.test(value)) continue;
    if (/\b\d+(\.\d+)?px\b/.test(value)) {
      err(file, `属性 ${pm[1].trim()} 使用裸 px 数值 "${value}"（使用 var(--space-*) / var(--radius*)）`);
    }
  }

  // 3. 数值型 hsl()/rgb()（非 var 引用）
  if (!isTokens) {
    const colorFnRe = /\b(?:hsl|hsla|rgb|rgba)\(\s*[^v)]/g;
    let cm;
    while ((cm = colorFnRe.exec(css)) !== null) {
      const snippet = css.slice(cm.index, cm.index + 40).split('\n')[0];
      err(file, `颜色函数未引用 token：${snippet.trim()}（使用 hsl(var(--color-*))）`);
    }
  }
}

// 4. tokens 浅色/深色变量一致性
if (tokensFile) {
  const css = stripComments(readFileSync(tokensFile, 'utf8'));
  const rootVars = extractVarsInBlock(css, /:root\s*\{/);
  const darkVars = extractVarsInBlock(css, /\[data-theme='dark'\]\s*\{/);
  const missing = [...rootVars].filter((v) => v.startsWith('--color-') && !darkVars.has(v));
  for (const v of missing) {
    err(tokensFile, `[data-theme='dark'] 缺少 ${v}（浅色/深色两处必须同时补全）`);
  }
  const strayDark = [...darkVars].filter((v) => v.startsWith('--color-') && !rootVars.has(v));
  for (const v of strayDark) {
    err(tokensFile, `:root 缺少 ${v}（深色定义了但浅色没有）`);
  }
}

if (errors.length > 0) {
  for (const e of errors) console.error(`✖  ${e}`);
  console.error(`\n样式字面量检查失败：${errors.length} 个问题`);
  process.exit(1);
}
console.log('✔ 样式字面量检查通过');
