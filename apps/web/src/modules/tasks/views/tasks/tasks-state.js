/**
 * tasks 视图 —— 状态与纯逻辑（移植自参考项目 js/modules/tasks/module.js 状态段）。
 *
 * - state：搜索词/分面过滤/排序/分页/选择/字段显隐/弹层；
 * - filteredTasks/pageCount/pageTasks/selectedCount/pageNumbers：纯函数，可单测；
 * - mutateRow：单行字段就地更新（新增任务用 TASKS.unshift，与参考一致）。
 */

import { TASKS } from './tasks-data.js';

/** 表格状态（模块级单例，路由重进会重新挂载视图——参考项目为闭包内单例，语义一致）。 */
export const state = {
  search: '',
  filterStatus: [], // 选中值数组
  filterPriority: [],
  filterSearch: { status: '', priority: '' }, // 过滤器弹层内的搜索词
  filterVisibility: { status: true, priority: true }, // 「过滤」下拉逐项控制各过滤按钮显隐（新增，参考项目无此控件）
  sort: { key: '', dir: '' },
  page: 1,
  pageSize: 10,
  selection: {}, // id → true
  visibility: { title: true, status: true, priority: true },
  table: { header: true, headerBold: true, align: 'left', zebra: false }, // 表格设置（新增，参考项目无此控件）
  dialog: null, // create | update | import | delete | bulk-delete
  currentRow: null,
};

/** 搜索 + 分面过滤 + 排序后的任务列表。 */
export function filteredTasks() {
  const q = state.search.trim().toLowerCase();
  let rows = TASKS.filter((t) => {
    if (q && t.id.toLowerCase().indexOf(q) === -1 && t.title.toLowerCase().indexOf(q) === -1) {
      return false;
    }
    if (state.filterStatus.length && state.filterStatus.indexOf(t.status) === -1) return false;
    if (state.filterPriority.length && state.filterPriority.indexOf(t.priority) === -1) return false;
    return true;
  });
  if (state.sort.key) {
    const dir = state.sort.dir === 'desc' ? -1 : 1;
    rows = rows.slice().sort((a, b) => {
      const av = String(a[state.sort.key]).toLowerCase();
      const bv = String(b[state.sort.key]).toLowerCase();
      return av < bv ? -dir : av > bv ? dir : 0;
    });
  }
  return rows;
}

export function pageCount() {
  return Math.max(1, Math.ceil(filteredTasks().length / state.pageSize));
}

export function pageTasks() {
  const rows = filteredTasks();
  const start = (state.page - 1) * state.pageSize;
  return rows.slice(start, start + state.pageSize);
}

export function selectedCount() {
  return Object.keys(state.selection).filter((id) => (
    state.selection[id] && TASKS.some((t) => t.id === id)
  )).length;
}

/** 页码省略号（复刻参考实现：当前页前后 3 个 + 首尾）。 */
export function pageNumbers(current, total) {
  const max = 5;
  const out = [];
  if (total <= max) {
    for (let i = 1; i <= total; i += 1) out.push(i);
  } else {
    out.push(1);
    if (current <= 3) {
      for (let j = 2; j <= 4; j += 1) out.push(j);
      out.push('...', total);
    } else if (current >= total - 2) {
      out.push('...');
      for (let k = total - 3; k <= total; k += 1) out.push(k);
    } else {
      out.push('...');
      for (let m = current - 1; m <= current + 1; m += 1) out.push(m);
      out.push('...', total);
    }
  }
  return out;
}

/** 单行字段就地更新（不替换数组引用，保持 TASKS 单例）。 */
export function mutateRow(id, patch) {
  for (let i = 0; i < TASKS.length; i += 1) {
    if (TASKS[i].id === id) {
      TASKS[i] = { ...TASKS[i], ...patch };
      break;
    }
  }
}

/** 删除任务（返回剩余数组，参考项目直接重赋值 TASKS）。 */
export function removeTasks(predicate) {
  const kept = TASKS.filter(predicate);
  TASKS.length = 0;
  TASKS.push(...kept);
  return TASKS;
}
