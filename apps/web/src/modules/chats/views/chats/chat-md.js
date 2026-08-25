/**
 * chat-md —— Markdown 渲染（零依赖，先转义后渲染，防 XSS）+ 代码语法高亮。
 *
 * 移植自参考项目 js/modules/chats/module.js 的「Markdown 渲染」节：
 * - inlineMd：行内图片/链接/粗体/斜体/删除线/自动链接；
 * - hl：轻量分词器高亮（tok-kw/str/num/com/fn/bool/tag/attr，样式在 chat.css）；
 * - md：块级解析（标题/分隔线/引用/列表/表格/代码块/行内代码）。
 */

import { esc, escAttr } from './chat-state.js';
import { iconSvg } from '../../../../shared/icons/index.js';

/* ---------- Markdown 渲染(零依赖,先转义后渲染,防 XSS) ---------- */
function safeUrl(u) {
  u = String(u || '');
  return /^(https?:|mailto:|data:image\/)/i.test(u) ? u : '';
}

function inlineMd(s) {
  s = String(s == null ? '' : s);
  // 图片 ![alt](url)
  s = s.replace(/!\[([^\]]*)\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g, (_, alt, url) => {
    url = safeUrl(url);
    return url ? '<img src="' + escAttr(url) + '" alt="' + escAttr(alt) + '" loading="lazy">' : esc(alt);
  });
  // 链接 [text](url)
  s = s.replace(/\[([^\]]+)\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g, (_, txt, url) => {
    url = safeUrl(url);
    return url ? '<a href="' + escAttr(url) + '" target="_blank" rel="noopener noreferrer">' + txt + '</a>' : txt;
  });
  // 粗体 / 斜体 / 删除线
  s = s.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  s = s.replace(/__([^_]+)__/g, '<strong>$1</strong>');
  s = s.replace(/(^|[^*])\*([^*\n]+)\*(?!\*)/g, '$1<em>$2</em>');
  s = s.replace(/(^|[^_])_([^_\n]+)_(?!_)/g, '$1<em>$2</em>');
  s = s.replace(/~~([^~]+)~~/g, '<del>$1</del>');
  // 自动链接 <http…>(转义后为 &lt;http…&gt;)
  s = s.replace(/&lt;(https?:\/\/[^\s&]+)&gt;/g, '<a href="$1" target="_blank" rel="noopener noreferrer">$1</a>');
  return s;
}

/* ---------- 代码语法高亮(零依赖轻量分词器) ---------- */
function normLang(lang) {
  const l = String(lang || '').toLowerCase().replace(/[\s_-]/g, '');
  const m = {
    js: 'js', javascript: 'js', mjs: 'js', cjs: 'js', node: 'js', jsx: 'js',
    ts: 'ts', typescript: 'ts', tsx: 'ts',
    py: 'py', python: 'py',
    json: 'json',
    bash: 'bash', sh: 'bash', shell: 'bash', zsh: 'bash',
    sql: 'sql', mysql: 'sql', pgsql: 'sql', postgresql: 'sql',
    css: 'css', scss: 'css', less: 'css',
    html: 'html', xml: 'html', svg: 'html', xhtml: 'html',
    go: 'go', golang: 'go',
    rust: 'rust', rs: 'rust',
    java: 'java', c: 'c', h: 'c', cpp: 'cpp', cc: 'cpp', cxx: 'cpp', hpp: 'cpp',
    cs: 'cs', csharp: 'cs', php: 'php', rb: 'rb', ruby: 'rb',
    yaml: 'yaml', yml: 'yaml', docker: 'docker', dockerfile: 'docker',
    md: 'md', markdown: 'md', plaintext: 'txt', text: 'txt', txt: 'txt',
  };
  return m[l] || 'txt';
}

const HL_KW = {
  js: 'const let var function return if else for while do switch case break continue new delete typeof instanceof in of class extends super import export from default try catch finally throw async await yield this void with debugger',
  ts: 'const let var function return if else for while do switch case break continue new delete typeof instanceof in of class extends super import export from default try catch finally throw async await yield this void type interface enum namespace declare readonly keyof infer never any unknown string number boolean symbol undefined satisfies as is',
  py: 'def return if elif else for while in not and or is import from as class try except finally raise with lambda yield global nonlocal pass break continue del assert async await',
  json: '',
  bash: 'if then else elif fi for while do done case esac in function return local export readonly echo exit set unset source shift trap',
  sql: 'select from where insert into values update set delete create table drop alter index join left right inner outer full on group by order having limit offset as and or not null is in like between exists union all distinct case when then end count sum avg min max',
  css: '',
  html: '',
  go: 'func return if else for range var const type struct interface map chan go select defer import package break continue fallthrough switch case default nil true false',
  rust: 'fn let mut return if else match for while loop in impl trait struct enum use mod pub crate self super where async await move ref const static type dyn as break continue true false',
  java: 'public private protected class interface extends implements return if else for while do switch case break continue new throw try catch finally import package static final void int long double float boolean char byte short abstract synchronized volatile transient this super null true false',
  c: 'return if else for while do switch case break continue struct typedef union enum sizeof static const volatile extern void int long double float char unsigned signed short auto register goto null true false',
  cpp: 'return if else for while do switch case break continue struct class typedef union enum sizeof static const volatile extern void int long double float char unsigned signed short auto register goto new delete this template typename namespace using public private protected virtual override nullptr true false',
  cs: 'public private protected class interface struct enum return if else for foreach while do switch case break continue new throw try catch finally using namespace static void int long double float bool char string decimal var async await get set this base null true false',
  php: 'function return if else elseif for foreach while do switch case break continue new class extends implements public private protected static final abstract interface trait namespace use echo print require include try catch finally throw as this null true false',
  rb: 'def return if elsif else unless for while do end class module require include extend new self nil true false begin rescue ensure case when then yield',
  yaml: 'true false null yes no on off',
  docker: 'from run cmd entrypoint copy add workdir env arg expose volume user label maintainer onbuild stopsignal healthcheck shell',
  md: '',
  txt: '',
};

