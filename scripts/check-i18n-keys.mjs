#!/usr/bin/env node
/**
 * scripts/check-i18n-keys.mjs —— 多语言键完整性检查（AGENTS.md § 17）
 *
 * 扫描 apps/web/src 下全部 locales/ 目录（core/i18n 与各模块私有）：
 *  I1 同一目录内所有语言文件的文件名集合必须一致（不允许某语言缺整个文件）
 *  I2 同一目录内所有语言的扁平化点号键集合必须一致（不允许缺键、多余键）
 *
 * 语言清单不写死：以每个目录内实际存在的语言文件互相对照。
 * 尚无任何 locales 目录时（工程早期）直接通过，与样式检查的空目录语义一致。
 */
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import process from 'node:process';

const ROOT = process.cwd();

/** @returns {string[]} 递归收集 dirRel 下名为 locales 的目录（相对仓库根） */
function findLocalesDirs(dirRel) {
  const out = [];
  let entries;
  try {
    entries = readdirSync(path.join(ROOT, dirRel), { withFileTypes: true });
  } catch {
    return out;
  }
  for (const e of entries) {
    const rel = `${dirRel}/${e.name}`;
    if (!e.isDirectory()) continue;
    if (e.name === 'locales') out.push(rel);
    else out.push(...findLocalesDirs(rel));
  }
  return out.sort();
}

/** 把嵌套 JSON 对象展平为 { 'a.b.c': value } 形式 */
function flattenKeys(obj, prefix = '', into = new Set()) {
  for (const [key, value] of Object.entries(obj)) {
    const flatKey = prefix ? `${prefix}.${key}` : key;
    if (value !== null && typeof value === 'object' && !Array.isArray(value)) {
      flattenKeys(value, flatKey, into);
    } else {
      into.add(flatKey);
    }
  }
  return into;
}

const localesDirs = findLocalesDirs('apps/web/src');
const violations = [];
let fileCount = 0;
/** @type {Set<string>|null} 全仓库统一的语言文件清单（首个 locales 目录定义基准） */
let referenceLangs = null;

for (const dir of localesDirs) {
  /** @type {Map<string, Set<string>>} lang 文件名 → 展平键集合 */
  const perLang = new Map();
  let files;
  try {
    files = readdirSync(path.join(ROOT, dir)).filter((f) => f.endsWith('.json')).sort();
  } catch {
    violations.push(`[I0] ${dir} 目录存在但无法读取`);
    continue;
  }

  if (files.length === 0) {
    violations.push(`[I0] ${dir} 内没有任何语言 JSON 文件`);
    continue;
  }

  for (const file of files) {
    fileCount += 1;
    try {
      const parsed = JSON.parse(readFileSync(path.join(ROOT, dir, file), 'utf8'));
      perLang.set(file, flattenKeys(parsed));
    } catch (err) {
      violations.push(`[I0] ${dir}/${file} JSON 解析失败：${err instanceof Error ? err.message : String(err)}`);
    }
  }

  // I1：各目录的语言文件名集合必须一致（以首个扫描到的目录为基准）
  const langs = [...perLang.keys()];
  if (!referenceLangs) {
    referenceLangs = new Set(langs);
  } else {
    for (const missing of referenceLangs.difference(new Set(langs))) {
      violations.push(`[I1] ${dir} 缺少语言文件 '${missing}'`);
    }
    for (const extra of new Set(langs).difference(referenceLangs)) {
      violations.push(`[I2] ${dir} 存在多余语言文件 '${extra}'`);
    }
  }

  // 键集合以字典序最大的语言为基准逐对比对
  const baseFile = langs[0];
  const baseKeys = perLang.get(baseFile);
  for (const lang of langs.slice(1)) {
    const keys = perLang.get(lang);
    for (const missing of baseKeys.difference(keys)) {
      violations.push(`[I1] ${dir}/${lang} 缺少键 '${missing}'（基准：${baseFile}）`);
    }
    for (const extra of keys.difference(baseKeys)) {
      violations.push(`[I2] ${dir}/${lang} 存在多余键 '${extra}'（基准：${baseFile}）`);
    }
  }
}

if (violations.length > 0) {
  console.error(`\n❌ i18n 键完整性检查失败（${violations.length} 处）：\n`);
  for (const v of violations) console.error('  ' + v);
  console.error('\n规范详见 AGENTS.md § 17：各语言文件键集合必须完全一致。\n');
  process.exit(1);
}
console.log(`✅ i18n 键完整性检查通过（${localesDirs.length} 个 locales 目录 / ${fileCount} 个语言文件）`);
