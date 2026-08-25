/**
 * dashboard-overview 视图：统计卡片（强制带图标，ARCHITECTURE.md § 5.3 密度规范）
 * + 最近笔记 / 最近消息。
 */

import { BaseComponent, defineComponent } from '../../../../core/component/index.js';
import { h } from '../../../../shared/utils/dom.js';
import { icon } from '../../../../shared/icons/index.js';

class DashboardOverviewView extends BaseComponent {
  connectedCallback() {
    super.connectedCallback();
    this.bindSlice(this.store, this.slice, (s) => ({
      overview: s.overview,
      loading: s.loading,
      error: s.error,
    }));
    this.load();
  }

  async load() {
    this.store.setSlice(this.slice, { loading: true, error: null });
    try {
      const overview = await this.api.fetchOverview();
      this.store.setSlice(this.slice, { overview, loading: false });
    } catch (err) {
      this.store.setSlice(this.slice, { loading: false, error: err.message });
      this.logger.error('dashboard overview load failed', err);
    }
  }

  render() {
    const { overview, loading, error } = this.store.getSlice(this.slice);
    const t = this.t;
    this.replaceChildren(h('div', { class: 'dashboard-view' }, [
      h('div', { class: 'dashboard-view__header' }, [
        h('h2', {}, t('dashboard.view.title')),
        h('p', { class: 'text-muted text-sm' }, t('dashboard.view.subtitle')),
      ]),
      loading && !overview ? h('p', { class: 'text-muted' }, t('common.loading')) : null,
      error ? h('div', { class: 'dashboard-view__error' }, [
        h('span', {}, `${t('common.unknownError')}：${error}`),
        h('button', { class: 'fb-btn fb-btn--outline fb-btn--sm', type: 'button', onClick: () => this.load() }, t('common.retry')),
      ]) : null,
      overview ? this.renderStats(overview) : null,
      overview ? this.renderRecent(overview) : null,
    ]));
  }

  renderStats(overview) {
    const t = this.t;
    const stats = [
      { key: 'notes', label: t('dashboard.stat.notes'), value: overview.notes.totalNotes, icon: 'file-text', color: 'info' },
      { key: 'tags', label: t('dashboard.stat.tags'), value: overview.notes.totalTags, icon: 'tag', color: 'success' },
      { key: 'conversations', label: t('dashboard.stat.conversations'), value: overview.chat.totalConversations, icon: 'message-square', color: 'warning' },
      { key: 'messages', label: t('dashboard.stat.messages'), value: overview.chat.totalMessages, icon: 'send', color: 'primary' },
    ];
    return h('div', { class: 'dashboard-stats' }, stats.map((s) =>
      h('div', { class: ['stat-card', `stat-card--${s.color}`].join(' ') }, [
        h('span', { class: 'stat-card__icon' }, icon(s.icon)),
        h('div', { class: 'stat-card__body' }, [
          h('p', { class: 'stat-card__value' }, String(s.value)),
          h('p', { class: 'stat-card__label' }, s.label),
        ]),
      ]),
    ));
  }

  renderRecent(overview) {
    const t = this.t;
    const recentNotes = overview.notes.recentNotes ?? [];
    const recentMessages = overview.chat.recentMessages ?? [];
    return h('div', { class: 'dashboard-recent' }, [
      h('fb-card', { title: t('dashboard.recent.notes'), icon: 'file-text' }, [
        recentNotes.length === 0
          ? h('fb-empty-state', { title: t('dashboard.recent.emptyNotes'), icon: 'inbox' })
          : h('ul', { class: 'dashboard-recent__list' }, recentNotes.map((n) =>
              h('li', { class: 'dashboard-recent__item' }, [
                h('span', { class: 'truncate flex-1' }, n.title),
                h('span', { class: 'text-muted text-xs' }, this.i18n.formatRelativeTime(n.createdAt)),
              ]),
            )),
      ]),
      h('fb-card', { title: t('dashboard.recent.messages'), icon: 'message-square' }, [
        recentMessages.length === 0
          ? h('fb-empty-state', { title: t('dashboard.recent.emptyMessages'), icon: 'inbox' })
          : h('ul', { class: 'dashboard-recent__list' }, recentMessages.map((m) =>
              h('li', { class: 'dashboard-recent__item' }, [
                h('span', { class: 'text-sm flex-1 truncate' }, m.content),
                h('span', { class: 'text-muted text-xs' }, m.role === 'user' ? '你' : 'AI'),
              ]),
            )),
      ]),
    ]);
  }
}

defineComponent('dashboard-overview-view', DashboardOverviewView);
