/**
 * docs 模块 api —— 本模块对外数据请求的唯一出口（经 core/api-client）。
 *
 * 注意：与参考项目一致，docs 为纯前端静态内容（三语言文案驱动），
 * 无后端接口。本文件保留为模块数据请求契约占位（同 tasks/dashboard/apps 约定）。
 */
export function createDocsApi(apiClient) {
  return {
    getDoc(slug) {
      return apiClient.get(`/api/docs/${slug}`);
    },
  };
}