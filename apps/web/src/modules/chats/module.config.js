/**
 * chats 模块契约（ARCHITECTURE.md § 5.2）。
 *
 * 与参考项目一致：三栏 AI 聊天工作台（会话历史 + 聊天界面 + 参数/MCP/Agent），
 * 单路由 /chats，图标 messages-square。服务端配套：chat 模块
 * （流式补全 / 供应商 / MCP / 密钥加密 / 会话持久化，Step 1 已移植）。
 * order 19：插在 apps(18) 之后、docs(22) 之前，与参考侧边栏顺序一致。
 */
export default {
  id: 'chats',
  order: 19,
  icon: 'messages-square',
  labelKey: 'chats.menuTitle',
  permissions: ['authenticated'],
  children: [
    { id: 'chats', path: '/chats', labelKey: 'chats.menuTitle', default: true },
  ],
  mount: () => import('./index.js'),
};
