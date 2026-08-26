/**
 * core/adapters/db/index.js —— DB 适配器统一入口与环境自动选择
 *
 * DATABASE_DRIVER=auto 时（ARCHITECTURE.md § 6.3）：
 *   1. 存在 env.DB（Cloudflare D1 binding）            → D1Adapter
 *   2. 存在 TURSO_DATABASE_URL + TURSO_AUTH_TOKEN      → TursoAdapter
 *   3. 否则（本地开发 / 未配置远程库）                  → SqliteAdapter
 *
 * getDb() 提供进程级单例（同一进程只建一次连接）；
 * 测试与多环境场景用 createDbAdapter(env) 直接构造独立实例。
 */
import { getRuntimeEnv } from '../../env.js';
import { SqliteAdapter } from './sqlite.adapter.js';
import { D1Adapter } from './d1.adapter.js';
import { TursoAdapter } from './turso.adapter.js';

export { SqliteAdapter, D1Adapter, TursoAdapter };
export { splitSqlStatements } from './split-sql.js';

/**
 * @param {Record<string, unknown>} env
 * @returns {import('../../../../../packages/contracts/types/index.js').DbAdapter}
 */
export function createDbAdapter(env) {
  const driver = String(env.DATABASE_DRIVER ?? 'auto').toLowerCase();
  if (driver !== 'auto') {
    switch (driver) {
      case 'sqlite':
        return new SqliteAdapter(String(env.SQLITE_PATH ?? './.data/app.db'));
      case 'd1':
        return new D1Adapter(/** @type {any} */ (env).DB);
      case 'turso':
        return new TursoAdapter({
          url: String(env.TURSO_DATABASE_URL),
          token: String(env.TURSO_AUTH_TOKEN),
        });
      default:
        throw new Error(`未知 DATABASE_DRIVER：${driver}`);
    }
  }
  // auto 探测
  if (/** @type {any} */ (env).DB) return new D1Adapter(/** @type {any} */ (env).DB);
  if (env.TURSO_DATABASE_URL && env.TURSO_AUTH_TOKEN) {
    return new TursoAdapter({
      url: String(env.TURSO_DATABASE_URL),
      token: String(env.TURSO_AUTH_TOKEN),
    });
  }
  return new SqliteAdapter(String(env.SQLITE_PATH ?? './.data/app.db'));
}

let singleton = /** @type {ReturnType<typeof createDbAdapter>|null} */ (null);

/** 进程级单例（entry 层启动后首次调用时创建） */
export function getDb() {
  if (!singleton) singleton = createDbAdapter(getRuntimeEnv());
  return singleton;
}

/** 测试辅助：重置单例以便切换环境 */
export function resetDbSingleton() {
  singleton = null;
}
