/**
 * tasks 视图 —— 组件与交互（移植自参考项目 js/modules/tasks/module.js 行为段）。
 *
 * - 事件委托挂在视图根节点（卸载自动清理），替代参考项目的 document 全局委托；
 * - 重渲染仅替换 [data-task-region]，并对仍在编辑中的输入（搜索/草稿标题/确认词）
 *   恢复焦点与光标——参考项目重渲染后丢失焦点导致搜索只能输入一个字符，
 *   这是对参考项目缺陷的修复（交互结果与参考意图一致：边输入边过滤）；
 * - 弹层（抽屉/确认/导入）渲染进视图内 [data-tasks-dialog-root]。
 */

import { BaseComponent, defineComponent } from '../../../../core/component/index.js';
import { toast } from '../../../../shared/utils/ui.js';
import { LABELS, STATUSES, PRIORITIES, TASKS, byValue } from './tasks-data.js';
import {
  state, filteredTasks, pageCount, pageTasks, mutateRow, removeTasks,
} from './tasks-state.js';
import { renderMainHtml, tableRegionHtml, filterOptionsHtml } from './tasks-render.js';
import { renderDialogInto } from './tasks-dialog.js';

/** 搜索/草稿输入的可恢复焦点属性（重渲染后恢复焦点与光标）。 */
const FOCUS_ATTRS = [
  'data-task-search',
  'data-task-filter-search',
  'data-draft-title',
  'data-task-bulk-delete-input',
];

/** 抽屉草稿与校验错误（参考项目同名闭包变量）。 */
let draft = { title: '', status: '', label: '', priority: '' };
let draftError = {};
let bulkDeleteInput = '';

class TasksView extends BaseComponent {
  connectedCallback() {
    super.connectedCallback();
    this.on(this, 'click', (e) => this.onClick(e));
    this.on(this, 'input', (e) => this.onInput(e));
    this.on(this, 'change', (e) => this.onChange(e));
  }

  /* ---------- 重渲染 ---------- */

  /** 替换 [data-task-region]；若焦点在搜索/草稿输入上则恢复焦点与光标。 */
  rerender() {
    const region = this.querySelector('[data-task-region]');
    if (!region) return;
    const active = document.activeElement;
    let focusAttr = null;
    let caret = 0;
    if (active && active.getAttribute) {
      for (const attr of FOCUS_ATTRS) {
        if (active.hasAttribute(attr)) {
          focusAttr = attr;
          caret = active.selectionStart ?? 0;
          break;
        }
      }
    }
    region.outerHTML = tableRegionHtml(this.t);
    if (focusAttr) {
      const el = this.querySelector(`[${focusAttr}]`);
      if (el) {
        el.focus();
        if (typeof el.setSelectionRange === 'function') el.setSelectionRange(caret, caret);
      }
    }
  }

  /** 重绘弹层（新建/编辑/删除/多删/导入）。 */
  renderDialog() {
    const root = this.querySelector('[data-tasks-dialog-root]');
    renderDialogInto(root, this.t, state.dialog, draft, draftError, state.currentRow, bulkDeleteInput, () => this.selectedCount());
  }

  selectedCount() {
    return Object.keys(state.selection).filter((id) => (
      state.selection[id] && TASKS.some((t) => t.id === id)
    )).length;
  }

  setPage(p) {
    const total = pageCount();
    state.page = Math.max(1, Math.min(total, p));
    this.rerender();
  }

  openDrawer(mode, row) {
    state.dialog = mode;
    state.currentRow = row || null;
    draft = {
      title: row ? row.title : '',
      status: row ? row.status : '',
      label: row ? row.label : '',
      priority: row ? row.priority : '',
    };
    draftError = {};
    this.renderDialog();
  }

