/**
 * core/api-client —— 唯一允许发起 fetch 的前端入口（ARCHITECTURE.md § 5.7）。
 *
 * 职责：
 * - 自动注入 X-Auth-Password（会话令牌）与 X-Trace-Id；
 * - 统一错误归一化：非 2xx → 带 code/message/traceId 的 ApiError；
 * - 401 时广播 auth:session-expired（由 layout 监听跳登录页）；
 * - 会话存储策略（ARCHITECTURE.md § 6.4）：固定时长 → localStorage；
 *   'browser'（直到下次打开）→ sessionStorage（关浏览器即失效）。
 *
 * 模块代码禁止直接读写 localStorage/sessionStorage（边界检查拦截），
 * 一切会话操作都经由本文件。
 */

const SESSION_KEY = 'auth.session';
const UNTIL_BROWSER_CLOSE = 'browser';

/** GET 响应缓存默认 TTL 与上限（stale-while-revalidate，见 request()）。 */
const GET_CACHE_TTL_MS = 30_000;
const GET_CACHE_MAX = 100;

/**
 * 写操作 → 受影响缓存前缀（集合级失效）。
 * notes/chat 的写同时会使 dashboard 聚合失效；settings 写只影响自身前缀。
 */
const WRITE_INVALIDATIONS = [
  { match: '/api/notes', invalidates: ['/api/notes'] },
  { match: '/api/chat', invalidates: ['/api/chat'] },
  { match: '/api/settings', invalidates: ['/api/settings'] },
];

export class ApiError extends Error {
  constructor(code, message, traceId, status) {
    super(message);
    this.name = 'ApiError';
    this.code = code;
    this.traceId = traceId;
    this.status = status;
  }
}

