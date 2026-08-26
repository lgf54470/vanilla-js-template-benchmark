#!/usr/bin/env node
/**
 * scripts/check-style-literals.mjs —— 样式字面量静态检查（ARCHITECTURE.md § 5.3）
 *
 * 扫描 apps/web/src 下全部 .css：
 *  S1 禁止十六进制颜色字面量（颜色一律 hsl(var(--color-*)) 形式）
 *  S2 圆角/间距/字号属性禁止裸数值字面量（值必须含 var(--token)，或为合法的 0）
 *
 * 白名单（文档明确豁免）：
 *  - tokens*.css：design token 的唯一诞生地，字面量只允许出现在这里；
 *  - utilities.css：把 token 映射为类名的有限手工集合；
 *  - 浅色 :root 与 [data-theme='dark'] 两处作用域的变量集合一致性由
 *    本脚本附带校验（AGENTS.md § 7）。
 */
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import process from 'node:process';

const ROOT = process.cwd();
const SCAN_PROPS =
  /^(border-radius(?:-[a-z-]+)?|padding(?:-[a-z-]+)?|margin(?:-[a-z-]+)?|gap|row-gap|column-gap|font-size|inset(?:-[a-z-]+)?)$/;

/** @returns {string[]} */
function walk(dirRel) {
  const out = [];
  let entries;
  try {
    entries = readdirSync(path.join(ROOT, dirRel), { withFileTypes: true });
  } catch {
    return out;
  }
  for (const e of entries) {
    const rel = `${dirRel}/${e.name}`;
    if (e.isDirectory()) out.push(...walk(rel));
    else if (e.name.endsWith('.css')) out.push(rel);
  }
  return out.sort();
}

const files = walk('apps/web/src');
const violations = [];
const tokenScopes = new Map(); // css 文件 → Set(varName)，用于明暗两套一致性比对

for (const file of files) {
  const base = path.basename(file);
  const isTokenFile = /^tokens[\w.-]*\.css$/.test(base);
  const isUtilities = base === 'utilities.css';
  const raw = readFileSync(path.join(ROOT, file), 'utf8');
  // 去掉块注释再逐行处理，避免示例代码误报
  const code = raw.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '));

  if (isTokenFile) {
    // 收集各作用域声明的自定义属性名，稍后做明暗一致性校验
    let scope = ':root';
    code.split('\n').forEach((text, idx) => {
      const scopeM = text.match(/^(\[data-theme=['"][\w-]+['"]\]|:root[^{]*)\s*\{/);
      if (scopeM) scope = scopeM[1].includes('dark') ? 'dark' : 'light';
      if (scopeM || /^\s*[}\]]/.test(text)) {
        /* scope 已切换或即将离开 */
      }
      const varM = text.match(/^\s*(--[\w-]+)\s*:/);
      if (varM) {
        const set = tokenScopes.get(scope) ?? new Set();
        set.add(`${file}::${varM[1]}`);
        tokenScopes.set(scope, set);
      }
      void idx;
    });
    continue; // token 文件本身豁免字面量检查
  }

  code.split('\n').forEach((text, i) => {
    const lineNo = i + 1;
    // S1 十六进制颜色
    const hex = text.match(/#[0-9a-fA-F]{3,8}\b/);
    if (hex && !/--[\w-]+\s*:/.test(text)) {
      violations.push(`[S1] ${file}:${lineNo} 十六进制颜色字面量 '${hex[0]}' —— 请使用 hsl(var(--color-*))`);
    }
    // S2 属性值裸数值
    const decl = text.match(/([-\w]+)\s*:\s*([^;{}]+)/);
    if (decl && SCAN_PROPS.test(decl[1])) {
      const value = decl[2].trim();
      if (/^\d/.test(value) && !value.includes('var(')) {
        violations.push(
          `[S2] ${file}:${lineNo} '${decl[1]}: ${value}' 含裸数值 —— 圆角/间距/字号必须使用 var(--token)`,
        );
      }
    }
  });
}

// 明暗主题变量集合一致性（AGENTS.md § 7：遗漏任一作用域会被拦截）
const light = new Set([...(tokenScopes.get('light') ?? [])].map((v) => v.split('::')[1]));
const dark = new Set([...(tokenScopes.get('dark') ?? [])].map((v) => v.split('::')[1]));
for (const name of light)
  if (!dark.has(name)) violations.push(`[S3] design token '${name}' 在 [data-theme='dark'] 缺失取值`);
for (const name of dark)
  if (!light.has(name)) violations.push(`[S3] design token '${name}' 在浅色 :root 缺失取值`);

if (violations.length > 0) {
  console.error(`\n❌ 样式字面量检查失败（${violations.length} 处）：\n`);
  for (const v of violations) console.error('  ' + v);
  console.error('\n规范详见 ARCHITECTURE.md § 5.3 与 AGENTS.md § 7。\n');
  process.exit(1);
}
console.log(`✅ 样式字面量检查通过（${files.length} 个 CSS 文件，token 明暗一致性 OK）`);
