/**
 * notes-list 视图：游标分页列表 + 标签过滤 + 标签管理 + 删除确认。
 *
 * 数据流：本视图只读写 store.notes（经本模块 state.js），
 * 网络请求一律走本模块 api.js（→ core/api-client），不裸 fetch。
 */

import { BaseComponent, defineComponent } from '../../../../core/component/index.js';
import { h } from '../../../../shared/utils/dom.js';
import { icon } from '../../../../shared/icons/index.js';
import { confirmDialog } from '../../../../shared/components/composed/confirm-dialog.js';
import { toast } from '../../../../shared/components/composed/toast.js';

class NotesListView extends BaseComponent {
  connectedCallback() {
    super.connectedCallback();
    this.activeTagId = null;
    this.loadingMore = false;
    this.bindSlice(this.store, this.slice, (s) => ({
      items: s.items,
      loading: s.loading,
      error: s.error,
      nextCursor: s.nextCursor,
      tags: s.tags,
    }));
    this.loadTags();
    this.loadNotes();
  }

  async loadTags() {
    try {
      const { items } = await this.api.listTags({ limit: 100 });
      this.store.setSlice(this.slice, { tags: items });
      this.tagMap = new Map(items.map((t) => [t.id, t]));
    } catch (err) {
      this.logger.error('notes tags load failed', err);
      toast.show({ title: this.t('notes.list.tagLoadFailed'), variant: 'error' });
    }
  }

  async loadNotes({ reset = true } = {}) {
    const slice = this.store.getSlice(this.slice);
    if (reset) {
      this.store.setSlice(this.slice, { loading: true, error: null, items: [], nextCursor: null });
    } else {
      this.loadingMore = true;
    }
    try {
      const { items, nextCursor } = await this.api.listNotes({
        cursor: reset ? null : slice.nextCursor,
        limit: 20,
        tagId: this.activeTagId,
      });
      this.store.setSlice(this.slice, {
        items: reset ? items : [...slice.items, ...items],
        nextCursor,
        loading: false,
        error: null,
      });
    } catch (err) {
      this.store.setSlice(this.slice, { loading: false, error: err.message });
      this.logger.error('notes list load failed', err);
    } finally {
      this.loadingMore = false;
    }
  }

  async deleteNote(note) {
    const ok = await confirmDialog.show({
      title: this.t('notes.list.deleteTitle'),
      description: note.title,
      confirmText: this.t('common.delete'),
      cancelText: this.t('common.cancel'),
    });
    if (!ok) return;
    try {
      await this.api.deleteNote(note.id);
      toast.show({ title: this.t('notes.list.deleted'), variant: 'success' });
      this.loadNotes({ reset: true });
    } catch (err) {
      this.logger.error('notes delete failed', err, { noteId: note.id });
      toast.show({ title: this.t('notes.list.deleteFailed'), variant: 'error' });
    }
  }

  async createTag() {
    const name = this.tagInput?.value?.trim();
    if (!name) return;
    try {
      await this.api.createTag(name);
      this.tagInput.value = '';
      toast.show({ title: this.t('notes.list.tagCreated'), variant: 'success' });
      await this.loadTags();
    } catch (err) {
      this.logger.error('notes tag create failed', err);
      toast.show({ title: err.code === 'NOTES_TAG_DUPLICATE' ? this.t('notes.list.tagDuplicate') : this.t('notes.list.tagCreateFailed'), variant: 'error' });
    }
  }

  async deleteTag(tag) {
    const ok = await confirmDialog.show({
      title: this.t('notes.list.tagDeleteTitle'),
      description: tag.name,
      confirmText: this.t('common.delete'),
      cancelText: this.t('common.cancel'),
    });
    if (!ok) return;
    try {
      await this.api.deleteTag(tag.id);
      if (this.activeTagId === tag.id) {
        this.activeTagId = null;
        this.loadNotes({ reset: true });
      }
      await this.loadTags();
      toast.show({ title: this.t('notes.list.tagDeleted'), variant: 'success' });
    } catch (err) {
      this.logger.error('notes tag delete failed', err, { tagId: tag.id });
      toast.show({ title: this.t('notes.list.tagDeleteFailed'), variant: 'error' });
    }
  }

