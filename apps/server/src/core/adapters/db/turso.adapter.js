/**
 * core/adapters/db/turso.adapter.js —— Turso/libSQL 适配器（ADR-0003）
 *
 * 不引入 @libsql/client，直接走 Hrana-over-HTTP：
 *   POST {TURSO_DATABASE_URL}/v2/pipeline
 *   { requests: [{ type:'execute', stmt:{ sql, args } }, ..., { type:'close' }] }
 * 原生 fetch 即可完成，保持运行时零依赖。
 */

/** 归一化绑定参数：undefined→null，布尔→整数（SQLite 无布尔类型） */
export function normalizeArg(arg) {
  if (arg === undefined) return null;
  if (typeof arg === 'boolean') return arg ? 1 : 0;
  return arg;
}

/** 构造单条 execute 请求（纯函数，便于单测断言请求形状） */
export function buildExecuteRequest(sql, params = []) {
  return { type: 'execute', stmt: { sql, args: params.map(normalizeArg) } };
}

/** Hrana 单元格可能是 {type,value} 包装或裸标量，统一解包 */
function unwrapCell(cell) {
  if (cell !== null && typeof cell === 'object' && 'type' in cell && 'value' in cell) {
    return cell.value;
  }
  return cell;
}

function rowsToObjects(result) {
  const cols = (result?.cols ?? []).map((c) => c.name);
  const rows = result?.rows ?? [];
  return rows.map((row) => {
    if (Array.isArray(row)) {
      return Object.fromEntries(cols.map((name, i) => [name, unwrapCell(row[i])]));
    }
    // 某些 Hrana 版本返回对象行
    return Object.fromEntries(Object.entries(row).map(([k, v]) => [k, unwrapCell(v)]));
  });
}

export class TursoAdapter {
  /** @param {{ url: string, token: string }} config */
  constructor({ url, token }) {
    if (!url || !token) throw new Error('TursoAdapter 需要 TURSO_DATABASE_URL 与 TURSO_AUTH_TOKEN');
    this.url = url.replace(/\/+$/, '');
    this.token = token;
  }

  /**
   * 执行一组语句并返回前 statements.length 个结果。
   * @param {Array<{sql:string,args?:unknown[]}>} statements
   */
  async pipeline(statements) {
    let res;
    try {
      res = await fetch(`${this.url}/v2/pipeline`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${this.token}`,
        },
        body: JSON.stringify({
          requests: [...statements.map((s) => buildExecuteRequest(s.sql, s.args)), { type: 'close' }],
        }),
      });
    } catch (err) {
      throw new Error(`Turso 网络请求失败：${err instanceof Error ? err.message : String(err)}`);
    }
    if (!res.ok) {
      const text = await res.text().catch(() => '');
      throw new Error(`Turso HTTP ${res.status}: ${text}`);
    }
    const body = await res.json();
    const results = body.results ?? [];
    const first = results[0];
    if (!first || first.type === 'error') {
      throw new Error(`Turso execute 失败：${first?.error?.message ?? '空响应'}`);
    }
    return results.slice(0, statements.length);
  }

  async query(sql, params = []) {
    const [result] = await this.pipeline([{ sql, args: params }]);
    return rowsToObjects(result.response?.result);
  }

  async run(sql, params = []) {
    const [result] = await this.pipeline([{ sql, args: params }]);
    const rowid = result.response?.result?.last_insert_rowid;
    return {
      changes: Number(result.response?.result?.affected_row_count ?? 0),
      // Hrana execute 不回传 rowid；需要自增主键的写入请用 RETURNING 子句
      lastInsertId: rowid !== undefined ? Number(rowid) : null,
    };
  }

  /** 多语句脚本合并为一次 pipeline */
  async exec(sql) {
    const { splitSqlStatements } = await import('./split-sql.js');
    await this.pipeline(splitSqlStatements(sql).map((s) => ({ sql: s })));
  }

  /**
   * 事务说明：与 D1 相同，Hrana HTTP 下退化为顺序执行；
   * 可通过 interactive transaction 升级，模板暂不需要。
   * @template T
   * @param {(tx: TursoAdapter) => Promise<T>} fn
   */
  async transaction(fn) {
    return fn(this);
  }

  async close() {
    /* 无长连接需要关闭 */
  }
}
