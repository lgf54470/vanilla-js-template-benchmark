/**
 * core/adapters/db/sqlite.adapter —— 语句缓存与事务行为单测。
 * 验证：prepare 结果被复用（同一 SQL 返回同一 StatementSync 实例）、
 * DDL 后缓存清空、事务回滚、query/run 基本读写。
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SqliteAdapter } from '../../src/core/adapters/db/sqlite.adapter.js';

function makeDb() {
  const db = new SqliteAdapter(':memory:');
  db.exec('CREATE TABLE t (id TEXT PRIMARY KEY, v INTEGER NOT NULL)');
  return db;
}

test('同一 SQL 复用已编译语句（缓存命中）', async () => {
  const db = makeDb();
  const first = db._statement('SELECT 1');
  const second = db._statement('SELECT 1');
  assert.equal(first, second);
  assert.equal(db._stmts.size, 1);
  db.close();
});

test('exec（DDL）后清空语句缓存', async () => {
  const db = makeDb();
  db._statement('SELECT 1');
  await db.exec('CREATE TABLE t2 (id TEXT PRIMARY KEY)');
  assert.equal(db._stmts.size, 0);
  db.close();
});

test('query/run 基本读写', async () => {
  const db = makeDb();
  await db.run('INSERT INTO t (id, v) VALUES (?, ?)', ['a', 1]);
  const rows = await db.query('SELECT id, v FROM t WHERE id = ?', ['a']);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].v, 1);
  const { changes } = await db.run('UPDATE t SET v = ? WHERE id = ?', [2, 'a']);
  assert.equal(changes, 1);
  db.close();
});

test('事务：提交生效，异常回滚', async () => {
  const db = makeDb();
  await db.transaction(async (tx) => {
    await tx.run('INSERT INTO t (id, v) VALUES (?, ?)', ['a', 1]);
  });
  assert.equal((await db.query('SELECT COUNT(*) AS n FROM t'))[0].n, 1);

  await assert.rejects(
    db.transaction(async (tx) => {
      await tx.run('INSERT INTO t (id, v) VALUES (?, ?)', ['b', 2]);
      throw new Error('boom');
    }),
    /boom/,
  );
  // 回滚后只有第一条数据
  assert.equal((await db.query('SELECT COUNT(*) AS n FROM t'))[0].n, 1);
  db.close();
});
