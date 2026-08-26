import test from 'node:test';
import assert from 'node:assert/strict';
import { splitSqlStatements } from '../../src/core/adapters/db/split-sql.js';

test('按顶层分号切分多条语句', () => {
  const sql = `
    CREATE TABLE a (id INTEGER PRIMARY KEY);
    CREATE TABLE b (name TEXT);
  `;
  assert.deepEqual(splitSqlStatements(sql), [
    'CREATE TABLE a (id INTEGER PRIMARY KEY)',
    'CREATE TABLE b (name TEXT)',
  ]);
});

test('字符串内的分号与引号不参与切分', () => {
  const sql = `INSERT INTO t (note) VALUES ('含分号;与''转义'); SELECT 1;`;
  const out = splitSqlStatements(sql);
  assert.equal(out.length, 2);
  assert.match(out[0], /'含分号;与''转义'/);
});

test('行注释与块注释中的分号被跳过', () => {
  const sql = [
    '-- 注释里的分号; 不算',
    'SELECT 1;',
    '/* 块注释; 同样不算 */',
    'SELECT 2;',
  ].join('\n');
  assert.equal(splitSqlStatements(sql).length, 2);
});

test('空语句与纯空白被过滤', () => {
  assert.deepEqual(splitSqlStatements(';;  ;\n'), []);
});
