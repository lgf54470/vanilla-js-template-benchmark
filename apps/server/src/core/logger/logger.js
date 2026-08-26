/**
 * core/logger/logger.js —— 服务端分级彩色日志器（ARCHITECTURE.md § 6.6）
 *
 * 特性：
 *  - 级别过滤 trace<debug<info<warn<error<fatal，默认随 NODE_ENV 取值；
 *  - 自动从调用栈解析 file/function/line（生产不打包，栈帧与源码物理一致），
 *    跳过 logger 自身帧与 node 内部帧；
 *  - 终端 ANSI 颜色：级别固定色 + 模块名按哈希取调色板颜色；
 *  - 敏感字段自动脱敏（password/token/api key 等），红线见 AGENTS.md § 9。
 */

const LEVELS = Object.freeze({ trace: 10, debug: 20, info: 30, warn: 40, error: 50, fatal: 60 });

const ANSI = Object.freeze({
  reset: '\u001B[0m',
  dim: '\u001B[2m',
  bold: '\u001B[1m',
  red: '\u001B[31m',
  green: '\u001B[32m',
  yellow: '\u001B[33m',
  blue: '\u001B[34m',
  magenta: '\u001B[35m',
  cyan: '\u001B[36m',
  white: '\u001B[37m',
  bgRed: '\u001B[41m',
});

/** 级别 → [标签文本, 颜色码] */
const LEVEL_STYLE = Object.freeze({
  trace: ['TRACE', ANSI.dim],
  debug: ['DEBUG', ANSI.cyan],
  info: ['INFO ', ANSI.green],
  warn: ['WARN ', ANSI.yellow],
  error: ['ERROR', ANSI.red],
  fatal: ['FATAL', `${ANSI.bgRed}${ANSI.white}${ANSI.bold}`],
});

/** 模块名颜色哈希调色板 */
const PALETTE = [ANSI.cyan, ANSI.magenta, ANSI.blue, ANSI.yellow, ANSI.green, ANSI.white];

const SENSITIVE_KEY = /(password|passwd|secret|token|api[-_]?key|apikey|authorization|credential|hash)/i;
const MAX_REDACT_DEPTH = 6;

/** 深度遍历并脱敏敏感键值；返回新对象，不改动入参 */
export function redact(value, depth = 0) {
  if (depth > MAX_REDACT_DEPTH) return '[DEPTH_LIMIT]';
  if (Array.isArray(value)) return value.map((v) => redact(v, depth + 1));
  if (value && typeof value === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(value)) {
      out[k] = SENSITIVE_KEY.test(k) ? '[REDACTED]' : redact(v, depth + 1);
    }
    return out;
  }
  return value;
}

function hashString(text) {
  let h = 0;
  for (let i = 0; i < text.length; i += 1) h = (h * 31 + text.charCodeAt(i)) | 0;
  return Math.abs(h);
}

function moduleColor(moduleName) {
  return PALETTE[hashString(moduleName || '') % PALETTE.length];
}

function formatTime(date) {
  const p = (n, w = 2) => String(n).padStart(w, '0');
  return `${p(date.getHours())}:${p(date.getMinutes())}:${p(date.getSeconds())}.${p(date.getMilliseconds(), 3)}`;
}

/**
 * 解析调用栈：跳过 logger 自身帧与 node 内部帧，
 * 取第一条业务代码帧。返回 { file, fn } 或 null。
 */
function resolveCallerFrame() {
  const stack = new Error().stack ?? '';
  for (const line of stack.split('\n')) {
    if (/node:internal/.test(line)) continue;
    if (/core[/\\]logger[/\\]logger\.js/.test(line)) continue;
    const m = line.match(/^\s*at\s+(?:(.+?)\s+\()?([^()]+?):(\d+):\d+\)?$/);
    if (!m) continue;
    const file = m[2].split(/[/\\]/).pop();
    return { file, fn: m[1] ?? '<anonymous>' };
  }
  return null;
}

function serializeMeta(meta) {
  if (!meta) return '';
  const safe = redact(meta);
  return Object.entries(safe)
    .map(([k, v]) => ` ${k}=${typeof v === 'object' ? JSON.stringify(v) : String(v)}`)
    .join('');
}

function resolveLevel(explicit) {
  if (explicit && LEVELS[explicit] !== undefined) return LEVELS[explicit];
  const fromEnv = process.env.LOG_LEVEL;
  if (fromEnv && LEVELS[fromEnv] !== undefined) return LEVELS[fromEnv];
  return process.env.NODE_ENV === 'production' ? LEVELS.info : LEVELS.debug;
}

/**
 * @param {{ app?: string, module?: string, level?: string }} options
 */
export function createLogger(options = {}) {
  const { app = 'server', module: moduleName = '-', level } = options;
  const threshold = resolveLevel(level);
  const modColor = moduleColor(moduleName);

  function emit(levelName, message, errOrMeta, maybeMeta) {
    const num = LEVELS[levelName];
    if (num < threshold) return;
    /** @type {Error|undefined} */
    let err;
    /** @type {Record<string, unknown>|undefined} */
    let meta;
    if (errOrMeta instanceof Error) {
      err = errOrMeta;
      meta = maybeMeta;
    } else if (errOrMeta && typeof errOrMeta === 'object') {
      meta = errOrMeta;
    }

    const caller = resolveCallerFrame();
    const [label, color] = LEVEL_STYLE[levelName];
    const parts = [
      `${ANSI.dim}[${formatTime(new Date())}]${ANSI.reset}`,
      `${color}[${label}]${ANSI.reset}`,
      `${ANSI.dim}[${app}]${ANSI.reset}`,
      `${modColor}[${moduleName}]${ANSI.reset}`,
      `${ANSI.dim}[${caller?.file ?? '-'}]${ANSI.reset}`,
      `${ANSI.dim}[${caller?.fn ?? '-'}]${ANSI.reset}`,
      String(message),
    ];
    const line = parts.join(' ') + serializeMeta(meta);

    // warn 及以上走 stderr，其余走 stdout
    const sink = num >= LEVELS.warn ? process.stderr : process.stdout;
    if (err) {
      const stackText = String(err.stack ?? err.message)
        .split('\n')
        .map((l) => `${ANSI.red}${ANSI.dim}  ${l}${ANSI.reset}`)
        .join('\n');
      sink.write(`${line}\n${stackText}\n`);
    } else {
      sink.write(`${line}\n`);
    }
  }

  return {
    trace: (msg, a, b) => emit('trace', msg, a, b),
    debug: (msg, a, b) => emit('debug', msg, a, b),
    info: (msg, a, b) => emit('info', msg, a, b),
    warn: (msg, a, b) => emit('warn', msg, a, b),
    error: (msg, a, b) => emit('error', msg, a, b),
    fatal: (msg, a, b) => emit('fatal', msg, a, b),
    /** 派生共享级别/颜色的子日志器 */
    child: (overrides) => createLogger({ app, module: moduleName, level, ...overrides }),
  };
}
