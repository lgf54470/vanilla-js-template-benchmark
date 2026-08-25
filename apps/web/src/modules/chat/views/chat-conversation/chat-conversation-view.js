/**
 * chat-conversation 视图：会话列表（左）+ 消息线程（右）。
 *
 * - 新建会话：输入标题 → POST；立即打开；
 * - 发送消息：POST 后把 userMessage + assistantMessage 追加进状态；
 * - 删除会话：ConfirmDialog 确认。
 */

import { BaseComponent, defineComponent } from '../../../../core/component/index.js';
import { h } from '../../../../shared/utils/dom.js';
import { icon } from '../../../../shared/icons/index.js';
import { confirmDialog } from '../../../../shared/components/composed/confirm-dialog.js';
import { toast } from '../../../../shared/components/composed/toast.js';

class ChatConversationView extends BaseComponent {
  connectedCallback() {
    super.connectedCallback();
    this.bindSlice(this.store, this.slice, (s) => ({
      conversations: s.conversations,
      activeConversation: s.activeConversation,
      loading: s.loading,
      sending: s.sending,
      error: s.error,
    }));
    this.loadingMore = false;
    this.loadConversations();
  }

  async loadConversations({ reset = true } = {}) {
    try {
      const slice = this.store.getSlice(this.slice);
      const { items, nextCursor } = await this.api.listConversations({
        cursor: reset ? null : slice.nextCursor,
      });
      this.store.setSlice(this.slice, {
        conversations: reset ? items : [...slice.conversations, ...items],
        nextCursor,
        error: null,
      });
      // 默认打开第一个会话
      if (reset) {
        const { activeConversation } = this.store.getSlice(this.slice);
        if (!activeConversation && items.length > 0) {
          await this.openConversation(items[0].id);
        }
      }
    } catch (err) {
      this.store.setSlice(this.slice, { error: err.message });
      this.logger.error('chat conversations load failed', err);
    }
  }

  async openConversation(id) {
    try {
      this.store.setSlice(this.slice, { loading: true, error: null });
      const conversation = await this.api.getConversation(id);
      this.store.setSlice(this.slice, { activeConversation: conversation, loading: false });
      this.scrollToBottom();
    } catch (err) {
      this.store.setSlice(this.slice, { loading: false, error: err.message });
      this.logger.error('chat conversation load failed', err, { conversationId: id });
    }
  }

  async createConversation() {
    const title = this.titleInput?.value?.trim();
    if (!title) {
      toast.show({ title: this.t('chat.list.createTitleRequired'), variant: 'warning' });
      return;
    }
    try {
      const conv = await this.api.createConversation(title);
      this.titleInput.value = '';
      await this.loadConversations();
      await this.openConversation(conv.id);
    } catch (err) {
      this.logger.error('chat conversation create failed', err);
      toast.show({ title: this.t('chat.createFailed'), variant: 'error' });
    }
  }

  async send() {
    const { activeConversation, sending } = this.store.getSlice(this.slice);
    if (!activeConversation || sending) return;
    const content = this.messageInput?.value?.trim();
    if (!content) {
      toast.show({ title: this.t('chat.thread.messageRequired'), variant: 'warning' });
      return;
    }
    this.store.setSlice(this.slice, { sending: true });
    try {
      const { userMessage, assistantMessage } = await this.api.sendMessage(activeConversation.id, content);
      // 直接以返回的两条消息更新本地会话（避免再发一次 getConversation 往返）
      const { activeConversation: current, conversations } = this.store.getSlice(this.slice);
      const updatedConversation = current
        ? { ...current, messages: [...current.messages, userMessage, assistantMessage], updatedAt: Date.now() }
        : null;
      // 本地更新左侧列表预览并置顶（不再整表重拉）
      const item = conversations.find((c) => c.id === activeConversation.id);
      const updatedItem = item
        ? {
            ...item,
            messageCount: (item.messageCount ?? 0) + 2,
            lastMessage: assistantMessage.content,
            lastRole: 'assistant',
            updatedAt: Date.now(),
          }
        : null;
      this.store.setSlice(this.slice, {
        activeConversation: updatedConversation,
        sending: false,
        conversations: updatedItem
          ? [updatedItem, ...conversations.filter((c) => c.id !== activeConversation.id)]
          : conversations,
      });
      this.messageInput.value = '';
      this.scrollToBottom();
    } catch (err) {
      this.store.setSlice(this.slice, { sending: false });
      this.logger.error('chat message send failed', err, { conversationId: activeConversation.id });
      toast.show({ title: this.t('chat.sendFailed'), variant: 'error' });
    }
  }

  async loadMoreConversations() {
    if (this.loadingMore) return;
    this.loadingMore = true;
    try {
      await this.loadConversations({ reset: false });
    } finally {
      this.loadingMore = false;
    }
  }

  async removeConversation(conv) {
    const ok = await confirmDialog.show({
      title: this.t('chat.deleteTitle'),
      description: conv.title,
      confirmText: this.t('common.delete'),
      cancelText: this.t('common.cancel'),
    });
    if (!ok) return;
    try {
      await this.api.deleteConversation(conv.id);
      const { activeConversation } = this.store.getSlice(this.slice);
      if (activeConversation?.id === conv.id) {
        this.store.setSlice(this.slice, { activeConversation: null });
      }
      await this.loadConversations();
      toast.show({ title: this.t('chat.deleted'), variant: 'success' });
    } catch (err) {
      this.logger.error('chat conversation delete failed', err, { conversationId: conv.id });
      toast.show({ title: this.t('chat.deleteFailed'), variant: 'error' });
    }
  }

