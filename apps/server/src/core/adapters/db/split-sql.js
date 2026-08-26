/**
 * core/adapters/db/split-sql.js —— 迁移文件多语句切分
 *
 * 按“顶层分号”切分 SQL，正确跳过单引号/双引号字符串与行/块注释，
 * 供 exec()/D1 batch/Turso pipeline 消费。迁移文件由本仓库生成器产出，
 * 约定不使用带引号的触发器体等复杂结构。
 */
export function splitSqlStatements(sql) {
  /** @type {string[]} */
  const out = [];
  let current = '';
  let inSingle = false;
  let inDouble = false;
  let inLineComment = false;
  let inBlockComment = false;

  for (let i = 0; i < sql.length; ) {
    const ch = sql[i];
    const next = sql[i + 1];

    if (inLineComment) {
      if (ch === '\n') inLineComment = false;
      current += ch;
      i += 1;
      continue;
    }
    if (inBlockComment) {
      if (ch === '*' && next === '/') {
        inBlockComment = false;
        current += '*/';
        i += 2;
      } else {
        current += ch;
        i += 1;
      }
      continue;
    }
    if (inSingle) {
      if (ch === "'" && next === "'") {
        current += "''"; // 转义的单引号
        i += 2;
        continue;
      }
      if (ch === "'") inSingle = false;
      current += ch;
      i += 1;
      continue;
    }
    if (inDouble) {
      if (ch === '"' && next === '"') {
        current += '""';
        i += 2;
        continue;
      }
      if (ch === '"') inDouble = false;
      current += ch;
      i += 1;
      continue;
    }

    if (ch === '-' && next === '-') {
      inLineComment = true;
      current += '--';
      i += 2;
      continue;
    }
    if (ch === '/' && next === '*') {
      inBlockComment = true;
      current += '/*';
      i += 2;
      continue;
    }
    if (ch === "'") {
      inSingle = true;
      current += ch;
      i += 1;
      continue;
    }
    if (ch === '"') {
      inDouble = true;
      current += ch;
      i += 1;
      continue;
    }
    if (ch === ';') {
      out.push(current);
      current = '';
      i += 1;
      continue;
    }
    current += ch;
    i += 1;
  }
  out.push(current);

  return out.map((s) => s.trim()).filter((s) => s.length > 0);
}
