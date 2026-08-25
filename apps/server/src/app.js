/**
 * apps/server/src/app.js —— 唯一 Hono 实例装配（ARCHITECTURE.md § 6.1）。
 *
 * 中间件顺序固定：
 *   1. requestId（生成/透传 X-Trace-Id）
 *   2. accessLog（方法/路径/状态/耗时/traceId）
 *   3. errorHandler / notFound（统一响应契约）
 *   4. auth（白名单外全部校验 X-Auth-Password）
 *   5. 模块路由（挂载到 /api/<module-id>）
 *
 * 本文件是组合根（composition root）：唯一允许“框架代码认识具体模块”的地方。
 * core/ 下的任何文件不得 import 具体模块。
 */

import { Hono } from 'hono';
import { createLogger, createNullLogger } from './core/logger/index.js';
import { TtlCache } from './core/cache/index.js';
import { readEnv } from './core/adapters/platform/index.js';
import { createSettingsRepository } from './modules/settings/repository.js';
import { createSettingsService } from './modules/settings/service.js';
import { createSettingsRoutes } from './modules/settings/routes.js';
import { createSettingsPublicApi } from './modules/settings/public-api.js';
import { createNotesRepository } from './modules/notes/repository.js';
import { createNotesService } from './modules/notes/service.js';
import { createNotesRoutes } from './modules/notes/routes.js';
import { createNotesPublicApi } from './modules/notes/public-api.js';
import { createChatRepository } from './modules/chat/repository.js';
import { createChatService } from './modules/chat/service.js';
import { createChatRoutes } from './modules/chat/routes.js';
import { createChatPublicApi } from './modules/chat/public-api.js';
import { createDashboardService } from './modules/dashboard/service.js';
import { createDashboardRoutes } from './modules/dashboard/routes.js';
import { createCrypto } from './core/crypto/index.js';
import { createAuthRoutes } from './core/auth/routes.js';
import { createAuthMiddleware } from './core/auth/middleware.js';
import { signToken, verifyToken, parseSecret } from './core/auth/tokens.js';
import { hashPassword, verifyPassword } from './core/auth/password.js';
import { BruteForceGuard } from './core/auth/brute-force.js';
import { TokenRevocation } from './core/auth/revocation.js';
import {
  requestIdMiddleware,
  securityHeadersMiddleware,
  accessLogMiddleware,
  errorHandler,
  notFoundHandler,
  ok,
} from './core/http/response.js';
import { createErrorLocalizer } from './core/i18n/index.js';

/** 登录/健康检查等公开路径（新增公开接口必须在此登记并说明原因）。 */
const PUBLIC_PATHS = ['/api/auth/login', '/api/health', '/api/settings/public'];

/**
 * 请求来源 IP（docs/security/audit-2026-08-25.md S-02）。
 * 默认只信任传输层 socket 地址（env.__clientIp，由 node 入口注入）；
 * 仅当显式配置 TRUST_PROXY=true（服务位于可信反向代理之后）才解析 X-Forwarded-For，
 * 否则客户端可任意伪造该头绕过暴力破解防护的按 IP 锁定。
 */
function createClientIp(readEnvFn) {
  return (c) => {
    const envObj = readEnvFn();
    const trustProxy = envObj.TRUST_PROXY === 'true' || envObj.TRUST_PROXY === '1';
    if (trustProxy) {
      const fwd = c.req.header('x-forwarded-for');
      if (fwd) return fwd.split(',')[0].trim();
    }
    return c.env?.__clientIp ?? 'unknown';
  };
}

/**
 * @param {{ db: import('../../../../packages/contracts/types/index.js').DbAdapter; env?: object|(() => object); logger?: object; cache?: import('./core/cache/index.js').TtlCache; tokenSecret?: Uint8Array }} [opts]
 */
/** 判断是否生产模式：NODE_ENV=production，或部署在无状态平台（Workers/Vercel/Deno）。 */
function isProductionMode(envObj) {
  return envObj.NODE_ENV === 'production' || ['cloudflare', 'vercel', 'deno'].includes(envObj.__platform);
}

/** 是否为合法的 PBKDF2 密码哈希串。 */
function isValidEnvHash(h) {
  return typeof h === 'string' && h.startsWith('pbkdf2$');
}

