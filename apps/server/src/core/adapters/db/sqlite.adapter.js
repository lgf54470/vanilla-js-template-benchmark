/**
 * core/adapters/db/sqlite.adapter.js —— 本地开发默认数据库（Node 22+ 内置 node:sqlite）。
 *
 * node:sqlite 是同步 API，这里包成统一异步接口（DbAdapter）。
 * 支持真实事务（BEGIN IMMEDIATE / COMMIT / ROLLBACK）。
 */

import { DatabaseSync } from 'node:sqlite';

const MAX_PREPARED = 500;

export class SqliteAdapter {
  /**
   * @param {string} [path] 文件路径或 ':memory:'，默认读取 SQLITE_PATH / ./.data/app.db
   */
  constructor(path) {
    this.path = path ?? process.env.SQLITE_PATH ?? './.data/app.db';
    this.db = new DatabaseSync(this.path);
    // 外键约束：关联表删除级联依赖它
    this.db.exec('PRAGMA foreign_keys = ON');
    this.db.exec('PRAGMA journal_mode = WAL');
    // Prepared statement 缓存：热点 SQL（getNote/listNotes/INSERT/UPSERT）复用编译结果，
    // 避免每次 query/run 都重新编译；FIFO 淘汰防无限膨胀。
    this._stmts = new Map();
  }

  /** 取（并缓存）已编译语句；FIFO 淘汰最旧条目。 */
  _statement(sql) {
    let stmt = this._stmts.get(sql);
    if (!stmt) {
      stmt = this.db.prepare(sql);
      if (this._stmts.size >= MAX_PREPARED) {
        this._stmts.delete(this._stmts.keys().next().value);
      }
      this._stmts.set(sql, stmt);
    }
    return stmt;
  }

  /**
   * @param {string} sql
   * @param {unknown[]} params
   * @returns {Promise<object[]>}
   */
  async query(sql, params = []) {
    return this._statement(sql).all(...params);
  }

  /**
   * @param {string} sql
   * @param {unknown[]} params
   * @returns {Promise<{ changes: number; lastInsertId?: number }>}
   */
  async run(sql, params = []) {
    const result = this._statement(sql).run(...params);
    return { changes: Number(result.changes ?? 0), lastInsertId: Number(result.lastInsertRowid ?? 0) };
  }

  /**
   * 真实事务（SQLite 支持）。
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

  /** 执行 DDL / 批量脚本（迁移用）。DDL 会改变语句形状，执行前清空语句缓存。 */
  async exec(sql) {
    this._stmts.clear();
    return this.db.exec(sql);
  }

  close() {
    this._stmts.clear();
    this.db.close();
  }
}
