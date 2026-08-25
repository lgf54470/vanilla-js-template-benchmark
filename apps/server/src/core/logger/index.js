/**
 * core/logger —— 服务端分级彩色日志器（ARCHITECTURE.md § 6.6）。
 *
 * - 级别：trace < debug < info < warn < error < fatal
 * - 输出格式：[HH:MM:SS.mmm] [LEVEL] [app] [module] [file] [function] message k=v ...
 * - 文件/函数/行号从调用栈自动解析（生产不打包，栈帧与源码物理位置一致）。
 * - 模块名做颜色哈希，同模块在本次进程运行中始终同一高亮色。
 * - 禁止输出敏感信息：提供 redact() 对 password/token/apiKey/secret 类字段脱敏。
 *
 * 注意：本文件是唯一允许直接使用 console.* 的地方（边界检查脚本豁免 core/logger）。
 */

const LEVELS = { trace: 10, debug: 20, info: 30, warn: 40, error: 50, fatal: 60 };
const LEVEL_NAMES = Object.keys(LEVELS);

/** ANSI 颜色（终端）。 */
const COLORS = {
  trace: '\u001b[90m', // 灰
  debug: '\u001b[36m', // 青
  info: '\u001b[32m', // 绿
  warn: '\u001b[33m', // 黄
  error: '\u001b[31m', // 红
  fatal: '\u001b[41m\u001b[97m', // 红底白字
  reset: '\u001b[0m',
  dim: '\u001b[2m',
};

/** 把字符串哈希为 [0, 360) 的色相角，用于模块高亮。 */
export function hashHue(str) {
  let h = 0;
  for (let i = 0; i < str.length; i += 1) {
    h = (h * 31 + str.charCodeAt(i)) >>> 0;
  }
  return h % 360;
}

/** 模块色：HSL 高饱和中等亮度。 */
function moduleColor(module) {
  return `\u001b[38;2;${hslToRgb(hashHue(module), 70, 55).join(';')}m`;
}

/** HSL → RGB（0-255），用于 24 位真彩 ANSI。 */
function hslToRgb(h, s, l) {
  const sn = s / 100;
  const ln = l / 100;
  const c = (1 - Math.abs(2 * ln - 1)) * sn;
  const hp = h / 60;
  const x = c * (1 - Math.abs((hp % 2) - 1));
  let r = 0;
  let g = 0;
  let b = 0;
  if (hp < 1) [r, g, b] = [c, x, 0];
  else if (hp < 2) [r, g, b] = [x, c, 0];
  else if (hp < 3) [r, g, b] = [0, c, x];
  else if (hp < 4) [r, g, b] = [0, x, c];
  else if (hp < 5) [r, g, b] = [x, 0, c];
  else [r, g, b] = [c, 0, x];
  const m = ln - c / 2;
  return [Math.round((r + m) * 255), Math.round((g + m) * 255), Math.round((b + m) * 255)];
}

/**
 * 从 Error().stack 解析调用帧：跳过 logger 自身帧，返回第一个业务代码帧。
 * 兼容浏览器（`at fn (file:line:col)`）与 Node（`at fn (file:///...:line:col)`）。
 * 返回 { file, fn, line, col }。
 */
