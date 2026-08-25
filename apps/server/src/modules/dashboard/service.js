/**
 * dashboard 模块 service —— 聚合展示数据（ARCHITECTURE.md § 5.2 受控例外）。
 *
 * 本模块没有自己的表：笔记/对话统计经由各自模块的 public-api.js 读取
 * （ADR-0007 / ADR-0008），而不是直接访问其他模块的表或内部文件。
 * 前端始终只 fetch /api/dashboard/*。
 *
 * 性能：统计口径每次生成要跑 6 条 SQL（4 个全表 COUNT + 2 个 recent 排序），
 * 因此用进程内 TTL 缓存（默认 5s）兜底高频刷新——数据量增大后 COUNT 是 O(n)，
 * 5s 内的重复请求直接命中缓存；写路径不逐条失效，接受短窗口内的最终一致。
 */

const OVERVIEW_TTL_MS = 5_000;

export function createDashboardService({ notesPublicApi, chatPublicApi, logger, cache }) {
  return {
    /** 总览：笔记统计 + 对话统计（5s TTL 缓存）。 */
    async getOverview({ traceId } = {}) {
      if (cache) {
        const cached = cache.get('overview');
        if (cached) return cached;
      }
      const [notes, chat] = await Promise.all([
        notesPublicApi.getStats(5),
        chatPublicApi.getStats(5),
      ]);
      logger.info('dashboard overview generated', { traceId });
      const result = {
        notes: {
          totalNotes: notes.totalNotes,
          totalTags: notes.totalTags,
          // public-api 返回 snake_case 行，这里归一化为前端契约的 camelCase
          recentNotes: (notes.recentNotes ?? []).map((n) => ({
            id: n.id,
            title: n.title,
            createdAt: n.created_at ?? n.createdAt,
          })),
        },
        chat: {
          totalConversations: chat.totalConversations,
          totalMessages: chat.totalMessages,
          recentMessages: chat.recentMessages,
        },
        generatedAt: Date.now(),
      };
      cache?.set('overview', result, OVERVIEW_TTL_MS);
      return result;
    },
  };
}
