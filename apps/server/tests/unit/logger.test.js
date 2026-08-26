import test from 'node:test';
import assert from 'node:assert/strict';
import { createLogger, redact } from '../../src/core/logger/logger.js';

/** 同步捕获输出的辅助（日志 emit 是同步写） */
function captureSync(fn) {
  const chunks = [];
  const origOut = process.stdout.write.bind(process.stdout);
  const origErr = process.stderr.write.bind(process.stderr);
  process.stdout.write = (s) => (chunks.push(s), true);
  process.stderr.write = (s) => (chunks.push(s), true);
  try {
    fn();
  } finally {
    process.stdout.write = origOut;
    process.stderr.write = origErr;
  }
  return chunks.join('');
}

/** 捕获 stdout/stderr 输出的辅助 */
async function capture(fn) {
  const chunks = [];
  const origOut = process.stdout.write.bind(process.stdout);
  const origErr = process.stderr.write.bind(process.stderr);
  process.stdout.write = (s) => (chunks.push(s), true);
  process.stderr.write = (s) => (chunks.push(s), true);
  try {
    await fn();
  } finally {
    process.stdout.write = origOut;
    process.stderr.write = origErr;
  }
  return chunks.join('');
}

test('redact 遮蔽敏感键（嵌套对象与数组）', () => {
  const out = redact({
    password: 'p@ss',
    api_key: 'k',
    nested: { authToken: 't', keep: 1 },
    list: [{ secret: 's', name: 'n' }],
    normal: 'value',
  });
  assert.equal(out.password, '[REDACTED]');
  assert.equal(out.api_key, '[REDACTED]');
  assert.equal(out.nested.authToken, '[REDACTED]');
  assert.equal(out.nested.keep, 1);
  assert.equal(out.list[0].secret, '[REDACTED]');
  assert.equal(out.list[0].name, 'n');
  assert.equal(out.normal, 'value');
});

test('低于阈值的级别不产生输出', async () => {
  const log = createLogger({ app: 'server', module: 't', level: 'warn' });
  const out = await capture(() => {
    log.debug('noisy');
    log.info('also noisy');
    log.warn('heard');
  });
  assert.ok(out.includes('WARN'));
  assert.ok(!out.includes('noisy'));
  assert.ok(!out.includes('also noisy'));
});

test('输出包含级别/模块名与脱敏后的元数据', async () => {
  const log = createLogger({ app: 'server', module: 'notes', level: 'debug' });
  const out = await capture(() => log.info('note created', { noteId: 42, traceId: 'abc-123' }));
  assert.ok(out.includes('INFO'));
  assert.ok(out.includes('[notes]'));
  assert.ok(out.includes('note created'));
  assert.ok(out.includes('noteId=42'));
  assert.ok(out.includes('traceId=abc-123'));
});

test('自动解析调用方文件与函数名（跳过 logger 自身帧）', () => {
  const log = createLogger({ app: 'server', module: 'x', level: 'info' });
  // 具名函数表达式作为栈帧来源：log.info 直接在其体内同步调用
  const out = captureSync(function businessFunction() {
    log.info('who called me');
  });
  assert.ok(out.includes('[logger.test.js]'), `应定位到测试文件，实际：${out}`);
  assert.ok(out.includes('[businessFunction]'), `应定位到业务函数名，实际：${out}`);
  assert.ok(!out.includes('[logger.js]'), '不得把 logger 自身帧当作调用方');
});

test('error 级别携带堆栈且走 stderr', async () => {
  const log = createLogger({ app: 'server', module: 'x', level: 'error' });
  const out = await capture(() => log.error('failed to persist', new Error('boom'), { noteId: 1 }));
  assert.ok(out.includes('ERROR'));
  assert.ok(out.includes('Error: boom'));
  assert.ok(out.includes('at '), '应输出堆栈帧');
});
