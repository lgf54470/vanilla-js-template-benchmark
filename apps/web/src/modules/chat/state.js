/**
 * chat 模块 state —— 私有状态切片（只能读写 store.chat）。
 */
export const CHAT_SLICE = 'chat';

export function registerChatState(store) {
  return store.registerSlice(CHAT_SLICE, {
    conversations: [],
    nextCursor: null,
    activeConversation: null, // 完整会话对象（含 messages）
    loading: false,
    sending: false,
    error: null,
  });
}
