import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  PAGES, isDocsPage, BODY_BUILDERS,
  introductionBody, getStartedBody, tutorialsBody, changelogBody,
} from '../../src/modules/docs/views/docs/docs-data.js';

/** 恒等 t：返回 key 本身（把 key 当文案），用于断言正文引用了正确的命名空间 key。 */
const identityT = (key) => key;

/** 断言一段正文不含未解析的 key（undefined / 命名空间拼写错误）且非空。 */
function assertCleanBody(body) {
  assert.ok(body && body.length > 0, '正文非空');
  assert.ok(!body.includes('undefined'), '正文不应出现 undefined（i18n key 缺失）');
  assert.ok(!body.includes('docs.undefined'), '正文不应出现 docs.undefined（命名空间错位）');
}

test('页面元信息：4 个子模块都有图标与 i18n 命名空间', () => {
  assert.deepEqual(Object.keys(PAGES).sort(), ['changelog', 'get-started', 'introduction', 'tutorials']);
  for (const id of Object.keys(PAGES)) {
    assert.ok(PAGES[id].icon, `${id} 应有英雄区图标`);
    assert.ok(PAGES[id].nsKey, `${id} 应有 i18n 命名空间`);
    assert.ok(BODY_BUILDERS[id], `${id} 应有正文构建器`);
  }
});

test('页面元信息：get-started 的命名空间用驼峰 getStarted（子模块 id 为连字符）', () => {
  assert.equal(PAGES['get-started'].nsKey, 'getStarted');
  // 其余与子模块 id 一致
  assert.equal(PAGES.introduction.nsKey, 'introduction');
  assert.equal(PAGES.tutorials.nsKey, 'tutorials');
  assert.equal(PAGES.changelog.nsKey, 'changelog');
});

test('isDocsPage：只认合法的 4 个子模块 id', () => {
  assert.ok(['introduction', 'get-started', 'tutorials', 'changelog'].every(isDocsPage));
  assert.ok(!isDocsPage('introduction/foo'));
  assert.ok(!isDocsPage(''));
});

test('introductionBody：含架构/零依赖/解耦三节与 4 条列表；无未解析 key', () => {
  const body = introductionBody(identityT);
  assertCleanBody(body);
  assert.ok(body.includes('docs.introduction.s1'));
  assert.ok(body.includes('docs.introduction.s2'));
  assert.ok(body.includes('docs.introduction.s3'));
  assert.ok(body.includes('docs.introduction.l1'));
  assert.ok(body.includes('docs.introduction.l4'));
  assert.ok(body.includes('<ul'));
});

test('getStartedBody：三步有序列表以 code 呈现；无未解析 key', () => {
  const body = getStartedBody(identityT);
  assertCleanBody(body);
  assert.ok(body.includes('docs.getStarted.s2'));
  assert.ok(body.includes('docs.getStarted.step1'));
  assert.ok(body.includes('docs.getStarted.step3'));
  assert.ok(body.includes('<ol'));
  assert.ok(body.includes('<code>'));
});

test('tutorialsBody：两段代码块以 pre>code 呈现；无未解析 key', () => {
  const body = tutorialsBody(identityT);
  assertCleanBody(body);
  assert.ok(body.includes('docs.tutorials.code1'));
  assert.ok(body.includes('docs.tutorials.code2'));
  assert.ok((body.match(/<pre>/g) || []).length >= 2, '应有两段 pre 代码块');
});

test('changelogBody：版本标题 + 5 条变更清单；无未解析 key', () => {
  const body = changelogBody(identityT);
  assertCleanBody(body);
  assert.ok(body.includes('docs.changelog.v1'));
  assert.ok(body.includes('docs.changelog.l1'));
  assert.ok(body.includes('docs.changelog.l5'));
  assert.ok(body.includes('<ul'));
});