export function parseCallFrame(stack, selfFile = 'logger') {
  if (!stack) return { file: '?', fn: '?', line: '?', col: '?' };
  const lines = stack.split('\n').slice(1);
  for (const raw of lines) {
    const line = raw.trim();
    if (!line || line.startsWith('at ')) {
      const isSelf = line.includes(selfFile) && !line.includes(`index.test`);
      if (isSelf) continue;
    }
    // 形如：at fn (file:///path/file.js:12:34) 或 at file:///path/file.js:12:34
    const m = line.match(/at\s+(?:([^\s(]+)\s+\()?([^()]+?):(\d+):(\d+)\)?$/);
    if (m) {
      const file = m[2].split('/').pop();
      return { file: file || '?', fn: m[1] || '<anonymous>', line: m[3], col: m[4] };
    }
  }
  return { file: '?', fn: '?', line: '?', col: '?' };
}

// 调用栈解析缓存：同一调用点的栈字符串恒定，按栈字符串缓存解析结果，
// 避免每条日志都 new Error() 后做正则解析（访问日志/业务日志每请求多次命中）。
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

/** 附加字段序列化：primitive 直接输出，对象 JSON 压缩，含敏感 key 时先脱敏。 */
export function formatFields(fields) {
  if (!fields || typeof fields !== 'object') return '';
  const parts = [];
  for (const [key, value] of Object.entries(fields)) {
    if (value === undefined || value === null) continue;
    let out;
    if (SENSITIVE_KEY_RE.test(key)) out = '[REDACTED]'; // 顶层字符串字段同样脱敏（如 ip）
    else if (typeof value === 'object') out = safeJson(value);
    else out = String(value);
    parts.push(`${key}=${out}`);
  }
  return parts.length ? ` ${parts.join(' ')}` : '';
}

/**
 * 敏感字段名匹配（AGENTS.md § 9：密码/token/API Key/密钥/IP 严禁进日志）。
 * ip 用 \b 边界避免误伤 skip/trip 等普通字段。
 */
export const SENSITIVE_KEY_RE = /password|passwd|token|api[-_]?key|secret|authorization|cookie|\bip\b/i;

/** 敏感字段脱敏（AGENTS.md § 9：密码/token/API Key/密钥/IP 严禁进日志）。 */
export function redact(obj) {
  if (!obj || typeof obj !== 'object') return obj;
  const out = {};
  for (const [key, value] of Object.entries(obj)) {
    if (SENSITIVE_KEY_RE.test(key)) out[key] = '[REDACTED]';
    else if (value && typeof value === 'object') out[key] = redact(value);
    else out[key] = value;
  }
  return out;
}

function safeJson(value) {
  try {
    return JSON.stringify(redact(value));
  } catch {
    return String(value);
  }
}

/** 取日志级别阈值：环境变量 LOG_LEVEL，非法值回落 info。 */
export function resolveLevel(envLogLevel) {
  const v = envLogLevel ? String(envLogLevel).toLowerCase() : '';
  return LEVELS[v] ?? LEVELS.info;
}

/**
 * 创建日志器。
 * @param {{ app?: string; module?: string; level?: number }} opts
 */
export function createLogger({ app = 'server', module = '', level } = {}) {
  const threshold = level ?? resolveLevel(process.env?.LOG_LEVEL);
  const hue = moduleColor(module);

  function write(lvlName, message, fields = {}, err) {
    if (LEVELS[lvlName] < threshold) return;
    const frame = frameFor(new Error().stack);
    const now = new Date();
    const time = now.toTimeString().slice(0, 8) + `.${String(now.getMilliseconds()).padStart(3, '0')}`;
    const prefix =
      `${COLORS.dim}[${time}]${COLORS.reset} ${COLORS[lvlName]}[${lvlName.toUpperCase().padEnd(5)}]${COLORS.reset}` +
      ` ${hue}[${module || 'app'}]${COLORS.reset}` +
      `${COLORS.dim} [${app}] [${frame.file}] [${frame.fn}]${COLORS.reset}`;
    const extra = formatFields(fields);
    let text = `${prefix} ${message}${extra}`;
    if (err) text += `\n${COLORS.dim}${String(err?.stack ?? err)}${COLORS.reset}`;
    const consoleFn = lvlName === 'fatal' || lvlName === 'error' ? console.error : lvlName === 'warn' ? console.warn : console.log;
    consoleFn(text);
  }

  return {
    trace: (msg, fields) => write('trace', msg, fields),
    debug: (msg, fields) => write('debug', msg, fields),
    info: (msg, fields) => write('info', msg, fields),
    warn: (msg, fields, err) => write('warn', msg, fields, err),
    error: (msg, err, fields) => write('error', msg, fields ?? {}, err),
    fatal: (msg, err, fields) => write('fatal', msg, fields ?? {}, err),
  };
}

/** 静默日志器（测试用）。 */
export function createNullLogger() {
  const noop = () => {};
  return { trace: noop, debug: noop, info: noop, warn: noop, error: noop, fatal: noop };
}

export { LEVELS, LEVEL_NAMES };
