/**
 * note-editor 视图：新建 / 编辑笔记。
 *
 * - noteId 为空 → 新建；否则加载并编辑；
 * - 标签：从已有标签多选（checkbox 风格 chip），保存时提交 tagIds；
 * - 编辑态提供删除按钮（ConfirmDialog 确认）。
 */

import { BaseComponent, defineComponent } from '../../../../core/component/index.js';
import { h } from '../../../../shared/utils/dom.js';
import { confirmDialog } from '../../../../shared/components/composed/confirm-dialog.js';
import { toast } from '../../../../shared/components/composed/toast.js';

class NoteEditorView extends BaseComponent {
  connectedCallback() {
    super.connectedCallback();
    this.selectedTagIds = new Set();
    this.loading = true;
    this.load();
  }

  async load() {
    this.loading = true;
    this.render();
    try {
      const [tagsRes, note] = await Promise.all([
        this.api.listTags({ limit: 100 }),
        this.noteId ? this.api.getNote(this.noteId) : Promise.resolve(null),
      ]);
      const { items: tags } = tagsRes;
      this.tags = tags;
      this.note = note;
      this.selectedTagIds = new Set((note?.tags ?? []).map((t) => t.id));
    } catch (err) {
      this.logger.error('note editor load failed', err, { noteId: this.noteId });
      this.loadError = err.message;
    } finally {
      this.loading = false;
      this.render();
    }
  }

  get titleValue() {
    return this.querySelector('#note-title')?.value ?? '';
  }

  get contentValue() {
    return this.querySelector('#note-content')?.value ?? '';
  }

  async save() {
    const title = this.titleValue.trim();
    if (!title) {
      toast.show({ title: this.t('notes.editor.titleRequired'), variant: 'warning' });
      return;
    }
    const payload = {
      title,
      content: this.contentValue,
      tagIds: [...this.selectedTagIds],
    };
    this.saving = true;
    this.render();
    try {
      if (this.noteId) {
        await this.api.updateNote(this.noteId, payload);
        toast.show({ title: this.t('notes.editor.updated'), variant: 'success' });
      } else {
        const created = await this.api.createNote(payload);
        toast.show({ title: this.t('notes.editor.created'), variant: 'success' });
        this.navigate(`/notes/${created.id}`);
        return;
      }
      this.navigate('/notes');
    } catch (err) {
      this.logger.error('note save failed', err, { noteId: this.noteId });
      toast.show({ title: this.t('notes.editor.saveFailed'), variant: 'error' });
    } finally {
      this.saving = false;
      this.render();
    }
  }

  async remove() {
    if (!this.note) return;
    const ok = await confirmDialog.show({
      title: this.t('notes.list.deleteTitle'),
      description: this.note.title,
      confirmText: this.t('common.delete'),
      cancelText: this.t('common.cancel'),
    });
    if (!ok) return;
    try {
      await this.api.deleteNote(this.noteId);
      toast.show({ title: this.t('notes.list.deleted'), variant: 'success' });
      this.navigate('/notes');
    } catch (err) {
      this.logger.error('note delete failed', err, { noteId: this.noteId });
      toast.show({ title: this.t('notes.list.deleteFailed'), variant: 'error' });
    }
  }

  render() {
    const t = this.t;
    const isEdit = Boolean(this.noteId);
    const tagChips = (this.tags ?? []).map((tag) => {
      const selected = this.selectedTagIds.has(tag.id);
      const chip = h('button', {
        class: ['notes-editor__tag', selected ? 'notes-editor__tag--selected' : ''].join(' '),
        type: 'button',
        'aria-pressed': String(selected),
        onClick: () => {
          if (selected) this.selectedTagIds.delete(tag.id);
          else this.selectedTagIds.add(tag.id);
          this.render();
        },
      }, tag.name);
      return chip;
    });

    this.replaceChildren(h('div', { class: 'notes-editor-view' }, [
      h('div', { class: 'notes-editor-view__header' }, [
        h('button', {
          class: 'fb-btn fb-btn--ghost fb-btn--sm',
          type: 'button',
          onClick: () => this.navigate('/notes'),
        }, `← ${t('common.back')}`),
        h('div', { class: 'flex-1' }),
        isEdit
          ? h('button', {
              class: 'fb-btn fb-btn--outline fb-btn--sm',
              type: 'button',
              onClick: () => this.remove(),
            }, t('common.delete'))
          : null,
        h('button', {
          class: 'fb-btn fb-btn--primary fb-btn--sm',
          type: 'button',
          disabled: this.saving,
          onClick: () => this.save(),
        }, this.saving ? t('common.loading') : t('notes.editor.save')),
      ]),

      this.loading ? h('p', { class: 'text-muted' }, t('common.loading')) : null,
      this.loadError ? h('p', { class: 'notes-editor-view__error' }, `${t('common.unknownError')}：${this.loadError}`) : null,

      !this.loading && !this.loadError ? h('div', { class: 'notes-editor-form' }, [
        h('label', { class: 'notes-editor-form__field' }, [
          h('span', { class: 'notes-editor-form__label' }, t('notes.editor.title')),
          h('input', {
            class: 'fb-input__control',
            id: 'note-title',
            type: 'text',
            maxlength: '200',
            placeholder: t('notes.editor.titlePlaceholder'),
            value: this.note?.title ?? '',
          }),
        ]),
        h('label', { class: 'notes-editor-form__field' }, [
          h('span', { class: 'notes-editor-form__label' }, t('notes.editor.content')),
          h('textarea', {
            class: 'fb-textarea__control',
            id: 'note-content',
            rows: '12',
            placeholder: t('notes.editor.contentPlaceholder'),
          }, this.note?.content ?? ''),
        ]),
        h('div', { class: 'notes-editor-form__field' }, [
          h('span', { class: 'notes-editor-form__label' }, t('notes.editor.tags')),
          tagChips.length > 0
            ? h('div', { class: 'notes-editor__tags' }, tagChips)
            : h('p', { class: 'text-muted text-sm' }, t('notes.editor.noTags')),
        ]),
      ]) : null,
    ]));
  }
}

defineComponent('note-editor-view', NoteEditorView);