export function createApp({ db, env = {}, logger, cache, tokenSecret } = {}) {
  const readEnvFn = () => readEnv(env);
  const log = logger ?? (readEnvFn().NODE_ENV === 'test' ? createNullLogger() : createLogger({ app: 'server', module: 'app' }));
  const ttlCache = cache ?? new TtlCache({ ttlMs: 60_000 });
  const localizer = createErrorLocalizer(readEnvFn().DEFAULT_LOCALE);

  // 生产 fail-closed（docs/security/audit-2026-08-25.md S-06）：
  // 未显式配置 AUTH_PASSWORD_HASH 时禁止启动，杜绝“开发默认密码 admin123 上生产”。
  {
    const bootEnv = readEnvFn();
    if (isProductionMode(bootEnv) && !isValidEnvHash(bootEnv.AUTH_PASSWORD_HASH)) {
      throw new Error(
        'AUTH_PASSWORD_HASH 必须配置（生产环境禁止使用开发默认密码）：' +
        '请用 `just auth-set-password` 生成 PBKDF2 哈希并注入环境变量后重启服务',
      );
    }
  }

  // ---------- 模块装配 ----------
  const crypto = createCrypto(() => readEnvFn());
  const settingsRepository = createSettingsRepository(db, { crypto });
  const settingsService = createSettingsService({ repository: settingsRepository, cache: ttlCache, logger: log, env });
  const settingsPublicApi = createSettingsPublicApi({ service: settingsService });
  const settingsRoutes = createSettingsRoutes({ service: settingsService, logger: log });

  const notesRepository = createNotesRepository(db);
  const notesService = createNotesService({ repository: notesRepository, logger: log });
  const notesPublicApi = createNotesPublicApi({ service: notesService });
  const notesRoutes = createNotesRoutes({ service: notesService, logger: log });

  const chatRepository = createChatRepository(db);
  const chatService = createChatService({ repository: chatRepository, logger: log });
  const chatPublicApi = createChatPublicApi({ service: chatService });
  const chatRoutes = createChatRoutes({ service: chatService, logger: log });

  const dashboardService = createDashboardService({ notesPublicApi, chatPublicApi, logger: log, cache: ttlCache });
  const dashboardRoutes = createDashboardRoutes({ service: dashboardService });

  // ---------- 鉴权装配 ----------
  const secret = tokenSecret ?? parseSecret(readEnvFn().AUTH_TOKEN_SECRET);
  const maxFailures = Number(readEnvFn().AUTH_MAX_FAILURES);
  const bruteForce = new BruteForceGuard(
    Number.isFinite(maxFailures) ? { maxFailures } : {},
  );
  /** 服务端令牌撤销（jti 黑名单，内存有界；登出后令牌立即失效，S-04）。 */
  const revocation = new TokenRevocation();

  /**
   * 密码哈希：仅从环境变量 AUTH_PASSWORD_HASH 读取，永不写入数据库。
   * AUTH_PASSWORD_HASH 已在 .env 中配置 → 直接使用；
   * AUTH_PASSWORD_HASH 为空/未配置 → 在内存中生成开发默认密码 admin123（仅 warn，不写库）。
   */
  let _devHash = null;
  async function getPasswordHash() {
    const envNow = readEnvFn();
    const envHash = envNow.AUTH_PASSWORD_HASH;
    if (isValidEnvHash(envHash)) {
      log.info('using AUTH_PASSWORD_HASH from environment');
      return envHash;
    }
    // 运行时兜底：启动时未命中（如 Cloudflare env 按请求注入）也在登录路径拒绝
    if (isProductionMode(envNow)) {
      throw new Error('AUTH_PASSWORD_HASH 未配置：生产环境禁止使用开发默认密码');
    }
    if (!_devHash) {
      _devHash = await hashPassword('admin123');
      log.warn('AUTH_PASSWORD_HASH 未配置，使用开发默认密码 admin123（生产环境务必设置 AUTH_PASSWORD_HASH）');
    }
    return _devHash;
  }

  const authRoutes = createAuthRoutes({
    getPasswordHash,
    verifyPassword,
    signToken: (payload, _secret, ttlMs) => signToken(payload, secret, ttlMs),
    tokenSecret: secret,
    bruteForce,
    logger: log,
    localizeError: localizer.localizeError,
    resolveLocale: localizer.resolveLocale,
    clientIp: createClientIp(readEnvFn),
    revokeToken: (jti, expiresAt) => revocation.revoke(jti, expiresAt),
  });

  const authMiddleware = createAuthMiddleware({
    // 校验通过后还需检查 jti 是否已被撤销（登出即失效）
    verifyToken: async (token) => {
      const payload = await verifyToken(token, secret);
      if (!payload) return null;
      if (revocation.isRevoked(payload.jti, Date.now())) return null;
      return payload;
    },
    localizeError: localizer.localizeError,
    resolveLocale: localizer.resolveLocale,
    exemptPaths: PUBLIC_PATHS,
  });

  // ---------- 装配 ----------
  const app = new Hono();

  app.use('*', requestIdMiddleware);
  app.use('*', securityHeadersMiddleware);
  app.use('*', accessLogMiddleware(log));
  app.onError(errorHandler({ logger: log, localizeError: localizer.localizeError, resolveLocale: localizer.resolveLocale }));
  app.notFound(notFoundHandler({ localizeError: localizer.localizeError, resolveLocale: localizer.resolveLocale }));
  app.use('*', authMiddleware);

  app.get('/api/health', (c) => ok(c, { status: 'ok', time: Date.now() }));

  app.route('/api/auth', authRoutes);
  app.route('/api/settings', settingsRoutes);
  app.route('/api/notes', notesRoutes);
  app.route('/api/chat', chatRoutes);
  app.route('/api/dashboard', dashboardRoutes);

  return app;
}
