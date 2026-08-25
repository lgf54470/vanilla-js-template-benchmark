#!/usr/bin/env node
/**
 * scripts/build-web.mjs —— 前端“构建”（ARCHITECTURE.md § 5.8，无打包器）。
 *
 * 策略：不转译、不合并、不做树摇，仅
 *   1. 拷贝 apps/web（src + public，不含 index.html 入口）与 packages 到 dist/web/static/，
 *      保持原始目录结构；
 *   2. 按“文件内容”做指纹化：每个 .js/.css/.mjs 文件以内容 sha1 前 8 位改名为
 *      name.<hash>.ext（.json 语言文件经模板串 URL 加载，保持原名），
 *      因此只有内容变化的文件才换 URL，浏览器一年 immutable 缓存不被整体击穿；
 *   3. 重写所有 JS 内的相对 import / new URL('./x.css', import.meta.url) 引用
 *      与 index.html 中的 /apps/ /packages/ 引用到指纹文件名；
 *   4. 产出体积报告（docs/perf 引用）。
 *
 * 缓存语义：/static/* immutable（1 年）；/index.html no-cache。
 */

import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = path.join(ROOT, 'dist/web');
const STATIC = path.join(DIST, 'static');

/** 需要内容指纹化的扩展名（JSON locale 经模板串 URL 加载，保持原名）。 */
const HASHABLE = new Set(['.js', '.css', '.mjs']);

function sha1(content) {
  return createHash('sha1').update(content).digest('hex').slice(0, 8);
}

/** 递归收集目录下全部文件 → Map<正斜杠相对路径, Buffer>（排除测试文件）。 */
function collectFiles(dir, prefix = '', out = new Map()) {
  for (const e of readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    const full = path.join(dir, e.name);
    const rel = prefix ? `${prefix}/${e.name}` : e.name;
    if (e.isDirectory()) collectFiles(full, rel, out);
    else if (e.isFile() && !e.name.endsWith('.test.js')) out.set(rel, readFileSync(full));
  }
  return out;
}

/**
 * 指纹化：返回 { nameMap: Map<原路径, 指纹路径>, contents: Map<指纹路径, Buffer> }。
 * 仅 HASHABLE 扩展名改名，其余保持原名。
 */
function fingerprint(files) {
  const nameMap = new Map();
  const contents = new Map();
  for (const [rel, buf] of files) {
    const ext = path.extname(rel).toLowerCase();
    const dir = path.posix.dirname(rel);
    const base = path.basename(rel, ext);
    const hashed = HASHABLE.has(ext)
      ? (dir === '.' ? `${base}.${sha1(buf)}${ext}` : `${dir}/${base}.${sha1(buf)}${ext}`)
      : rel;
    nameMap.set(rel, hashed);
    contents.set(hashed, buf);
  }
  return { nameMap, contents };
}

/**
 * 重写 JS 内容中的相对文件引用：
 *   - import/from/import() 的相对 .js/.mjs 说明符
 *   - new URL('./x.css', import.meta.url) 的 .css/.js/.mjs 说明符
 * 目标不存在时抛错（保证构建产物无悬挂引用）。
 */
function rewriteJs(content, fromRel, nameMap) {
  const replacer = (full, pre, quote, spec) => {
    const dir = path.posix.dirname(fromRel);
    const target = path.posix.normalize(path.posix.join(dir, spec));
    const hashed = nameMap.get(target);
    if (!hashed) {
      throw new Error(`build: 无法解析引用 ${spec}（来自 ${fromRel}），目标不在构建产物中`);
    }
    const oldBase = path.posix.basename(spec);
    const newBase = path.posix.basename(hashed);
    return `${pre}${quote}${spec.slice(0, spec.length - oldBase.length)}${newBase}${quote}`;
  };
  let out = content;
  // import/from/import()：相对 .js/.mjs
  out = out.replace(/(\b(?:from|import)\s*\(?\s*)(['"])(\.{1,2}\/[^'"]+\.(?:js|mjs))\2/g, replacer);
  // new URL('./x.css', import.meta.url)
  out = out.replace(/(new URL\(\s*)(['"])(\.{1,2}\/[^'"]+\.(?:css|js|mjs))\2/g, replacer);
  return out;
}

/** 收集产物目录体积报告。 */
function collectSizes(dir, sizes = {}) {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) collectSizes(full, sizes);
    else if (e.isFile()) {
      const rel = path.relative(DIST, full).split(path.sep).join('/');
      sizes[rel] = statSync(full).size;
    }
  }
  return sizes;
}

// 1. 清空旧产物并收集源文件（apps/web 与 packages）
rmSync(DIST, { recursive: true, force: true });
mkdirSync(DIST, { recursive: true });
const sources = new Map();
for (const [root, prefix] of [
  [path.join(ROOT, 'apps/web'), 'apps/web'],
  [path.join(ROOT, 'packages'), 'packages'],
]) {
  for (const [rel, buf] of collectFiles(root)) {
    if (prefix === 'apps/web' && rel === 'index.html') continue; // 入口不进 static 树
    sources.set(`${prefix}/${rel}`, buf);
  }
}

// 2. 指纹化（只对内容变化的文件换名）
const { nameMap, contents } = fingerprint(sources);

// 3. 写出 /static/<指纹路径>（JS 内容同步重写相对引用）
for (const [rel, buf] of contents) {
  let out = buf;
  if (rel.endsWith('.js') || rel.endsWith('.mjs')) {
    out = Buffer.from(rewriteJs(buf.toString('utf8'), rel, nameMap), 'utf8');
  }
  const target = path.join(STATIC, ...rel.split('/'));
  mkdirSync(path.dirname(target), { recursive: true });
  writeFileSync(target, out);
}

// 4. 重写 index.html 的 /apps/ /packages/ 引用为 /static/<指纹路径>
const indexSrc = path.join(ROOT, 'apps/web/index.html');
let html = readFileSync(indexSrc, 'utf8');
html = html.replace(/(\/(?:apps|packages)\/[^"')\s]+)/g, (m) => {
  const rel = m.slice(1);
  const hashed = nameMap.get(rel);
  if (!hashed) throw new Error(`build: index.html 引用了不存在的资源 ${m}`);
  return `/static/${hashed}`;
});
writeFileSync(path.join(DIST, 'index.html'), html);

// 5. 体积报告
const sizes = collectSizes(STATIC);
const totalJs = Object.entries(sizes)
  .filter(([k]) => k.endsWith('.js'))
  .reduce((sum, [, v]) => sum + v, 0);
const coreSharedLayout = Object.entries(sizes)
  .filter(([k]) => k.endsWith('.js') && (k.includes('/core/') || k.includes('/shared/') || k.includes('/layout/') || k.includes('main.') || k.includes('app.')))
  .reduce((sum, [, v]) => sum + v, 0);
const report = {
  totalJsBytes: totalJs,
  firstScreenJsBytes: coreSharedLayout,
  modules: Object.fromEntries(
    Object.entries(sizes)
      .filter(([k]) => k.includes('/modules/') && k.endsWith('.js'))
      .map(([k, v]) => [k, v]),
  ),
  generatedAt: new Date().toISOString(),
};
writeFileSync(path.join(ROOT, 'size-report.json'), JSON.stringify(report, null, 2));

console.log(`✔ 前端构建完成 → dist/web（指纹文件数=${contents.size}）`);
console.log(`  首屏 JS（core+shared+layout）: ${(coreSharedLayout / 1024).toFixed(1)} KB`);
console.log(`  总 JS: ${(totalJs / 1024).toFixed(1)} KB`);
