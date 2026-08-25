/**
 * core/api-client —— 唯一允许发起 fetch 的前端入口（ARCHITECTURE.md § 5.7）。
 *
 * 职责：
 * - 自动注入 X-Auth-Password（会话令牌）与 X-Trace-Id；
 * - 统一错误归一化：非 2xx → 带 code/message/traceId 的 ApiError；
 * - 401 时广播 auth:session-expired（由 layout 监听跳登录页）；
 * - 会话存储策略（ARCHITECTURE.md § 6.4）：固定时长 → localStorage；
 *   'until-browser-close' → sessionStorage（关浏览器即失效）。
 *
 * 模块代码禁止直接读写 localStorage/sessionStorage（边界检查拦截），
 * 一切会话操作都经由本文件。
 */

const SESSION_KEY = 'auth.session';
const UNTIL_BROWSER_CLOSE = 'until-browser-close';

export class ApiError extends Error {
  constructor(code, message, traceId, status) {
    super(message);
    this.name = 'ApiError';
    this.code = code;
    this.traceId = traceId;
    this.status = status;
  }
}

export function createApiClient({ baseUrl = '', storage, eventBus, logger, fetchImpl = fetch } = {}) {
  const local = storage ?? window.localStorage;
  const session = storage ?? window.sessionStorage;
  const bus = eventBus ?? { emit: () => {} };
  let sessionExpiredEmitted = false;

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

  async function request(path, { method = 'GET', body, retries = 0, headers = {} } = {}) {
    const record = readSession();
    const traceId = crypto.randomUUID();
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
        return request(path, { method, body, retries: retries - 1, headers });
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

    get: (path, opts) => request(path, { ...opts, method: 'GET', retries: 2 }),
    post: (path, body, opts) => request(path, { ...opts, method: 'POST', body }),
    put: (path, body, opts) => request(path, { ...opts, method: 'PUT', body }),
    del: (path, opts) => request(path, { ...opts, method: 'DELETE' }),
  };
}
