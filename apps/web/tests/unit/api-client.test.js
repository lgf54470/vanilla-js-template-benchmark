/**
 * core/api-client 单元测试（注入 fetchImpl 与 storage，不依赖真实网络/DOM）。
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createApiClient } from '../../src/core/api-client/index.js';

// request() 会读取 document.documentElement.lang —— 提供最小 DOM 桩
globalThis.document = { documentElement: { lang: 'zh-CN' } };

function memoryStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
  };
}

function jsonResponse(body, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  };
}

/** 造一个带桩 fetch 的 client。 */
function makeClient({ fetchImpl, events = [], ...rest } = {}) {
  const local = memoryStorage();
  const session = memoryStorage();
  const client = createApiClient({
    storage: local,
    fetchImpl,
    eventBus: { emit: (name, payload) => events.push({ name, payload }) },
    logger: { info: () => {}, warn: () => {}, debug: () => {} },
    ...rest,
  });
  return { client, local, session, events };
}

test('login 成功写入会话并广播 auth:logged-in', async () => {
  const { client, local, events } = makeClient({
    fetchImpl: async (url, opts) => {
      assert.equal(url, '/api/auth/login');
      assert.deepEqual(JSON.parse(opts.body), { password: 'secret', duration: '8h' });
      return jsonResponse({ ok: true, data: { token: 'tok-1', expiresAt: 1234567890 } });
    },
  });
  await client.login('secret', '8h');
  const record = JSON.parse(local.getItem('auth.session'));
  assert.equal(record.token, 'tok-1');
  assert.ok(events.some((e) => e.name === 'auth:logged-in'));
});

test('请求自动携带 X-Auth-Password 与 X-Trace-Id', async () => {
  let captured;
  const { client } = makeClient({
    fetchImpl: async (url, opts) => {
      if (url === '/api/auth/login') {
        return jsonResponse({ ok: true, data: { token: 'tok-1', expiresAt: Date.now() + 3600_000 } });
      }
      captured = opts.headers;
      return jsonResponse({ ok: true, data: { items: [] } });
    },
  });
  await client.login('secret', '8h');
  await client.get('/api/notes');
  assert.equal(captured['x-auth-password'], 'tok-1');
  assert.ok(captured['x-trace-id']);
  assert.equal(captured['content-type'], 'application/json');
});

test('非 2xx 归一化为 ApiError（带 code/message/traceId）', async () => {
  const { client } = makeClient({
    fetchImpl: async () => jsonResponse({
      ok: false,
      error: { code: 'NOTES_NOT_FOUND', message: 'not found', traceId: 't-1' },
    }, 404),
  });
  const err = await client.get('/api/notes/abc').catch((e) => e);
  assert.equal(err.code, 'NOTES_NOT_FOUND');
  assert.equal(err.status, 404);
  assert.equal(err.traceId, 't-1');
});

test('401 清除会话并广播 auth:session-expired（仅一次）', async () => {
  const { client, local, events } = makeClient({
    fetchImpl: async (url) => {
      if (url === '/api/auth/login') {
        return jsonResponse({ ok: true, data: { token: 'tok-1', expiresAt: Date.now() + 3600_000 } });
      }
      return jsonResponse({ ok: false, error: { code: 'AUTH_UNAUTHORIZED', message: 'expired' } }, 401);
    },
  });
  await client.login('secret', '8h');
  await client.get('/api/notes').catch(() => {});
  await client.get('/api/notes').catch(() => {});
  assert.equal(local.getItem('auth.session'), null);
  assert.equal(events.filter((e) => e.name === 'auth:session-expired').length, 1);
});

test('GET 网络失败自动重试后成功', async () => {
  let attempts = 0;
  const { client } = makeClient({
    fetchImpl: async () => {
      attempts += 1;
      if (attempts === 1) throw new TypeError('ECONNREFUSED');
      return jsonResponse({ ok: true, data: { ok: true } });
    },
  });
  const data = await client.get('/api/health');
  assert.equal(attempts, 2);
  assert.equal(data.ok, true);
});

test('GET 网络失败重试耗尽后抛 NETWORK_ERROR', async () => {
  const { client } = makeClient({
    fetchImpl: async () => { throw new TypeError('ECONNREFUSED'); },
  });
  const err = await client.get('/api/health').catch((e) => e);
  assert.equal(err.code, 'NETWORK_ERROR');
});

test('logout 通知服务端撤销、清除会话并广播 auth:logged-out', async () => {
  let logoutCalled = false;
  const { client, local, events } = makeClient({
    fetchImpl: async (url) => {
      if (url === '/api/auth/login') {
        return jsonResponse({ ok: true, data: { token: 'tok-1', expiresAt: Date.now() + 3600_000 } });
      }
      if (url === '/api/auth/logout') {
        logoutCalled = true;
        return jsonResponse({ ok: true, data: { loggedOut: true } });
      }
      return jsonResponse({ ok: true, data: {} });
    },
  });
  await client.login('secret', '8h');
  await client.logout();
  assert.equal(logoutCalled, true);
  assert.equal(local.getItem('auth.session'), null);
  assert.ok(events.some((e) => e.name === 'auth:logged-out'));
});