const HL_BOOL = {
  js: 'true false null undefined NaN Infinity',
  ts: 'true false null undefined NaN Infinity',
  py: 'True False None',
  json: 'true false null',
  go: 'true false nil',
  rust: 'true false',
  java: 'true false null',
  c: 'true false null',
  cpp: 'true false nullptr',
  cs: 'true false null',
  php: 'true false null',
  rb: 'true false nil',
  yaml: 'true false null yes no on off',
};

function hl(src, lang) {
  const text = String(src == null ? '' : src);
  if (!text) return '';
  const l = normLang(lang);
  if (l === 'txt' || l === 'md') return esc(text);

  let commentRe;
  if (l === 'html') commentRe = /^<!--[\s\S]*?-->/;
  else if (l === 'css') commentRe = /^\/\*[\s\S]*?\*\//;
  else if (l === 'py' || l === 'bash' || l === 'rb' || l === 'yaml' || l === 'docker') commentRe = /^#[^\n]*/;
  else if (l === 'sql') commentRe = /^(?:--[^\n]*|\/\*[\s\S]*?\*\/)/;
  else commentRe = /^(?:\/\/[^\n]*|\/\*[\s\S]*?\*\/)/;

  const strRe = /^(?:"""[\s\S]*?"""|'''[\s\S]*?'''|"(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'|`(?:[^`\\]|\\.)*`)/;
  const numRe = /^(?:0[xX][0-9a-fA-F]+|0[bB][01]+|0[oO][0-7]+|(?:\d[\d_]*(?:\.\d+)?|\.\d+)(?:[eE][+-]?\d+)?)/;
  const kwList = HL_KW[l];
  const kwRe = kwList ? new RegExp('^(?:' + kwList.split(' ').join('|') + ')\\b') : null;
  let boolRe = null;
  const boolSet = HL_BOOL[l];
  if (boolSet) boolRe = new RegExp('^(?:' + boolSet.split(' ').join('|') + ')\\b');
  const fnRe = /^([A-Za-z_$][\w$]*)(?=\s*\()/;
  const isHtml = l === 'html';
  const isCss = l === 'css';

  let out = '';
  let i = 0;
  const n = text.length;
  while (i < n) {
    const chunk = text.slice(i);
    let m;
    if (isHtml) {
      let hcls = 'tok-tag';
      m = commentRe.exec(chunk);
      if (m) {
        hcls = 'tok-com';
      } else {
        m = /^(<\/?[a-zA-Z][\w-]*|\/?>)/.exec(chunk);
        if (!m) {
          m = /^[a-zA-Z-]+(?==)/.exec(chunk);
          if (m) hcls = 'tok-attr';
        }
        if (!m) {
          m = strRe.exec(chunk);
          if (m) hcls = 'tok-str';
        }
      }
      if (m) {
        out += '<span class="' + hcls + '">' + esc(m[0]) + '</span>';
        i += m[0].length;
        continue;
      }
    } else if (isCss) {
      let ccls = 'tok-num';
      m = commentRe.exec(chunk);
      if (m) {
        ccls = 'tok-com';
      } else {
        m = /^@[a-zA-Z-]+/.exec(chunk);
        if (m) ccls = 'tok-kw';
        if (!m) {
          m = /^[a-zA-Z-]+(?=\s*:)/.exec(chunk);
          if (m) ccls = 'tok-attr';
        }
        if (!m) {
          m = numRe.exec(chunk);
          if (m) ccls = 'tok-num';
        }
        if (!m) {
          m = strRe.exec(chunk);
          if (m) ccls = 'tok-str';
        }
      }
      if (m) {
        out += '<span class="' + ccls + '">' + esc(m[0]) + '</span>';
        i += m[0].length;
        continue;
      }
    } else {
      m = commentRe.exec(chunk);
      if (m) { out += '<span class="tok-com">' + esc(m[0]) + '</span>'; i += m[0].length; continue; }
      m = strRe.exec(chunk);
      if (m) { out += '<span class="tok-str">' + esc(m[0]) + '</span>'; i += m[0].length; continue; }
      m = numRe.exec(chunk);
      if (m) { out += '<span class="tok-num">' + esc(m[0]) + '</span>'; i += m[0].length; continue; }
      if (boolRe && (m = boolRe.exec(chunk))) { out += '<span class="tok-bool">' + esc(m[0]) + '</span>'; i += m[0].length; continue; }
      if (kwRe && (m = kwRe.exec(chunk))) { out += '<span class="tok-kw">' + esc(m[0]) + '</span>'; i += m[0].length; continue; }
      m = fnRe.exec(chunk);
      if (m) { out += '<span class="tok-fn">' + esc(m[1]) + '</span>'; i += m[1].length; continue; }
    }
    out += esc(chunk.charAt(0));
    i += 1;
  }
  return out;
}

/** 块级 markdown → HTML（代码块/行内代码先抽取占位，最后还原，避免转义破坏）。 */
export function md(src) {
  let text = String(src == null ? '' : src);
  // 1. 抽取代码块
  const fences = [];
  text = text.replace(/```([^\n`]*)\n?([\s\S]*?)```/g, (_, lang, code) => {
    fences.push({ lang: lang.trim(), code: code.replace(/\n$/, '') });
    return '\u0000F' + (fences.length - 1) + '\u0000';
  });
  // 2. 抽取行内代码
  const icodes = [];
  text = text.replace(/`([^`\n]+)`/g, (_, c) => {
    icodes.push(c);
    return '\u0001I' + (icodes.length - 1) + '\u0001';
  });
  // 3. 转义
  text = esc(text);

  // 4. 块级解析
  const lines = text.split('\n');
  const out = [];
  let para = [];
  let listType = null;

  const flushPara = () => {
    if (para.length) {
      out.push('<p>' + para.map(inlineMd).join('<br>') + '</p>');
      para = [];
    }
  };
  const closeList = () => {
    if (listType) {
      out.push('</' + listType + '>');
      listType = null;
    }
  };

  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    const h = /^(#{1,6})\s+(.*)$/.exec(line);
    if (h) {
      flushPara(); closeList();
      const lvl = h[1].length;
      out.push('<h' + lvl + '>' + inlineMd(h[2]) + '</h' + lvl + '>');
      i++; continue;
    }
    if (/^\s*(?:-{3,}|\*{3,}|_{3,})\s*$/.test(line)) {
      flushPara(); closeList(); out.push('<hr>'); i++; continue;
    }
    const bq = /^\s*&gt;\s?(.*)$/.exec(line);
    if (bq) {
      flushPara(); closeList();
      const q = [bq[1]];
      i++;
      while (i < lines.length) {
        const bq2 = /^\s*&gt;\s?(.*)$/.exec(lines[i]);
        if (!bq2) break;
        q.push(bq2[1]); i++;
      }
      out.push('<blockquote>' + q.map(inlineMd).join('<br>') + '</blockquote>');
      continue;
    }
    const ul = /^(\s*)[-*+]\s+(.*)$/.exec(line);
    const ol = /^(\s*)\d+[.)]\s+(.*)$/.exec(line);
    if (ul || ol) {
      flushPara();
      const type = ul ? 'ul' : 'ol';
      if (listType !== type) {
        closeList();
        listType = type;
        out.push('<' + type + '>');
      }
      out.push('<li>' + inlineMd((ul || ol)[2]) + '</li>');
      i++; continue;
    }
    // 表格
    if (/^\|.*\|$/.test(line) && i + 1 < lines.length && /^\|[\s:|-]+\|$/.test(lines[i + 1])) {
      flushPara(); closeList();
      const cellsOf = (l) =>
        l.replace(/^\s*\|/, '').replace(/\|\s*$/, '').split('|').map((c) => c.trim());
      const head = cellsOf(line);
      const rows = [];
      i += 2;
      while (i < lines.length && /^\|.*\|$/.test(lines[i])) {
        rows.push(cellsOf(lines[i])); i++;
      }
      out.push(
        '<table><thead><tr>' + head.map((c) => '<th>' + inlineMd(c) + '</th>').join('') +
        '</tr></thead><tbody>' +
        rows.map((r) => '<tr>' + r.map((c) => '<td>' + inlineMd(c) + '</td>').join('') + '</tr>').join('') +
        '</tbody></table>'
      );
      continue;
    }
    if (line.trim() === '') {
      flushPara(); closeList(); i++; continue;
    }
    para.push(line); i++;
  }
  flushPara(); closeList();

  let html = out.join('');
  // 5. 还原行内代码 / 代码块
  html = html.replace(/\u0001I(\d+)\u0001/g, (_, n) => '<code>' + esc(icodes[+n]) + '</code>');
  html = html.replace(/\u0000F(\d+)\u0000/g, (_, n) => {
    const f = fences[+n] || { code: '' };
    return (
      '<pre class="chat-codeblock">' +
      '<span class="chat-codeblock-lang">' + esc(f.lang || '') + '</span>' +
      '<button type="button" class="chat-code-copy" data-chat-code-copy>' + iconSvg('copy', 'size-3') + '</button>' +
      '<code>' + hl(f.code, f.lang) + '</code></pre>'
    );
  });
  return html;
}
