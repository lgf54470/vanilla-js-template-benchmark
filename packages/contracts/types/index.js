/**
 * packages/contracts/types/index.js —— JSDoc 契约类型（ARCHITECTURE.md § 4）
 *
 * 仅供编辑器/IDE 的 @typedef 提示使用，无运行时副作用。
 *
 * ---- 统一响应信封（§ 6.7）----
 * @typedef {{ ok: true, data: unknown }} ApiOk
 * @typedef {{ code: string, message: string, traceId?: string, details?: unknown }} ApiErrorBody
 * @typedef {{ ok: false, error: ApiErrorBody }} ApiFail
 * @typedef {ApiOk | ApiFail} ApiEnvelope
 *
 * ---- 会话（§ 6.4）----
 * @typedef {'4h'|'8h'|'12h'|'24h'|'7d'|'14d'|'30d'|'90d'|'until-browser-close'} DurationKey
 * @typedef {{ token: string, expiresAt: number, duration: DurationKey }} LoginResult
 * @typedef {{ expiresAt: number, duration: DurationKey }} SessionInfo
 *
 * ---- settings 模块 ----
 * @typedef {{ theme: 'system'|'dark'|'light', locale: 'zh-CN'|'zh-TW'|'en' }} DisplaySettings
 * @typedef {{ username?: string, email?: string, phone?: string, address?: string }} Profile
 *
 * ---- notes 模块 ----
 * @typedef {{ id: number, name: string, noteCount?: number }} TagDto
 * @typedef {{ id: number, title: string, content: string, createdAt: number, updatedAt: number, tags: TagDto[] }} NoteDto
 * @typedef {{ items: NoteDto[], nextCursor: string|null }} NotePageDto
 *
 * ---- chat 模块 ----
 * @typedef {{ id: number, title: string, createdAt: number, updatedAt: number, messageCount?: number }} ConversationDto
 * @typedef {{ id: number, conversationId: number, role: 'user'|'assistant', content: string, createdAt: number }} ChatMessageDto
 * @typedef {{ items: ChatMessageDto[], nextCursor: string|null }} MessagePageDto
 *
 * ---- dashboard 模块 ----
 * @typedef {{
 *   stats: { notes: number, tags: number, conversations: number, messages: number },
 *   recentNotes: Array<{ id:number, title:string, updatedAt:number }>,
 *   recentConversations: Array<{ id:number, title:string, updatedAt:number }>,
 *   generatedAt: number,
 * }} DashboardSummaryDto
 *
 * ---- DB 适配器接口（§ 6.3，core/adapters/db 实现此形状）----
 * @typedef {{
 *   query<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<T[]>,
 *   run(sql: string, params?: unknown[]): Promise<{ changes: number, lastInsertId: number|null }>,
 *   exec(sql: string): Promise<void>,
 *   transaction<T>(fn: (tx: DbAdapter) => Promise<T>): Promise<T>,
 *   close(): Promise<void>,
 * }} DbAdapter
 */

export {};
