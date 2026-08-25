/**
 * chat service 单元测试 —— 配置/密钥存取 + 会话 CRUD + 供应商解析（参考项目 chats 移植）。
 * 用真实 repository + 内存库，密钥加解密注入固定测试密钥（不依赖外部环境）。
 */

import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { createMemoryDb, nullLogger } from './helpers.js';
import { createChatRepository } from '../../src/modules/chat/repository.js';
import { createChatService } from '../../src/modules/chat/service.js';
import { defaultConfig } from '../../src/modules/chat/config.js';
import { encryptField, decryptField } from '../../src/core/crypto/index.js';

/** 测试用固定密钥（与集成测试 ENCRYPTION_KEY 一致）。 */
const TEST_KEY = 'YWJjZGVmZ2hpamtsbW5vcHFyc3R1dnd4eXoxMjM0NTY=';
const enc = (p) => encryptField(p, { encryptionKey: TEST_KEY });
const dec = (p) => decryptField(p, { encryptionKey: TEST_KEY });

let db;
let service;

beforeEach(async () => {
  db = await createMemoryDb();
  service = createChatService({
    repository: createChatRepository(db, { decrypt: dec }),
    encrypt: enc,
    decrypt: dec,
    logger: nullLogger,
  });
});

test('loadAll 返回默认配置与空 secrets', async () => {
  const { config, secrets } = await service.loadAll();
  assert.deepEqual(config.groups, []);
  assert.deepEqual(config.tags, []);
  assert.ok(config.prompts.length >= 1); // 内置提示词
  assert.equal(config.defaults.provider, 'opencode-go');
  assert.deepEqual(secrets.providerKeys, {});
  assert.deepEqual(secrets.searchKeys, {});
});

test('saveAll + loadAll 往返：分组/标签/默认参数保留', async () => {
  const payload = {
    config: {
      groups: [{ id: 'g1', name: '工作', sort: 0 }],
      tags: [{ id: 't1', name: '重要', color: '#ff0' }],
      defaults: { provider: 'openai', model: 'gpt-4o', params: { temperature: 0.3 } },
      prompts: [],
      mcp: [],
    },
    secrets: { providerKeys: { openai: 'sk-test' }, searchKeys: { tavily: 'tv-test' } },
  };
  const saved = await service.saveAll(payload);
  assert.equal(saved.config.groups[0].name, '工作');
  assert.equal(saved.config.defaults.model, 'gpt-4o');
  // 响应侧 apiKey 可见（wire 契约与参考一致）
  assert.deepEqual(saved.secrets.providerKeys, { openai: 'sk-test' });

  const { config, secrets } = await service.loadAll();
  assert.equal(config.groups[0].name, '工作');
  assert.equal(config.tags[0].color, '#ff0');
  assert.equal(config.defaults.provider, 'openai');
  assert.equal(config.defaults.params.temperature, 0.3);
  assert.equal(secrets.providerKeys.openai, 'sk-test');
  assert.equal(secrets.searchKeys.tavily, 'tv-test');
});

test('MCP apiKey 不落明文 config，加载后按 id 回填', async () => {
  await service.saveAll({
    config: {
      mcp: [{ id: 'ctx7', name: 'context7', url: 'https://mcp.context7.com/mcp', enabled: true, apiKey: 'sk-mcp' }],
    },
    secrets: {},
  });
  const { config } = await service.loadAll();
  assert.equal(config.mcp[0].id, 'ctx7');
  assert.equal(config.mcp[0].apiKey, 'sk-mcp');
  // 明文落库检查：chat_config.config 不含 sk-mcp（密钥只在加密 secrets 中）
  const rows = await db.query('SELECT config, secrets FROM chat_config');
  assert.equal(rows.length, 1);
  assert.ok(!rows[0].config.includes('sk-mcp'));
  assert.ok(!rows[0].secrets.includes('sk-mcp'));
  // secrets 是密文（可解密回明文）
  const revealed = JSON.parse(await dec(rows[0].secrets));
  assert.equal(revealed.mcpKeys.ctx7, 'sk-mcp');
});

