/**
 * core/adapters/db/d1.adapter.js —— Cloudflare D1 适配器（原生 binding）
 *
 * 仅运行于 Workers 环境；binding 形状遵循官方 D1Database：
 * prepare(sql).bind(...params).all()/.run() 与 batch(stmts)。
 */
import { splitSqlStatements } from './split-sql.js';

export class D1Adapter {
  /** @param {{prepare:Function,batch:Function}} binding */
  constructor(binding) {
    if (!binding || typeof binding.prepare !== 'function') {
      throw new Error('D1Adapter 需要 env.DB（Cloudflare D1 binding）');
    }
    this.binding = binding;
  }

  async query(sql, params = []) {
    const result = await this.binding.prepare(sql).bind(...params).all();
    return result.results ?? [];
  }

  async run(sql, params = []) {
    const result = await this.binding.prepare(sql).bind(...params).run();
    const meta = result.meta ?? {};
    return {
      changes: Number(meta.changes ?? 0),
      lastInsertId: meta.last_row_id !== undefined ? Number(meta.last_row_id) : null,
    };
  }

  /** 多语句脚本经 batch 执行（注意：batch 非交互式事务语义） */
  async exec(sql) {
    const stmts = splitSqlStatements(sql).map((s) => this.binding.prepare(s));
    await this.binding.batch(stmts);
  }

  /**
   * 事务说明：D1 无交互式事务，这里退化为顺序执行（尽力而为）。
   * 模板内的写事务仅出现在低频配置路径上，可接受此平台差异；
   * 若未来需要强一致事务，应把对应数据迁往支持事务的存储。
   * @template T
   * @param {(tx: D1Adapter) => Promise<T>} fn
   */
  async transaction(fn) {
    return fn(this);
  }

  async close() {
    /* binding 由 Workers 运行时管理 */
  }
}