  saveDraft() {
    const t = this.t;
    draftError = {};
    if (!draft.title.trim()) draftError.title = t('tasks.drawer.errTitle');
    if (!draft.status) draftError.status = t('tasks.drawer.errStatus');
    if (!draft.label) draftError.label = t('tasks.drawer.errLabel');
    if (!draft.priority) draftError.priority = t('tasks.drawer.errPriority');
    if (Object.keys(draftError).length) {
      this.renderDialog();
      return;
    }
    if (state.currentRow) {
      mutateRow(state.currentRow.id, {
        title: draft.title.trim(),
        status: draft.status,
        label: draft.label,
        priority: draft.priority,
      });
      toast(`Task ${state.currentRow.id} has been updated.`, 'default');
    } else {
      const used = {};
      TASKS.forEach((x) => {
        used[x.id] = true;
      });
      let nid;
      do {
        nid = `TASK-${(Math.floor(Math.random() * 9000) + 1000)}`;
      } while (used[nid]);
      TASKS.unshift({ id: nid, title: draft.title.trim(), status: draft.status, label: draft.label, priority: draft.priority });
      state.page = 1;
      toast(`Task ${nid} has been created.`, 'default');
    }
    state.dialog = null;
    state.currentRow = null;
    this.renderDialog();
    this.rerender();
  }

  /* ---------- 事件委托 ---------- */