  render() {
    const t = this.t;
    const { items, loading, error, nextCursor, tags } = this.store.getSlice(this.slice);

    this.replaceChildren(h('div', { class: 'notes-list-view' }, [
      h('div', { class: 'notes-list-view__header' }, [
        h('div', {}, [
          h('h2', {}, t('notes.list.title')),
          h('p', { class: 'text-muted text-sm' }, t('notes.list.subtitle')),
        ]),
        h('button', {
          class: 'fb-btn fb-btn--primary',
          type: 'button',
          onClick: () => this.navigate('/notes/new'),
        }, [icon('plus'), h('span', {}, t('notes.list.newNote'))]),
      ]),

      // 标签行：过滤 chip + 新建标签
      h('div', { class: 'notes-tags' }, [
        h('div', { class: 'notes-tags__chips' }, [
          h('button', {
            class: ['notes-tag', this.activeTagId === null ? 'notes-tag--active' : ''].join(' '),
            type: 'button',
            onClick: () => {
              this.activeTagId = null;
              this.loadNotes({ reset: true });
            },
          }, t('notes.list.allTags')),
          ...tags.map((tag) => {
            const chip = h('button', {
              class: ['notes-tag', this.activeTagId === tag.id ? 'notes-tag--active' : ''].join(' '),
              type: 'button',
              onClick: () => {
                this.activeTagId = this.activeTagId === tag.id ? null : tag.id;
                this.loadNotes({ reset: true });
              },
            }, [
              h('span', {}, tag.name),
              h('span', { class: 'notes-tag__count' }, String(tag.noteCount)),
              h('span', {
                class: 'notes-tag__remove',
                role: 'button',
                'aria-label': t('notes.list.deleteTag'),
                onClick: (e) => {
                  e.stopPropagation();
                  this.deleteTag(tag);
                },
              }, '×'),
            ]);
            return chip;
          }),
        ]),
        h('div', { class: 'notes-tags__create' }, [
          h('input', {
            class: 'fb-input__control',
            type: 'text',
            placeholder: t('notes.list.newTagPlaceholder'),
            'aria-label': t('notes.list.newTagPlaceholder'),
          }),
          h('button', {
            class: 'fb-btn fb-btn--outline fb-btn--sm',
            type: 'button',
            onClick: () => this.createTag(),
          }, t('notes.list.addTag')),
        ]),
      ]),

      loading && items.length === 0 ? h('p', { class: 'text-muted' }, t('common.loading')) : null,
      error ? h('div', { class: 'notes-list-view__error' }, [
        h('span', {}, `${t('common.unknownError')}：${error}`),
        h('button', { class: 'fb-btn fb-btn--outline fb-btn--sm', type: 'button', onClick: () => this.loadNotes({ reset: true }) }, t('common.retry')),
      ]) : null,

      items.length === 0 && !loading
        ? h('fb-empty-state', { title: t('notes.list.empty'), description: t('notes.list.emptyHint'), icon: 'file-text' })
        : h('ul', { class: 'notes-list' }, items.map((note) =>
            h('li', { class: 'notes-list__item' }, [
              h('button', {
                class: 'notes-list__main',
                type: 'button',
                onClick: () => this.navigate(`/notes/${note.id}`),
              }, [
                h('span', { class: 'notes-list__icon' }, icon('file-text')),
                h('span', { class: 'notes-list__body' }, [
                  h('span', { class: 'notes-list__title truncate' }, note.title),
                  note.tags.length > 0
                    ? h('span', { class: 'notes-list__tags' }, note.tags.map((tag) =>
                        h('fb-badge', { variant: 'neutral' }, tag.name)))
                    : null,
                ]),
              ]),
              h('button', {
                class: 'notes-list__delete',
                type: 'button',
                'aria-label': t('common.delete'),
                title: t('common.delete'),
                onClick: () => this.deleteNote(note),
              }, icon('trash-2')),
            ]),
          )),

      nextCursor ? h('div', { class: 'notes-list-view__footer' }, [
        h('button', {
          class: 'fb-btn fb-btn--outline',
          type: 'button',
          disabled: this.loadingMore,
          onClick: () => this.loadNotes({ reset: false }),
        }, this.loadingMore ? t('common.loading') : t('notes.list.loadMore')),
      ]) : null,
    ]));

    this.tagInput = this.querySelector('.notes-tags__create .fb-input__control');
  }
}

defineComponent('notes-list-view', NotesListView);
