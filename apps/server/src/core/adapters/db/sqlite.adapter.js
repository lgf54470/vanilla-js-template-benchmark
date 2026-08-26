/**
 * core/adapters/db/sqlite.adapter.js —— 本地开发 SQLite 适配器
 *
 * 基于 Node 22+ 内置 node:sqlite（ADR-0001 Tier 1 平台原生能力，零依赖）。
 * SQLITE_PATH 支持 ':memory:'（集成测试用）。
 * 连接惰性打开：构造不产生 IO 副作用，首次访问才建立。
 */
import { DatabaseSync } from 'node:sqlite';

export class SqliteAdapter {
  /** @param {string} filePath */
  constructor(filePath) {
    this.filePath = filePath;
    /** @type {InstanceType<typeof DatabaseSync>|null} */
    this._db = null;
  }

  /** 惰性建连：PRAGMA 在首次打开时设置一次 */
  get db() {
    if (!this._db) {
      this._db = new DatabaseSync(this.filePath);
      // 业务表大量使用 ON DELETE CASCADE，必须显式开启外键
      this._db.exec('PRAGMA foreign_keys = ON');
      // WAL 提升并发读；:memory: 上为无操作返回 memory，不报错
      this._db.exec('PRAGMA journal_mode = WAL');
    }
    return this._db;
  }

  async query(sql, params = []) {
    return this.db.prepare(sql).all(...params);
  }

  async run(sql, params = []) {
    const info = this.db.prepare(sql).run(...params);
    return {
      changes: Number(info.changes ?? 0),
      lastInsertId: info.lastInsertRowid !== undefined ? Number(info.lastInsertRowid) : null,
    };
  }

  /** 多语句脚本（迁移文件） */
  async exec(sql) {
    this.db.exec(sql);
  }

  /**
   * 事务。fn 接收同一适配器（SQLite 驱动本身串行）。
   * @template T
   * @param {(tx: SqliteAdapter) => Promise<T>} fn
   * @returns {Promise<T>}
   */
  async transaction(fn) {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const result = await fn(this);
      this.db.exec('COMMIT');
      return result;
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw err;
    }
  }

  async close() {
    this._db?.close();
    this._db = null;
  }
}
