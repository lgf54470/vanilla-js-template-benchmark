/**
 * apps 模块 api —— 本模块对外数据请求的唯一出口（经 core/api-client）。
 *
 * 注意：与参考项目一致，apps 为纯前端静态数据（15 个品牌应用，内嵌在视图），
 * 无后端接口。本文件保留为模块数据请求契约占位（同 tasks/dashboard 约定）。
 */
export function createAppsApi(apiClient) {
  return {
    listApps() {
      return apiClient.get('/api/apps');
    },
  };
}