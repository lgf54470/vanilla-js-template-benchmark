import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { createMemoryDb, nullLogger } from './helpers.js';
import { createNotesRepository } from '../../src/modules/notes/repository.js';
import { createNotesService } from '../../src/modules/notes/service.js';

let db;
let service;

beforeEach(async () => {
  db = await createMemoryDb();
  const repository = createNotesRepository(db);
  service = createNotesService({ repository, logger: nullLogger });
});

test('createNote persists note with normalized title', async () => {
  const note = await service.createNote({ title: '  第一篇  ', content: 'hello' });
  assert.equal(note.title, '第一篇');
  assert.equal(note.content, 'hello');
  assert.ok(note.id);
  assert.deepEqual(note.tags, []);
});

test('createNote rejects empty title', async () => {
  await assert.rejects(service.createNote({ title: '  ' }), (err) => err.code === 'VALIDATION_ERROR');
});

test('createNote with tags returns tag objects', async () => {
  const tag = await service.createTag({ name: '工作' });
  const note = await service.createNote({ title: 't', tagIds: [tag.id] });
  assert.equal(note.tags.length, 1);
  assert.equal(note.tags[0].name, '工作');
});

test('createNote ignores unknown tag ids', async () => {
  const tag = await service.createTag({ name: '真实标签' });
  const note = await service.createNote({ title: 't', tagIds: ['no-such-tag', tag.id] });
  assert.equal(note.tags.length, 1);
  assert.equal(note.tags[0].name, '真实标签');
});

test('listNotes cursor pagination walks all items without overlap', async () => {
  const created = [];
  for (let i = 1; i <= 7; i += 1) {
    created.push(await service.createNote({ title: `n${i}` }));
  }
  // 第一页
  const page1 = await service.listNotes({ limit: 3 });
  assert.equal(page1.items.length, 3);
  assert.ok(page1.nextCursor);
  // 第二页（游标）
  const page2 = await service.listNotes({ limit: 3, cursor: page1.nextCursor });
  assert.equal(page2.items.length, 3);
  assert.ok(page2.nextCursor);
  // 第三页
  const page3 = await service.listNotes({ limit: 3, cursor: page2.nextCursor });
  assert.equal(page3.items.length, 1);
  assert.equal(page3.nextCursor, null);
  // 无重叠
  const ids = [...page1.items, ...page2.items, ...page3.items].map((n) => n.id);
  assert.equal(new Set(ids).size, 7);
});

test('listNotes filtered by tag', async () => {
  const tag = await service.createTag({ name: '精选' });
  await service.createNote({ title: 'a', tagIds: [tag.id] });
  await service.createNote({ title: 'b' });
  const { items } = await service.listNotes({ tagId: tag.id });
  assert.equal(items.length, 1);
  assert.equal(items[0].title, 'a');
});

test('getNote 404 for missing note', async () => {
  await assert.rejects(service.getNote('missing'), (err) => err.code === 'NOTES_NOT_FOUND');
});

test('updateNote replaces tags', async () => {
  const t1 = await service.createTag({ name: '旧' });
  const t2 = await service.createTag({ name: '新' });
  const note = await service.createNote({ title: 't', tagIds: [t1.id] });
  const updated = await service.updateNote(note.id, { title: 't2', content: 'c2', tagIds: [t2.id] });
  assert.equal(updated.title, 't2');
  assert.deepEqual(updated.tags.map((t) => t.name), ['新']);
});

test('deleteNote removes note and links', async () => {
  const tag = await service.createTag({ name: 'x' });
  const note = await service.createNote({ title: 't', tagIds: [tag.id] });
  await service.deleteNote(note.id);
  await assert.rejects(service.getNote(note.id), (err) => err.code === 'NOTES_NOT_FOUND');
  // 标签仍在（级联只删关联）
  const { items } = await service.listTags({});
  assert.equal(items.length, 1);
});

test('tags: duplicate name rejected on create and rename', async () => {
  await service.createTag({ name: '同名' });
  await assert.rejects(service.createTag({ name: '同名' }), (err) => err.code === 'NOTES_TAG_DUPLICATE');
  const other = await service.createTag({ name: '另一' });
  // 改名为已存在的名字 → 拒绝
  await assert.rejects(service.updateTag(other.id, { name: '同名' }), (err) => err.code === 'NOTES_TAG_DUPLICATE');
  // 改名为新名字 → 成功
  const renamed = await service.updateTag(other.id, { name: '新名字' });
  assert.equal(renamed.name, '新名字');
});

test('listTags includes note counts', async () => {
  const tag = await service.createTag({ name: '计数' });
  await service.createNote({ title: 'a', tagIds: [tag.id] });
  await service.createNote({ title: 'b', tagIds: [tag.id] });
  const { items } = await service.listTags({});
  assert.equal(items[0].noteCount, 2);
});

test('deleteTag cascades links', async () => {
  const tag = await service.createTag({ name: '删我' });
  const note = await service.createNote({ title: 'a', tagIds: [tag.id] });
  await service.deleteTag(tag.id);
  const fetched = await service.getNote(note.id);
  assert.deepEqual(fetched.tags, []);
});