  scrollToBottom() {
    const scroller = this.querySelector('.chat-thread');
    if (scroller) scroller.scrollTop = scroller.scrollHeight;
  }

  render() {
    const t = this.t;
    const { conversations, nextCursor, activeConversation, loading, sending, error } = this.store.getSlice(this.slice);

    this.replaceChildren(h('div', { class: 'chat-view' }, [
      // 左侧：会话列表
      h('aside', { class: 'chat-view__list' }, [
        h('div', { class: 'chat-view__list-header' }, [
          h('h2', {}, t('chat.list.title')),
          h('button', {
            class: 'fb-btn fb-btn--primary fb-btn--sm',
            type: 'button',
            onClick: () => this.createConversation(),
          }, [icon('plus'), h('span', {}, t('chat.list.new'))]),
        ]),
        h('div', { class: 'chat-view__list-create' }, [
          h('input', {
            class: 'fb-input__control',
            type: 'text',
            placeholder: t('chat.list.newPlaceholder'),
            'aria-label': t('chat.list.newPlaceholder'),
          }),
          h('button', {
            class: 'fb-btn fb-btn--outline fb-btn--sm',
            type: 'button',
            onClick: () => this.createConversation(),
          }, t('chat.list.create')),
        ]),
        conversations.length === 0 && !loading
          ? h('p', { class: 'text-muted text-sm chat-view__list-empty' }, t('chat.list.empty'))
          : [
            h('ul', { class: 'chat-conv-list' }, conversations.map((conv) =>
              h('li', {}, [
                h('button', {
                  class: ['chat-conv', activeConversation?.id === conv.id ? 'chat-conv--active' : ''].join(' '),
                  type: 'button',
                  onClick: () => this.openConversation(conv.id),
                }, [
                  h('span', { class: 'chat-conv__title truncate' }, conv.title),
                  h('span', { class: 'chat-conv__meta' }, [
                    conv.lastMessage
                      ? h('span', { class: 'text-muted text-xs truncate' }, conv.lastMessage)
                      : h('span', { class: 'text-muted text-xs' }, t('chat.list.noMessages')),
                    h('button', {
                      class: 'chat-conv__delete',
                      type: 'button',
                      'aria-label': t('common.delete'),
                      title: t('common.delete'),
                      onClick: (e) => {
                        e.stopPropagation();
                        this.removeConversation(conv);
                      },
                    }, icon('trash')),
                  ]),
                ]),
              ]),
            )),
            nextCursor
              ? h('div', { class: 'chat-view__list-footer' }, [
                h('button', {
                  class: 'fb-btn fb-btn--outline fb-btn--sm',
                  type: 'button',
                  disabled: this.loadingMore,
                  onClick: () => this.loadMoreConversations(),
                }, this.loadingMore ? t('common.loading') : t('chat.list.loadMore')),
              ])
              : null,
          ],
      ]),

      // 右侧：消息线程
      h('section', { class: 'chat-view__thread' }, [
        loading ? h('p', { class: 'text-muted chat-view__thread-hint' }, t('common.loading')) : null,
        error ? h('div', { class: 'chat-view__error' }, [
          h('span', {}, `${t('common.unknownError')}：${error}`),
          h('button', { class: 'fb-btn fb-btn--outline fb-btn--sm', type: 'button', onClick: () => this.loadConversations() }, t('common.retry')),
        ]) : null,
        !activeConversation && !loading
          ? h('div', { class: 'chat-view__thread-hint' }, [
              h('span', { class: 'chat-view__thread-hint-icon' }, icon('message-square')),
              h('p', {}, t('chat.thread.empty')),
            ])
          : null,
        activeConversation ? h('div', { class: 'chat-view__thread-inner' }, [
          h('div', { class: 'chat-view__thread-title' }, activeConversation.title),
          h('div', { class: 'chat-thread' }, [
            activeConversation.messages.length === 0
              ? h('p', { class: 'text-muted text-sm chat-view__thread-hint' }, t('chat.thread.startHint'))
              : activeConversation.messages.map((msg) =>
                  h('div', { class: ['chat-msg', `chat-msg--${msg.role}`].join(' ') }, [
                    h('div', { class: 'chat-msg__body' }, msg.content),
                    h('span', { class: 'text-muted text-xs' }, msg.role === 'user' ? t('chat.thread.you') : t('chat.thread.assistant')),
                  ]),
                ),
          ]),
          h('div', { class: 'chat-view__composer' }, [
            h('textarea', {
              class: 'fb-textarea__control',
              rows: '3',
              placeholder: t('chat.thread.placeholder'),
              'aria-label': t('chat.thread.placeholder'),
            }),
            h('button', {
              class: 'fb-btn fb-btn--primary',
              type: 'button',
              disabled: sending,
              onClick: () => this.send(),
            }, [icon('send'), h('span', {}, sending ? t('common.loading') : t('chat.thread.send'))]),
          ]),
        ]) : null,
      ]),
    ]));

    this.titleInput = this.querySelector('.chat-view__list-create .fb-input__control');
    this.messageInput = this.querySelector('.chat-view__composer .fb-textarea__control');
    if (this.messageInput) {
      this.messageInput.addEventListener?.('keydown', (e) => {
        if (e.key === 'Enter' && !e.shiftKey) {
          e.preventDefault();
          this.send();
        }
      });
    }
  }
}

defineComponent('chat-conversation-view', ChatConversationView);