export function createApiClient({ baseUrl = '', storage, eventBus, logger, fetchImpl = fetch, getCacheTtlMs = GET_CACHE_TTL_MS, getCacheMax = GET_CACHE_MAX, now = Date.now } = {}) {
  const local = storage ?? window.localStorage;
  const session = storage ?? window.sessionStorage;
  const bus = eventBus ?? { emit: () => {} };
  let sessionExpiredEmitted = false;

  // ---------- GET 响应缓存（stale-while-revalidate） ----------
  /** @type {Map<string, { value: unknown; expiresAt: number }>} */
  const getCache = new Map();
  /** @type {Map<string, Promise<unknown>>} 未命中并发请求去重 */
  const inflight = new Map();

  function cacheKey(path) {
    return `${baseUrl}${path}`;
  }

  /** 取缓存：{ hit, fresh, value }。fresh=false 表示已过期（stale）。 */
  function cacheGet(key) {
    const entry = getCache.get(key);
    if (!entry) return { hit: false };
    return entry.expiresAt > now()
      ? { hit: true, fresh: true, value: entry.value }
      : { hit: true, fresh: false, value: entry.value };
  }

  function cacheSet(key, value) {
    if (getCache.size >= getCacheMax && !getCache.has(key)) {
      getCache.delete(getCache.keys().next().value);
    }
    getCache.set(key, { value, expiresAt: now() + getCacheTtlMs });
  }

  /** 按前缀失效（写操作后调用）。 */
  function invalidatePrefix(prefix) {
    const keyPrefix = cacheKey(prefix);
    for (const key of getCache.keys()) {
      if (key.startsWith(keyPrefix)) getCache.delete(key);
    }
  }

  function invalidateFor(path) {
    for (const rule of WRITE_INVALIDATIONS) {
      if (path.startsWith(rule.match)) {
        for (const p of rule.invalidates) invalidatePrefix(p);
      }
    }
  }

  function readSession() {
    try {
      const raw = local.getItem(SESSION_KEY) ?? session.getItem(SESSION_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (!parsed?.token) return null;
      return parsed;
    } catch {
      return null;
    }
  }

  function writeSession(record) {
    const target = record.duration === UNTIL_BROWSER_CLOSE ? session : local;
    const other = record.duration === UNTIL_BROWSER_CLOSE ? local : session;
    other.removeItem(SESSION_KEY);
    target.setItem(SESSION_KEY, JSON.stringify(record));
  }

  function clearSession() {
    local.removeItem(SESSION_KEY);
    session.removeItem(SESSION_KEY);
  }

  /** 实际发请求（无缓存逻辑）：网络重试 + 错误归一化 + 401 广播。 */
  async function doFetch(path, { method, body, retries, headers, traceId }) {
    const record = readSession();
    const requestHeaders = {
      'content-type': 'application/json',
      'x-trace-id': traceId,
      'x-locale': document.documentElement.lang || 'zh-CN',
      ...headers,
    };
    if (record) requestHeaders['x-auth-password'] = record.token;

    let res;
    try {
      res = await fetchImpl(`${baseUrl}${path}`, {
        method,
        headers: requestHeaders,
        body: body === undefined ? undefined : JSON.stringify(body),
      });
    } catch (err) {
      // 网络层失败：幂等方法（GET）自动重试，最多 retries 次
      if (retries > 0 && method === 'GET') {
        await new Promise((r) => setTimeout(r, 200));
        return doFetch(path, { method, body, retries: retries - 1, headers, traceId });
      }
      throw new ApiError('NETWORK_ERROR', '网络连接失败', traceId, 0);
    }

    let json = null;
    try {
      json = await res.json();
    } catch {
      /* 非 JSON 响应 */
    }

    if (!res.ok) {
      const code = json?.error?.code ?? 'INTERNAL_ERROR';
      const message = json?.error?.message ?? `HTTP ${res.status}`;
      if (res.status === 401 && !path.startsWith('/api/auth/')) {
        emitSessionExpired();
      }
      throw new ApiError(code, message, json?.error?.traceId ?? traceId, res.status);
    }
    sessionExpiredEmitted = false;
    return json?.data;
  }

  /** 后台静默刷新 stale 缓存（失败保留旧值，下次再试）。 */
  async function revalidate(key, path, opts) {
    try {
      const data = await doFetch(path, opts);
      cacheSet(key, data);
    } catch (err) {
      logger?.debug?.('stale cache revalidate failed', { path });
    }
  }

  /**
   * 统一请求入口：
   * - GET 走 stale-while-revalidate 缓存（新鲜命中直接返回；过期返回旧值并后台刷新；
   *   未命中合并并发重复请求），可用 { cache: false } 绕过；
   * - POST/PUT/DELETE 使相关集合缓存失效（含 dashboard 聚合）。
   */
  async function request(path, { method = 'GET', body, retries = 0, headers = {}, cache = true } = {}) {
    const isGet = method === 'GET';
    if (!isGet) invalidateFor(path);

    if (isGet && cache) {
      const key = cacheKey(path);
      const hit = cacheGet(key);
      if (hit.hit && hit.fresh) return hit.value;
      if (hit.hit) {
        void revalidate(key, path, { method, body, retries, headers, traceId: crypto.randomUUID() });
        return hit.value;
      }
      const pending = inflight.get(key);
      if (pending) return pending;
      const p = doFetch(path, { method, body, retries, headers, traceId: crypto.randomUUID() })
        .then((data) => {
          cacheSet(key, data);
          return data;
        })
        .finally(() => inflight.delete(key));
      inflight.set(key, p);
      return p;
    }

    return doFetch(path, { method, body, retries, headers, traceId: crypto.randomUUID() });
  }

  /**
   * 原始请求（API Hub「在线运行」/ chats 流式补全专用逃生口）。
   * 返回原生 Response，不做 JSON 解析 / 错误归一化 / 401 广播 / 会话头注入：
   * 请求头完全由调用方控制（Hub 用户可自由编辑，目标路由返回 401 属于
   * 正常展示内容，绝不能触发全局登出；chats 的 SSE 流由模块自行逐行解析）。
   * body 按字符串原样发送（不 JSON.stringify）；signal 用于 AbortController 中止。
   */
  async function rawFetch(path, { method = 'GET', headers = {}, body, signal } = {}) {
    return fetchImpl(`${baseUrl}${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : body,
      signal,
    });
  }

  function emitSessionExpired() {
    if (sessionExpiredEmitted) return;
    sessionExpiredEmitted = true;
    clearSession();
    bus.emit('auth:session-expired', {});
  }

  return {
    ApiError,

    /** 登录：签发令牌并按 duration 策略存储，广播 auth:logged-in。 */
    async login(password, duration) {
      const data = await request('/api/auth/login', {
        method: 'POST',
        body: { password, duration },
      });
      const record = { token: data.token, expiresAt: data.expiresAt, duration };
      writeSession(record);
      sessionExpiredEmitted = false;
      bus.emit('auth:logged-in', { duration });
      logger?.info('login succeeded', { duration });
      return record;
    },

    /**
     * 退出：通知服务端撤销令牌（POST /api/auth/logout，jti 黑名单，S-04），
     * 无论撤销成功与否都清除本地会话并广播 auth:logged-out。
     */
    async logout() {
      const record = readSession();
      try {
        if (record?.token) await request('/api/auth/logout', { method: 'POST' });
      } catch {
        /* 撤销失败（如令牌已过期/网络异常）不阻塞本地登出 */
      } finally {
        clearSession();
        sessionExpiredEmitted = false;
        bus.emit('auth:logged-out', {});
      }
    },

    /** 当前会话记录（未登录或已过期返回 null）。 */
    getSession() {
      const record = readSession();
      if (!record) return null;
      if (typeof record.expiresAt === 'number' && record.expiresAt <= Date.now()) {
        clearSession();
        return null;
      }
      return record;
    },

    /** 原始请求（模块 api.js 通过封装方法调用，不裸 fetch）。 */
    request,

    /** 原始 Response 请求（API Hub 在线运行）。 */
    rawFetch,

    get: (path, opts) => request(path, { ...opts, method: 'GET', retries: 2 }),
    post: (path, body, opts) => request(path, { ...opts, method: 'POST', body }),
    put: (path, body, opts) => request(path, { ...opts, method: 'PUT', body }),
    del: (path, body, opts) => request(path, { ...opts, method: 'DELETE', body }),
  };
}