  onClick(e) {
    const target = e.target;
    if (!target || !target.closest) return;

    // 打开弹层（新建 / 导入）
    const openBtn = target.closest('[data-task-open]');
    if (openBtn) {
      if (openBtn.getAttribute('data-task-open') === 'create') this.openDrawer('create', null);
      else state.dialog = 'import';
      this.renderDialog();
      return;
    }
    // 行操作：编辑 / 删除 / 标签子菜单
    const rowEdit = target.closest('[data-task-row-edit]');
    if (rowEdit) {
      const editRow = TASKS.find((x) => x.id === rowEdit.getAttribute('data-task-row-edit'));
      if (editRow) this.openDrawer('update', editRow);
      return;
    }
    const rowDelete = target.closest('[data-task-row-delete]');
    if (rowDelete) {
      const delRow = TASKS.find((x) => x.id === rowDelete.getAttribute('data-task-row-delete'));
      if (delRow) {
        state.dialog = 'delete';
        state.currentRow = delRow;
        this.renderDialog();
      }
      return;
    }
    const rowLabel = target.closest('[data-task-row-label]');
    if (rowLabel) {
      mutateRow(rowLabel.getAttribute('data-task-row-label'), { label: rowLabel.getAttribute('data-value') });
      this.rerender();
      return;
    }
    // 行选择 / 全选
    const rowCheck = target.closest('[data-task-check]');
    if (rowCheck) {
      const cid = rowCheck.getAttribute('data-task-check');
      if (cid) {
        state.selection[cid] = !state.selection[cid];
        this.rerender();
      }
      return;
    }
    const checkAll = target.closest('[data-task-check-all]');
    if (checkAll) {
      const rows = pageTasks();
      const all = rows.length > 0 && rows.every((r) => state.selection[r.id]);
      rows.forEach((r) => {
        if (all) delete state.selection[r.id];
        else state.selection[r.id] = true;
      });
      this.rerender();
      return;
    }
    // 排序 / 重置排序 / 隐藏列
    const sortReset = target.closest('[data-task-sort-reset]');
    if (sortReset) {
      state.sort = { key: '', dir: '' }; // 恢复种子数组原始排序
      state.page = 1;
      this.rerender();
      return;
    }
    const sortOpt = target.closest('[data-task-sort-opt]');
    if (sortOpt) {
      state.sort = { key: sortOpt.getAttribute('data-key'), dir: sortOpt.getAttribute('data-task-sort-opt') };
      state.page = 1;
      this.rerender();
      return;
    }
    const hideCol = target.closest('[data-task-hide-col]');
    if (hideCol) {
      state.visibility[hideCol.getAttribute('data-key')] = false;
      this.rerender();
      return;
    }
    // 字段显隐（View 下拉）
    const viewCol = target.closest('[data-task-view-col]');
    if (viewCol) {
      const vk = viewCol.getAttribute('data-task-view-col');
      state.visibility[vk] = !state.visibility[vk];
      this.rerender();
      return;
    }
    // 「过滤」下拉逐项开关（控制左侧各过滤按钮显隐）
    const filterToggleCol = target.closest('[data-task-filter-toggle-col]');
    if (filterToggleCol) {
      const fk = filterToggleCol.getAttribute('data-task-filter-toggle-col');
      state.filterVisibility[fk] = !state.filterVisibility[fk];
      this.rerender();
      return;
    }
    // 「表格设置」下拉：表头显隐 / 表头加粗 / 对齐 / 斑马纹
    const tblHeader = target.closest('[data-task-tbl-header]');
    if (tblHeader) {
      state.table.header = !state.table.header;
      this.rerender();
      return;
    }
    const tblHeaderBold = target.closest('[data-task-tbl-header-bold]');
    if (tblHeaderBold) {
      state.table.headerBold = !state.table.headerBold;
      this.rerender();
      return;
    }
    const tblAlign = target.closest('[data-task-tbl-align]');
    if (tblAlign) {
      state.table.align = tblAlign.getAttribute('data-task-tbl-align');
      this.rerender();
      return;
    }
    const tblZebra = target.closest('[data-task-tbl-zebra]');
    if (tblZebra) {
      state.table.zebra = !state.table.zebra;
      this.rerender();
      return;
    }
    // 分面过滤器选项 / 清除
    const filterOpt = target.closest('[data-task-filter-opt]');
    if (filterOpt) {
      const fk = filterOpt.getAttribute('data-task-filter-opt');
      const fv = filterOpt.getAttribute('data-value');
      const arr = fk === 'status' ? state.filterStatus : state.filterPriority;
      const idx = arr.indexOf(fv);
      if (idx === -1) arr.push(fv);
      else arr.splice(idx, 1);
      state.page = 1;
      this.rerender();
      return;
    }
    const filterClear = target.closest('[data-task-filter-clear]');
    if (filterClear) {
      const ck = filterClear.getAttribute('data-task-filter-clear');
      if (ck === 'status') state.filterStatus = [];
      else state.filterPriority = [];
      state.page = 1;
      this.rerender();
      return;
    }
    // 重置
    const reset = target.closest('[data-task-reset]');
    if (reset) {
      state.search = '';
      state.filterStatus = [];
      state.filterPriority = [];
      state.filterSearch = { status: '', priority: '' };
      state.page = 1;
      this.rerender();
      return;
    }
    // 分页 / 每页行数
    const pageBtn = target.closest('[data-task-page]');
    if (pageBtn) {
      const cmd = pageBtn.getAttribute('data-task-page');
      if (cmd === 'first') this.setPage(1);
      else if (cmd === 'prev') this.setPage(state.page - 1);
      else if (cmd === 'next') this.setPage(state.page + 1);
      else if (cmd === 'last') this.setPage(pageCount());
      else this.setPage(parseInt(cmd, 10));
      return;
    }
    const pageSize = target.closest('[data-task-page-size]');
    if (pageSize) {
      state.pageSize = parseInt(pageSize.getAttribute('data-task-page-size'), 10);
      state.page = 1;
      this.rerender();
      return;
    }
    // 批量操作
    const clearSel = target.closest('[data-task-clear-selection]');
    if (clearSel) {
      state.selection = {};
      this.rerender();
      return;
    }
    const bulk = target.closest('[data-task-bulk]');
    if (bulk) {
      const bk = bulk.getAttribute('data-task-bulk');
      const bv = bulk.getAttribute('data-value');
      const ids = Object.keys(state.selection).filter((id) => state.selection[id]);
      ids.forEach((id) => mutateRow(id, bk === 'status' ? { status: bv } : { priority: bv }));
      state.selection = {};
      this.rerender();
      const label = bk === 'status'
        ? (byValue(STATUSES, bv) || {}).label
        : (byValue(PRIORITIES, bv) || {}).label;
      toast(
        `${bk === 'status' ? 'Status' : 'Priority'} updated to "${label}" for ${ids.length}${ids.length > 1 ? ' tasks.' : ' task.'}`,
        'default',
      );
      return;
    }
    const bulkExport = target.closest('[data-task-bulk-export]');
    if (bulkExport) {
      const ids2 = Object.keys(state.selection).filter((id) => state.selection[id]);
      state.selection = {};
      this.rerender();
      toast(`Exported ${ids2.length}${ids2.length > 1 ? ' tasks' : ' task'} to CSV.`, 'default');
      return;
    }
    const bulkDelete = target.closest('[data-task-bulk-delete]');
    if (bulkDelete) {
      state.dialog = 'bulk-delete';
      bulkDeleteInput = '';
      this.renderDialog();
      return;
    }
    // 抽屉保存
    const drawerSave = target.closest('[data-task-drawer-save]');
    if (drawerSave) {
      this.saveDraft();
      return;
    }
    // 抽屉字段（状态下拉）
    const dialogField = target.closest('[data-draft-field]');
    if (dialogField) {
      draft[dialogField.getAttribute('data-draft-field')] = dialogField.getAttribute('data-value');
      this.renderDialog();
      return;
    }
    // 弹层关闭 / 确认
    const dialogClose = target.closest('[data-task-dialog-close]');
    if (dialogClose) {
      state.dialog = null;
      state.currentRow = null;
      this.renderDialog();
      return;
    }
    const confirmDelete = target.closest('[data-task-confirm-delete]');
    if (confirmDelete) {
      const delRow2 = state.currentRow;
      if (delRow2) {
        removeTasks((x) => x.id !== delRow2.id);
        toast(`The task ${delRow2.id} has been deleted.`, 'default');
      }
      state.selection = {};
      state.dialog = null;
      state.currentRow = null;
      this.renderDialog();
      this.rerender();
      return;
    }
    const confirmBulk = target.closest('[data-task-confirm-bulk-delete]');
    if (confirmBulk) {
      if (bulkDeleteInput !== 'DELETE') {
        toast('Please type "DELETE" to confirm.', 'error');
        return;
      }
      const ids3 = Object.keys(state.selection).filter((id) => state.selection[id]);
      removeTasks((x) => !state.selection[x.id]);
      state.selection = {};
      state.dialog = null;
      this.renderDialog();
      this.rerender();
      toast(`Deleted ${ids3.length}${ids3.length > 1 ? ' tasks.' : ' task.'}`, 'default');
      return;
    }
    const confirmImport = target.closest('[data-task-confirm-import]');
    if (confirmImport) {
      const fileInput = this.querySelector('[data-task-import-file]');
      const file = fileInput && fileInput.files && fileInput.files[0];
      if (!file) {
        toast('Please upload a file.', 'error');
        return;
      }
      if (!/csv/.test((file.type || file.name).toLowerCase())) {
        toast('Please upload csv format.', 'error');
        return;
      }
      state.dialog = null;
      this.renderDialog();
      toast(`Imported "${file.name}" (${file.size} bytes).`, 'default');
      return;
    }
    // 点击遮罩关闭（仅点击背景，不点内容）
    const overlay = target.closest('[data-task-overlay]');
    if (overlay && target === overlay) {
      state.dialog = null;
      state.currentRow = null;
      this.renderDialog();
    }
  }

