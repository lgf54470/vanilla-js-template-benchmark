/**
 * tasks 视图 —— 数据（移植自参考项目 js/modules/tasks/module.js 数据段）。
 *
 * 与参考项目完全一致：mulberry32(20240817) 确定性种子生成 100 条任务
 * （ID 唯一、每次加载一致），无后端接口。
 */

/** 标签选项。 */
export const LABELS = [
  { value: 'bug', label: 'Bug' },
  { value: 'feature', label: 'Feature' },
  { value: 'documentation', label: 'Documentation' },
];

/** 状态选项（含图标）。 */
export const STATUSES = [
  { value: 'backlog', label: 'Backlog', icon: 'circle-help' },
  { value: 'todo', label: 'Todo', icon: 'circle' },
  { value: 'in progress', label: 'In Progress', icon: 'timer' },
  { value: 'done', label: 'Done', icon: 'circle-check' },
  { value: 'canceled', label: 'Canceled', icon: 'circle-off' },
];

/** 优先级选项（含图标）。 */
export const PRIORITIES = [
  { value: 'low', label: 'Low', icon: 'arrow-down' },
  { value: 'medium', label: 'Medium', icon: 'arrow-right' },
  { value: 'high', label: 'High', icon: 'arrow-up' },
  { value: 'critical', label: 'Critical', icon: 'circle-alert' },
];

export const PAGE_SIZES = [10, 20, 30, 40, 50];

/** 按 value 查找选项。 */
export function byValue(arr, v) {
  return arr.find((x) => x.value === v) ?? null;
}

/* ---------- 固定种子数据（100 条，每次加载一致） ---------- */
function mulberry32(seed) {
  return function () {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const WORDS = [
  'implement', 'design', 'review', 'refactor', 'optimize', 'document', 'fix', 'integrate',
  'migrate', 'configure', 'validate', 'monitor', 'dashboard', 'checkout', 'payment', 'auth',
  'session', 'webhook', 'notification', 'search', 'filter', 'pagination', 'sidebar', 'layout',
  'theme', 'component', 'table', 'form', 'dialog', 'toast', 'export', 'import', 'endpoint',
  'database', 'schema', 'migration', 'index', 'caching', 'rate-limit', 'logging',
  'error-handling', 'responsive', 'accessibility', 'dark-mode', 'onboarding', 'billing',
  'subscription', 'reporting', 'analytics', 'sync', 'batch', 'queue', 'upload', 'preview',
];

const VERBS = [
  'flow', 'page', 'system', 'module', 'service', 'view', 'pipeline', 'workflow', 'API', 'UX',
  'UI', 'panel', 'modal', 'card', 'screen',
];

/** 生成任务标题（与参考项目同款词库组合）。 */
function buildSeedTasks() {
  const rnd = mulberry32(20240817);
  const pick = (arr) => arr[Math.floor(rnd() * arr.length)];
  const int = (min, max) => Math.floor(rnd() * (max - min + 1)) + min;
  const title = () => {
    const w = pick(WORDS);
    const v = pick(VERBS);
    return `${w.charAt(0).toUpperCase()}${w.slice(1)} ${v} #${int(1, 99)}`;
  };
  const out = [];
  const usedIds = {};
  for (let i = 0; i < 100; i += 1) {
    let id;
    do {
      id = `TASK-${int(1000, 9999)}`;
    } while (usedIds[id]);
    usedIds[id] = true;
    out.push({
      id,
      title: title(),
      status: pick(STATUSES).value,
      label: pick(LABELS).value,
      priority: pick(PRIORITIES).value,
    });
  }
  return out;
}

/** 100 条固定任务（模块加载时生成一次，后续增删改只改这份数组）。 */
export const TASKS = buildSeedTasks();
