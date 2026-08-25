/**
 * core/logger —— 前端分级彩色日志器（ARCHITECTURE.md § 6.6，与后端接口一致）。
 *
 * 浏览器端用 console.%c CSS 实现与终端 ANSI 等价的颜色语义；
 * 文件/函数/行号从调用栈解析（不打包，栈帧与源码一致）。
 * 本文件是前端唯一允许直接使用 console.* 的地方（边界检查脚本豁免 core/logger）。
 */

const LEVELS = { trace: 10, debug: 20, info: 30, warn: 40, error: 50, fatal: 60 };

const STYLES = {
  trace: 'color:#8b8b8b',
  debug: 'color:#06b6d4',
  info: 'color:#16a34a',
  warn: 'color:#eab308',
  error: 'color:#ef4444',
  fatal: 'color:#fff;background:#dc2626;font-weight:bold',
  dim: 'color:#71717a',
};

/** 字符串 → [0,360) 色相（模块高亮，同模块同色）。 */
export function hashHue(str) {
  let h = 0;
  for (let i = 0; i < str.length; i += 1) h = (h * 31 + str.charCodeAt(i)) >>> 0;
  return h % 360;
}

/** 从 Error.stack 解析首个业务调用帧（跳过 logger 自身）。 */
export function parseCallFrame(stack, selfFile = 'logger') {
  if (!stack) return { file: '?', fn: '?', line: '?', col: '?' };
  const lines = stack.split('\n').slice(1);
  for (const raw of lines) {
    const line = raw.trim();
    if (line.includes(selfFile)) continue;
    // 浏览器：at fn (file:///.../x.js:12:34)；Node：at fn (file:///.../x.js:12:34)
    const m = line.match(/at\s+(?:([^\s(]+)\s+\()?([^()]+?):(\d+):(\d+)\)?$/);
    if (m) {
      return { file: m[2].split('/').pop(), fn: m[1] || '<anonymous>', line: m[3], col: m[4] };
    }
  }
  return { file: '?', fn: '?', line: '?', col: '?' };
}

// 调用栈解析缓存：同一调用点的栈字符串恒定，按栈缓存解析结果，
// 避免每条日志都 new Error() + 正则解析。
const FRAME_CACHE = new Map();
const FRAME_CACHE_MAX = 512;

function frameFor(stack) {
  if (!stack) return { file: '?', fn: '?', line: '?', col: '?' };
  let frame = FRAME_CACHE.get(stack);
  if (!frame) {
    frame = parseCallFrame(stack, 'logger');
    if (FRAME_CACHE.size >= FRAME_CACHE_MAX) FRAME_CACHE.delete(FRAME_CACHE.keys().next().value);
    FRAME_CACHE.set(stack, frame);
  }
  return frame;
}

/** 附加字段序列化（对象 JSON 压缩）。 */
function formatFields(fields) {
  if (!fields || typeof fields !== 'object') return '';
  const parts = [];
  for (const [key, value] of Object.entries(fields)) {
    if (value === undefined || value === null) continue;
    parts.push(`${key}=${typeof value === 'object' ? safeJson(value) : String(value)}`);
  }
  return parts.length ? ` ${parts.join(' ')}` : '';
}

function safeJson(value) {
  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
}

function resolveLevel() {
  const v = window.__LOG_LEVEL__;
  if (v && LEVELS[v.toLowerCase()]) return LEVELS[v.toLowerCase()];
  const host = location.hostname;
  return host === 'localhost' || host === '127.0.0.1' ? LEVELS.debug : LEVELS.info;
}

/**
 * @param {{ app?: string; module?: string; level?: number }} [opts]
 */
export function createLogger({ app = 'web', module = '', level } = {}) {
  const threshold = level ?? resolveLevel();
  const hue = hashHue(module);
  const moduleStyle = `color:hsl(${hue} 70% 55%);font-weight:bold`;

  function write(lvlName, message, fields) {
    if (LEVELS[lvlName] < threshold) return;
    const frame = frameFor(new Error().stack);
    const now = new Date();
    const time = now.toTimeString().slice(0, 8) + `.${String(now.getMilliseconds()).padStart(3, '0')}`;
    const prefix = `[${time}] [${lvlName.toUpperCase().padEnd(5)}] [${module || 'app'}] [${frame.file}] [${frame.fn}]`;
    const text = `${prefix} ${message}${formatFields(fields)}`;
    const args = [
      `%c${text}`,
      `${STYLES[lvlName] || ''};${lvlName === 'info' ? moduleStyle : ''}`,
    ];
    const consoleFn = lvlName === 'error' || lvlName === 'fatal' ? console.error : lvlName === 'warn' ? console.warn : console.log;
    consoleFn(...args);
  }

  return {
    trace: (msg, fields) => write('trace', msg, fields),
    debug: (msg, fields) => write('debug', msg, fields),
    info: (msg, fields) => write('info', msg, fields),
    warn: (msg, fields) => write('warn', msg, fields),
    error: (msg, err, fields) => write('error', `${msg}${err ? ` — ${err.message ?? err}` : ''}`, fields),
    fatal: (msg, err, fields) => write('fatal', `${msg}${err ? ` — ${err.message ?? err}` : ''}`, fields),
  };
}
