import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { TASKS, LABELS, STATUSES, PRIORITIES } from '../../src/modules/tasks/views/tasks/tasks-data.js';
import {
  state, filteredTasks, pageCount, pageTasks, selectedCount, pageNumbers,
  mutateRow, removeTasks,
} from '../../src/modules/tasks/views/tasks/tasks-state.js';

beforeEach(() => {
  // 重置状态（模块级单例）
  state.search = '';
  state.filterStatus = [];
  state.filterPriority = [];
  state.filterSearch = { status: '', priority: '' };
  state.sort = { key: '', dir: '' };
  state.page = 1;
  state.pageSize = 10;
  state.selection = {};
  state.visibility = { title: true, status: true, priority: true };
  state.dialog = null;
  state.currentRow = null;
});

test('种子数据：100 条任务，ID 唯一且来自合法选项', () => {
  assert.equal(TASKS.length, 100);
  const ids = new Set(TASKS.map((t) => t.id));
  assert.equal(ids.size, 100, '任务 ID 必须唯一');
  for (const t of TASKS) {
    assert.match(t.id, /^TASK-\d{4}$/);
    assert.ok(LABELS.some((l) => l.value === t.label), `非法 label: ${t.label}`);
    assert.ok(STATUSES.some((s) => s.value === t.status), `非法 status: ${t.status}`);
    assert.ok(PRIORITIES.some((p) => p.value === t.priority), `非法 priority: ${t.priority}`);
  }
});

test('filteredTasks：无过滤时返回全部 100 条', () => {
  assert.equal(filteredTasks().length, 100);
});

test('filteredTasks：按标题/ID 子串搜索（不区分大小写）', () => {
  const target = TASKS[0];
  state.search = target.id.toLowerCase();
  const byId = filteredTasks();
  assert.ok(byId.length >= 1 && byId.every((t) => t.id.toLowerCase().includes(target.id.toLowerCase())));

  state.search = target.title.slice(0, 5).toUpperCase();
  const byTitle = filteredTasks();
  assert.ok(byTitle.length >= 1 && byTitle.every((t) => t.title.toLowerCase().includes(target.title.slice(0, 5).toLowerCase())));
});

test('filteredTasks：状态/优先级分面过滤与组合', () => {
  const status = STATUSES[0].value;
  state.filterStatus = [status];
  assert.ok(filteredTasks().every((t) => t.status === status));
  assert.ok(filteredTasks().length < 100, '单一状态过滤后应少于全量');

  const priority = PRIORITIES[0].value;
  state.filterPriority = [priority];
  const both = filteredTasks();
  assert.ok(both.every((t) => t.status === status && t.priority === priority));
});

test('filteredTasks：排序升/降（相邻对断言，容忍重复标题的稳定排序）', () => {
  state.sort = { key: 'title', dir: 'asc' };
  const asc = filteredTasks().map((t) => t.title.toLowerCase());
  for (let i = 1; i < asc.length; i += 1) {
    assert.ok(asc[i - 1] <= asc[i], `升序断裂：${asc[i - 1]} > ${asc[i]}`);
  }

  state.sort = { key: 'title', dir: 'desc' };
  const desc = filteredTasks().map((t) => t.title.toLowerCase());
  for (let i = 1; i < desc.length; i += 1) {
    assert.ok(desc[i - 1] >= desc[i], `降序断裂：${desc[i - 1]} < ${desc[i]}`);
  }
});

test('pageCount/pageTasks：分页切片正确', () => {
  state.pageSize = 10;
  assert.equal(pageCount(), 10);
  const p1 = pageTasks();
  assert.equal(p1.length, 10);
  state.page = 10;
  const p10 = pageTasks();
  assert.equal(p10.length, 10);
  // 两页内容不重叠
  const ids = new Set([...p1, ...p10].map((t) => t.id));
  assert.equal(ids.size, 20);
});

test('selectedCount：只统计仍存在的任务', () => {
  state.selection = { [TASKS[0].id]: true, 'TASK-9999': true };
  assert.equal(selectedCount(), 1);
});

test('pageNumbers：省略号规则（复刻参考实现）', () => {
  assert.deepEqual(pageNumbers(1, 5), [1, 2, 3, 4, 5]);
  assert.deepEqual(pageNumbers(1, 10), [1, 2, 3, 4, '...', 10]);
  assert.deepEqual(pageNumbers(5, 10), [1, '...', 4, 5, 6, '...', 10]);
  assert.deepEqual(pageNumbers(10, 10), [1, '...', 7, 8, 9, 10]);
});

test('mutateRow：单行字段就地更新', () => {
  const target = TASKS[0];
  mutateRow(target.id, { status: 'done', priority: 'critical' });
  const updated = TASKS.find((t) => t.id === target.id);
  assert.equal(updated.status, 'done');
  assert.equal(updated.priority, 'critical');
});

test('removeTasks：删除匹配任务且保持数组单例', () => {
  const target = TASKS[0];
  removeTasks((t) => t.id !== target.id);
  assert.equal(TASKS.length, 99);
  assert.ok(!TASKS.some((t) => t.id === target.id));
});
