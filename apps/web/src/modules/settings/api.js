/**
 * settings 模块 api —— 本模块对外数据请求的唯一出口（经 core/api-client）。
 *
 * 注意：语言/主题/个人资料等设置项已由 core/settings 内核（settingsService +
 * sync）统一读写，本文件保留为模块数据请求契约占位（同 dashboard 约定），
 * 后续设置模块完整移植时按需扩充。
 */
export function createSettingsApi(apiClient) {
  return {
    getAllSettings() {
      return apiClient.get('/api/settings');
    },

    getSetting(key) {
      return apiClient.get(`/api/settings/${encodeURIComponent(key)}`);
    },

    setSetting(key, value) {
      return apiClient.put(`/api/settings/${encodeURIComponent(key)}`, { value });
    },

    getPublicSettings() {
      return apiClient.get('/api/settings/public');
    },
  };
}
