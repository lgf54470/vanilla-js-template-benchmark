/**
 * apihub 模块 api —— 本模块对外数据请求的唯一出口（经 core/api-client）。
 *
 * - getState / saveConfig / saveHistory 走标准 JSON 契约；
 * - rawRequest 走 api-client 的 rawFetch 逃生口：返回原生 Response（不做 JSON
 *   解析 / 错误归一化 / 401 广播 / 会话头注入），请求头与 body 原样发送 ——
 *   API Hub「在线运行」必须向任意路径发出由用户完全控制的请求。
 */
export function createApihubApi(apiClient) {
  return {
    getState() {
      return apiClient.get('/api/hub/state');
    },
    saveConfig(config, secrets) {
      return apiClient.put('/api/hub/config', { config, secrets });
    },
    saveHistory(history) {
      return apiClient.put('/api/hub/history', { history });
    },
    rawRequest(path, { method = 'GET', headers = {}, body } = {}) {
      return apiClient.rawFetch(path, { method, headers, body });
    },
  };
}
