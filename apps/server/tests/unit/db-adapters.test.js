import test from 'node:test';
import assert from 'node:assert/strict';
import { SqliteAdapter } from '../../src/core/adapters/db/sqlite.adapter.js';
import { D1Adapter } from '../../src/core/adapters/db/d1.adapter.js';
import {
  TursoAdapter,
  buildExecuteRequest,
  normalizeArg,
} from '../../src/core/adapters/db/turso.adapter.js';
import { createDbAdapter } from '../../src/core/adapters/db/index.js';

const SCHEMA = `
  CREATE TABLE parent (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL);
  CREATE INDEX idx_parent_name ON parent(name);
`;

async function freshDb() {
  const db = new SqliteAdapter(':memory:');
  await db.exec(SCHEMA);
  return db;
}

test('SqliteAdapter：run 返回 changes 与自增主键，query 返回对象数组', async () => {
  const db = await freshDb();
  const r1 = await db.run('INSERT INTO parent (name) VALUES (?)', ['alice']);
  assert.equal(r1.changes, 1);
  assert.equal(r1.lastInsertId, 1);
  const rows = await db.query('SELECT id, name FROM parent WHERE name = ?', ['alice']);
  // node:sqlite 返回 null-prototype 对象，展开后与字面量比较
  assert.deepEqual(rows.map((r) => ({ ...r })), [{ id: 1, name: 'alice' }]);
  await db.close();
});

test('SqliteAdapter：事务成功提交、异常回滚', async () => {
  const db = await freshDb();
  await db.transaction(async (tx) => {
    await tx.run("INSERT INTO parent (name) VALUES ('kept')");
  });
  await assert.rejects(() =>
    db.transaction(async (tx) => {
      await tx.run("INSERT INTO parent (name) VALUES ('rolled-back')");
      throw new Error('boom');
    }),
  );
  const names = (await db.query('SELECT name FROM parent')).map((r) => r.name);
  assert.deepEqual(names, ['kept']);
  await db.close();
});

test('SqliteAdapter：外键约束生效（ON DELETE CASCADE 场景的前提）', async () => {
  const db = await freshDb();
  await db.exec(`
    CREATE TABLE child (id INTEGER PRIMARY KEY, pid INTEGER NOT NULL REFERENCES parent(id) ON DELETE CASCADE);
  `);
  await assert.rejects(() =>
    db.run('INSERT INTO child (id, pid) VALUES (1, 999)'),
  );
  await db.close();
});

/** 构造最小 D1 binding 桩 */
function fakeD1() {
  /** @type {{ batched: number }} */
  const state = { batched: 0 };
  return {
    state,
    prepare: (sql) => ({
      sql,
      bind:
        (...params) =>
        ({
          all: async () => ({ results: [{ sql, params }] }),
          run: async () => ({ meta: { changes: 2, last_row_id: 7 } }),
        }),
    }),
    batch: async (stmts) => {
      state.batched = stmts.length;
      return stmts.map(() => ({}));
    },
  };
}

test('D1Adapter：query/run 映射 results/meta，exec 走 batch', async () => {
  const binding = fakeD1();
  const d1 = new D1Adapter(binding);
  const rows = await d1.query('SELECT * FROM t WHERE id = ?', [3]);
  assert.deepEqual(rows, [{ sql: 'SELECT * FROM t WHERE id = ?', params: [3] }]);

  const runResult = await d1.run('INSERT INTO t (a) VALUES (?)', ['x']);
  assert.deepEqual(runResult, { changes: 2, lastInsertId: 7 });

  await d1.exec('CREATE TABLE a (id); CREATE TABLE b (id);');
  assert.equal(binding.state.batched, 2);

  assert.throws(() => new D1Adapter(null));
});

test('TursoAdapter：请求形状符合 Hrana-over-HTTP 契约', async () => {
  /** @type {any[]} */
  const captured = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async (_url, init) => {
    captured.push({ url: _url, ...init });
    return new Response(
      JSON.stringify({
        results: [
          {
            type: 'ok',
            response: {
              result: {
                cols: [{ name: 'id' }, { name: 'name' }],
                rows: [[{ type: 'integer', value: 5 }, 'alice']],
              },
            },
          },
        ],
      }),
      { status: 200 },
    );
  });

  try {
    const turso = new TursoAdapter({ url: 'libsql://demo.turso.io/', token: 'tok-123' });
    const rows = await turso.query('SELECT id, name FROM users WHERE active = ?', [true]);
    assert.deepEqual(rows, [{ id: 5, name: 'alice' }]);

    const req = captured[0];
    assert.equal(req.url, 'libsql://demo.turso.io/v2/pipeline');
    assert.equal(req.method, 'POST');
    assert.equal(req.headers.authorization, 'Bearer tok-123');
    const body = JSON.parse(req.body);
    assert.equal(body.requests[0].type, 'execute');
    // 布尔参数被归一化为整数
    assert.deepEqual(body.requests[0].stmt.args, [1]);
    assert.equal(body.requests.at(-1).type, 'close');
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('TursoAdapter：HTTP 错误与 execute error 都抛出可读异常', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response('rate limited', { status: 429 });
  try {
    const turso = new TursoAdapter({ url: 'libsql://x.io', token: 't' });
    await assert.rejects(() => turso.query('SELECT 1'), /Turso HTTP 429/);
  } finally {
    globalThis.fetch = originalFetch;
  }

  globalThis.fetch = async () =>
    new Response(JSON.stringify({ results: [{ type: 'error', error: { message: 'syntax' } }] }), {
      status: 200,
    });
  try {
    const turso = new TursoAdapter({ url: 'libsql://x.io', token: 't' });
    await assert.rejects(() => turso.query('BAD SQL'), /syntax/);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('buildExecuteRequest/normalizeArg 参数归一化', () => {
  assert.deepEqual(buildExecuteRequest('SELECT ? ', [undefined, false, true, 'x']), {
    type: 'execute',
    stmt: { sql: 'SELECT ? ', args: [null, 0, 1, 'x'] },
  });
  assert.equal(normalizeArg(undefined), null);
});

test('createDbAdapter 自动探测优先级 D1 > Turso > SQLite', () => {
  // 最小合法 binding 桩（D1Adapter 构造器对缺失 prepare 会快速失败）
  const d1Env = { DATABASE_DRIVER: 'auto', DB: { prepare: () => {}, batch: async () => [] } };
  assert.ok(createDbAdapter(d1Env) instanceof D1Adapter);

  const tursoEnv = {
    DATABASE_DRIVER: 'auto',
    TURSO_DATABASE_URL: 'libsql://x.io',
    TURSO_AUTH_TOKEN: 't',
  };
  assert.ok(createDbAdapter(tursoEnv) instanceof TursoAdapter);

  const sqliteEnv = { DATABASE_DRIVER: 'auto' };
  assert.ok(createDbAdapter(sqliteEnv) instanceof SqliteAdapter);

  const forced = { DATABASE_DRIVER: 'turso', TURSO_DATABASE_URL: 'u', TURSO_AUTH_TOKEN: 'p' };
  assert.ok(createDbAdapter(forced) instanceof TursoAdapter);

  assert.throws(() => createDbAdapter({ DATABASE_DRIVER: 'oracle' }));
});