test('saveAll 写全局 llm:mcp（与设置页共享 MCP 列表）', async () => {
  await service.saveAll({
    config: { mcp: [{ id: 'm1', name: 'M1', url: 'https://example.com/mcp', enabled: true }] },
    secrets: {},
  });
  const rows = await db.query("SELECT value FROM app_settings WHERE key = 'llm:mcp' AND workspace_id = 'global'");
  assert.equal(rows.length, 1);
  const mcp = JSON.parse(rows[0].value);
  assert.equal(mcp[0].id, 'm1');
});

test('会话 CRUD：新建/列表/详情/批量删除', async () => {
  const c1 = await service.upsertConversation({ title: '讨论 A', messages: [] });
  assert.ok(c1.id);
  assert.equal(c1.title, '讨论 A');
  assert.equal(c1.messageCount, undefined); // 详情含 messages；列表才有 messageCount

  const list = await service.listConversations();
  assert.equal(list.length, 1);
  assert.equal(list[0].messageCount, 0);
  assert.ok('preview' in list[0]);
  assert.ok(!('messages' in list[0])); // 列表不返回 messages

  // 追加消息后更新
  const msgs = [{ role: 'user', content: '你好', createdAt: new Date().toISOString() }];
  await service.upsertConversation({ id: c1.id, title: '讨论 A', messages: msgs });
  const detail = await service.getConversation(c1.id);
  assert.equal(detail.messages.length, 1);
  assert.equal(detail.messages[0].content, '你好');

  // 列表预览取最后一条
  const list2 = await service.listConversations();
  assert.equal(list2[0].preview, '你好');
  assert.equal(list2[0].previewRole, 'user');

  // 批量删除
  const del = await service.deleteConversations([c1.id, 'nope']);
  assert.equal(del.removed, 1);
  assert.equal((await service.listConversations()).length, 0);
});

test('会话 upsert 保留 created_at 且置顶字段生效', async () => {
  const c = await service.upsertConversation({ title: '置顶会话' });
  const createdAt = c.createdAt;
  await new Promise((r) => setTimeout(r, 5));
  const updated = await service.upsertConversation({ id: c.id, title: '置顶会话', pinned: true });
  assert.equal(updated.createdAt, createdAt); // created_at 不被覆盖
  assert.equal(updated.pinned, true);

  const c2 = await service.upsertConversation({ title: '普通会话' });
  const list = await service.listConversations();
  assert.equal(list[0].id, c.id); // pinned 置顶
  assert.equal(list[0].pinned, true);
  assert.equal(list[1].id, c2.id);
});

test('供应商目录与解析', async () => {
  const catalog = service.listCatalog();
  assert.ok(catalog.length >= 20);
  const openai = catalog.find((p) => p.id === 'openai');
  assert.equal(openai.kind, 'openai');

  const { config } = await service.loadAll();
  const provider = service.resolveProvider(config, 'openai');
  assert.equal(provider.baseUrl, 'https://api.openai.com/v1');
  assert.equal(service.resolveProvider(config, 'no-such'), null);

  // 自定义供应商可解析
  await service.saveAll({
    config: { providers: [{ id: 'custom-x', name: 'Custom', baseUrl: 'https://custom.example/v1', kind: 'openai' }] },
    secrets: {},
  });
  const { config: cfg2 } = await service.loadAll();
  assert.equal(service.resolveProvider(cfg2, 'custom-x').name, 'Custom');
});

test('normalizeConfig 白名单：非法分组/超长字段被清洗', async () => {
  const { normalizeConfig } = await import('../../src/modules/chat/config.js');
  const input = {
    groups: [{ id: 'bad id!', name: '   ' }, { id: 'ok', name: '合法' }],
    providers: [{ id: 'p', name: 'P', baseUrl: 'x'.repeat(500) }],
    defaults: { params: { temperature: 99, maxTokens: -5 } },
  };
  const normalized = normalizeConfig(input);
  assert.equal(normalized.groups.length, 1); // 非法 id 与空名被剔除
  assert.equal(normalized.groups[0].id, 'ok');
  assert.equal(normalized.providers[0].baseUrl.length, 300); // 超长截断
  assert.equal(normalized.defaults.params.temperature, 2); // 钳制到 [0,2]
  assert.equal(normalized.defaults.params.maxTokens, 1); // 钳制到 [1, 2e6]
});