test('logout 撤销失败（令牌已过期/网络异常）仍清除本地会话', async () => {
  const { client, local, events } = makeClient({
    fetchImpl: async (url) => {
      if (url === '/api/auth/login') {
        return jsonResponse({ ok: true, data: { token: 'tok-1', expiresAt: Date.now() + 3600_000 } });
      }
      return jsonResponse({ ok: false, error: { code: 'NETWORK_ERROR', message: 'down' } }, 0);
    },
  });
  await client.login('secret', '8h');
  await client.logout();
  assert.equal(local.getItem('auth.session'), null);
  assert.ok(events.some((e) => e.name === 'auth:logged-out'));
});

test('getSession 过期时返回 null 并清除', async () => {
  const { client, local } = makeClient({ fetchImpl: async () => jsonResponse({ ok: true, data: {} }) });
  await client.login('secret', '8h');
  local.setItem('auth.session', JSON.stringify({ token: 'old', expiresAt: Date.now() - 1000 }));
  assert.equal(client.getSession(), null);
  assert.equal(local.getItem('auth.session'), null);
});

test('GET 新鲜缓存命中不重复请求', async () => {
  let calls = 0;
  const { client } = makeClient({
    fetchImpl: async () => {
      calls += 1;
      return jsonResponse({ ok: true, data: { items: [1] } });
    },
  });
  const a = await client.get('/api/notes');
  const b = await client.get('/api/notes');
  assert.equal(calls, 1);
  assert.deepEqual(a, { items: [1] });
  assert.deepEqual(b, a);
});

test('GET stale 缓存先返回旧值并后台刷新', async () => {
  let calls = 0;
  let fakeNow = 0;
  const { client } = makeClient({
    getCacheTtlMs: 100,
    now: () => fakeNow,
    fetchImpl: async () => {
      calls += 1;
      return jsonResponse({ ok: true, data: { n: calls } });
    },
  });
  await client.get('/api/notes'); // miss → fetch(1)，缓存过期点 t=100
  fakeNow = 150; // 缓存已过期
  const second = await client.get('/api/notes'); // stale：立即返回旧值 + 后台刷新 fetch(2)
  assert.equal(second.n, 1);
  await new Promise((r) => setTimeout(r, 10)); // 等后台刷新写入缓存（过期点 150+100=250）
  fakeNow = 160;
  const third = await client.get('/api/notes'); // 新缓存仍新鲜 → 不再请求
  assert.equal(calls, 2);
  assert.equal(third.n, 2);
});

test('POST 使集合缓存失效', async () => {
  let calls = 0;
  const { client } = makeClient({
    fetchImpl: async () => {
      calls += 1;
      return jsonResponse({ ok: true, data: { n: calls } });
    },
  });
  await client.get('/api/notes');
  await client.post('/api/notes', { title: 'x' });
  await client.get('/api/notes');
  assert.equal(calls, 3);
});

test('notes 写操作同时失效 dashboard 聚合缓存', async () => {
  let calls = 0;
  const { client } = makeClient({
    fetchImpl: async () => {
      calls += 1;
      return jsonResponse({ ok: true, data: { n: calls } });
    },
  });
  await client.get('/api/dashboard/overview');
  await client.post('/api/notes', { title: 'x' });
  await client.get('/api/dashboard/overview');
  assert.equal(calls, 3);
});

test('cache:false 绕过缓存', async () => {
  let calls = 0;
  const { client } = makeClient({
    fetchImpl: async () => {
      calls += 1;
      return jsonResponse({ ok: true, data: { n: calls } });
    },
  });
  await client.get('/api/notes', { cache: false });
  await client.get('/api/notes', { cache: false });
  assert.equal(calls, 2);
});

test('并发 GET 合并去重', async () => {
  let calls = 0;
  let resolveFetch;
  const gate = new Promise((r) => {
    resolveFetch = r;
  });
  const { client } = makeClient({
    fetchImpl: async () => {
      calls += 1;
      await gate;
      return jsonResponse({ ok: true, data: { ok: true } });
    },
  });
  const p1 = client.get('/api/notes');
  const p2 = client.get('/api/notes');
  resolveFetch();
  const [a, b] = await Promise.all([p1, p2]);
  assert.equal(calls, 1);
  assert.equal(a.ok, true);
  assert.equal(b.ok, true);
});

test('post/put/del 使用对应方法', async () => {
  const methods = [];
  const { client } = makeClient({
    fetchImpl: async (url, opts) => {
      methods.push(`${opts.method} ${url}`);
      return jsonResponse({ ok: true, data: {} });
    },
  });
  await client.post('/api/notes', { title: 'x' });
  await client.put('/api/notes/1', { title: 'y' });
  await client.del('/api/notes/1');
  assert.deepEqual(methods, ['POST /api/notes', 'PUT /api/notes/1', 'DELETE /api/notes/1']);
});