  onInput(e) {
    const target = e.target;
    if (!target || !target.closest) return;
    // 主搜索（整区域重渲染，含焦点恢复）
    if (target.closest('[data-task-search]')) {
      state.search = target.value;
      state.page = 1;
      this.rerender();
      return;
    }
    // 过滤器弹层内搜索（就地更新列表，保持下拉打开与输入焦点）
    if (target.closest('[data-task-filter-search]')) {
      const fk = target.getAttribute('data-task-filter-search');
      if (fk === 'status') state.filterSearch.status = target.value;
      else state.filterSearch.priority = target.value;
      const menu = target.closest('[data-dropdown-menu]');
      const list = menu ? menu.querySelector('.tk-filter-list') : null;
      if (list) list.innerHTML = filterOptionsHtml(fk);
      return;
    }
    // 抽屉草稿标题（仅更新草稿，不重渲染）
    if (target.closest('[data-draft-title]')) {
      draft.title = target.value;
      return;
    }
    // 批量删除确认词（仅更新状态 + 按钮可用性）
    if (target.closest('[data-task-bulk-delete-input]')) {
      bulkDeleteInput = target.value;
      const root = this.querySelector('[data-tasks-dialog-root]');
      const btn = root ? root.querySelector('[data-task-confirm-bulk-delete]') : null;
      if (btn) btn.disabled = bulkDeleteInput !== 'DELETE';
    }
  }

  onChange(e) {
    const target = e.target;
    if (!target || !target.closest) return;
    // 抽屉单选（label/priority）
    if (target.closest('[data-draft-radio]')) {
      draft[target.getAttribute('data-draft-radio')] = target.value;
      this.renderDialog();
    }
  }

  render() {
    const holder = document.createElement('div');
    holder.innerHTML = renderMainHtml(this.t);
    this.replaceChildren(holder);
  }
}

defineComponent('tasks-view', TasksView);
