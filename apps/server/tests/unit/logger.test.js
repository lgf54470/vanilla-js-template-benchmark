import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createLogger, parseCallFrame, redact, formatFields, hashHue, resolveLevel } from '../../src/core/logger/index.js';

test('parseCallFrame extracts file/function/line', () => {
  const stack = [
    'Error: x',
    '    at createNote (file:///repo/apps/server/src/modules/notes/service.js:42:9)',
    '    at dispatch (file:///repo/node_modules/hono/dist/compose.js:22:17)',
  ].join('\n');
  const frame = parseCallFrame(stack, 'logger');
  assert.equal(frame.fn, 'createNote');
  assert.equal(frame.file, 'service.js');
  assert.equal(frame.line, '42');
});

test('parseCallFrame skips logger frames', () => {
  const stack = [
    'Error: x',
    '    at write (file:///repo/apps/server/src/core/logger/index.js:130:5)',
    '    at Object.info (file:///repo/apps/server/src/core/logger/index.js:160:9)',
    '    at createNote (file:///repo/apps/server/src/modules/notes/service.js:42:9)',
  ].join('\n');
  const frame = parseCallFrame(stack, 'logger');
  assert.equal(frame.fn, 'createNote');
});

test('redact masks sensitive fields recursively', () => {
  const out = redact({ password: 'p', token: 't', apiKey: 'k', ip: '1.2.3.4', ok: 1, nested: { secret: 's', name: 'n' } });
  assert.equal(out.password, '[REDACTED]');
  assert.equal(out.token, '[REDACTED]');
  assert.equal(out.apiKey, '[REDACTED]');
  assert.equal(out.ip, '[REDACTED]');
  assert.equal(out.ok, 1);
  assert.equal(out.nested.secret, '[REDACTED]');
  assert.equal(out.nested.name, 'n');
});

test('redact does not match ip inside ordinary words', () => {
  const out = redact({ skip: 'x', trip: 'y', shipping: 'z' });
  assert.equal(out.skip, 'x');
  assert.equal(out.trip, 'y');
  assert.equal(out.shipping, 'z');
});

test('formatFields skips undefined and serializes objects', () => {
  const s = formatFields({ a: 1, b: undefined, c: null, d: { x: 1 } });
  assert.ok(s.includes('a=1'));
  assert.ok(!s.includes('b='));
  assert.ok(!s.includes('c='));
  assert.ok(s.includes('d={"x":1}'));
});

test('formatFields redacts sensitive top-level fields (ip/token)', () => {
  const s = formatFields({ ip: '203.0.113.7', token: 'abc', noteId: 'n1' });
  assert.ok(s.includes('ip=[REDACTED]'));
  assert.ok(s.includes('token=[REDACTED]'));
  assert.ok(s.includes('noteId=n1'));
});

test('resolveLevel falls back to info for invalid values', () => {
  assert.equal(resolveLevel('trace'), 10);
  assert.equal(resolveLevel('debug'), 20);
  assert.equal(resolveLevel('error'), 50);
  assert.equal(resolveLevel('bogus'), 30);
  assert.equal(resolveLevel(undefined), 30);
});

test('level filtering suppresses below-threshold logs', () => {
  const calls = [];
  const originalLog = console.log;
  const originalWarn = console.warn;
  const originalError = console.error;
  console.log = (...args) => calls.push(['log', args[0]]);
  console.warn = (...args) => calls.push(['warn', args[0]]);
  console.error = (...args) => calls.push(['error', args[0]]);
  try {
    const log = createLogger({ app: 'test', module: 'm', level: 40 }); // warn+
    log.debug('should not appear');
    log.info('should not appear');
    log.warn('warning appears');
    log.error('error appears');
    assert.equal(calls.length, 2);
    assert.ok(calls[0][1].includes('warning appears'));
    assert.ok(calls[1][1].includes('error appears'));
  } finally {
    console.log = originalLog;
    console.warn = originalWarn;
    console.error = originalError;
  }
});

test('hashHue returns stable hue in [0,360)', () => {
  assert.equal(hashHue('notes'), hashHue('notes'));
  const h = hashHue('chat');
  assert.ok(h >= 0 && h < 360);
});
