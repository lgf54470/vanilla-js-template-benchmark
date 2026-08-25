/**
 * tasks 模块 api —— 本模块对外数据请求的唯一出口（经 core/api-client）。
 *
 * 注意：与参考项目一致，tasks 为纯前端静态数据（固定种子生成的 100 条任务），
 * 无后端接口。本文件保留为模块数据请求契约占位（同 dashboard 约定）。
 */
export function createTasksApi(apiClient) {
  return {
    listTasks() {
      return apiClient.get('/api/tasks');
    },
  };
}
