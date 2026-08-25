/**
 * chats 模块 api —— 本模块对外数据请求的唯一出口（经 core/api-client）。
 *
 * 与参考 App.api 对应：
 * - getState / saveConfig / saveConversation / listConversations /
 *   deleteConversations / fetchMcpTools / fetchModels 走标准 JSON 契约；
 * - stream 走 rawFetch 逃生口：SSE 需要原始 Response 逐行解析，且请求头
 *   必须显式带会话令牌（x-auth-password）与 AbortSignal（停止生成）。
 */
export function createChatsApi(apiClient) {
  return {
    getState() {
      return apiClient.get('/api/chat/state');
    },
    saveConfig(config, secrets) {
      return apiClient.put('/api/chat/config', { config, secrets });
    },
    listConversations(id) {
      return apiClient.get(id ? '/api/chat/conversations?id=' + encodeURIComponent(id) : '/api/chat/conversations');
    },
    saveConversation(conversation) {
      return apiClient.put('/api/chat/conversations', { conversation });
    },
    deleteConversations(ids) {
      return apiClient.del('/api/chat/conversations', { ids });
    },
    fetchMcpTools(payload) {
      return apiClient.post('/api/chat/mcp/tools', payload);
    },
    fetchModels(providerId) {
      return apiClient.post('/api/chat/models', { providerId });
    },
    /** SSE 流式补全：返回原生 Response，调用方逐行解析；token 显式传会话令牌。 */
    stream(payload, { token, signal } = {}) {
      return apiClient.rawFetch('/api/chat/stream', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-auth-password': token || '',
          'cache-control': 'no-store',
        },
        body: JSON.stringify(payload),
        signal,
      });
    },
  };
}
