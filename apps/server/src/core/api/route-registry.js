/**
 * core/api/route-registry.js —— 全局 API 静态路由表（ARCHITECTURE.md § 6.x）。
 *
 * API Hub（modules/hub）需要“发现”项目所有 API 路由并在请求到达时按路由计算
 * 公开/鉴权策略。Hono 的模块路由分散在各 `routes.js` 的 `app.route()` 子应用里，
 * 因此这里集中维护一张“METHOD path”静态路由表作为**真源**：
 *
 *   - 供 hub.routeDiscovery() 返回给前端（列表 + 冲突检测）；
 *   - 供 hub-aware 鉴权中间件（core/api/hub-auth.js）按当前请求匹配路由，
 *     再套用 Hub 的公开/自定义鉴权策略。
 *
 * 约定：
 *   - path 用 Hono 风格的模板路径（如 /api/notes/:id），展示与发现时原样输出，
 *     运行时匹配用 match 正则（与 :param 对应）。
 *   - public: true 表示“始终公开”（登录 / 健康检查 / 公开设置）——与参考项目的
 *     route.public === true 语义一致，命中时 Hub 策略直接放行，不进入 Hub 配置。
 *   - 新增后端路由时必须同步在此登记一新行，否则 Hub 侧发现不到、且鉴权策略退化
 *     （登录/健康检查若漏登记会 401）。
 *
 * 注意：本文件是**静态数据**（无副作用），由 app.js 组合根实例化为 hub 可用的
 * 路由清单；core/ 本身不 import 任何具体模块。
 */

/** @typedef {{ method: string; path: string; public?: boolean; desc?: string; match: RegExp }} RouteEntry */

/** 将 Hono 模板路径（含 :param）编译为正则（仅用于匹配 pathname，不消费 group）。 */
export function compileRouteMatcher(path) {
  const escaped = path
    .split('/')
    .map((seg) => (seg.length >= 2 && seg.startsWith(':') ? '[^/]+' : seg.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')))
    .join('/');
  return new RegExp(`^${escaped}/?$`);
}

/**
 * 全局 API 路由表。
 * 方法列全大写。public 标记仅用于“先天公开”的路由（登录 / 健康检查 / 公开设置）。
 * 其余路由默认走 Hub 策略（默认 session；可在 API Hub 里设为公开 / 自定义鉴权）。
 */
export const API_ROUTES = [
  // ---------- health / auth（先天公开） ----------
  { method: 'GET', path: '/api/health', public: true, desc: '健康检查' },
  { method: 'POST', path: '/api/auth/login', public: true, desc: '使用全局密码登录，换取会话令牌' },
  { method: 'POST', path: '/api/auth/logout', desc: '注销当前会话令牌' },

  // ---------- settings ----------
  { method: 'GET', path: '/api/settings/public', public: true, desc: '公开设置（主题 / 外观，无需登录）' },
  { method: 'GET', path: '/api/settings', desc: '读取当前工作空间全部设置' },
  { method: 'PUT', path: '/api/settings', desc: '批量写入设置' },
  { method: 'DELETE', path: '/api/settings', desc: '按 key 列表删除设置' },
  { method: 'GET', path: '/api/settings/:key', desc: '读取单个设置（按 key）' },
  { method: 'PUT', path: '/api/settings/:key', desc: '写入单个设置（按 key）' },

  // ---------- notes ----------
  { method: 'GET', path: '/api/notes/tags', desc: '标签列表（游标分页）' },
  { method: 'POST', path: '/api/notes/tags', desc: '新建标签' },
  { method: 'PUT', path: '/api/notes/tags/:id', desc: '更新标签' },
  { method: 'DELETE', path: '/api/notes/tags/:id', desc: '删除标签' },
  { method: 'GET', path: '/api/notes', desc: '笔记列表（游标分页 / 按标签筛选）' },
  { method: 'POST', path: '/api/notes', desc: '新建笔记' },
  { method: 'GET', path: '/api/notes/:id', desc: '读取单条笔记' },
  { method: 'PUT', path: '/api/notes/:id', desc: '更新笔记' },
  { method: 'DELETE', path: '/api/notes/:id', desc: '删除笔记' },

  // ---------- chat（参考项目 chats 工作台：配置/密钥 + 会话 CRUD + 流式补全） ----------
  { method: 'GET', path: '/api/chat/state', desc: '聊天全量状态（配置 + 密钥 + 会话列表）' },
  { method: 'PUT', path: '/api/chat/config', desc: '保存聊天配置与密钥（密钥加密落库）' },
  { method: 'GET', path: '/api/chat/conversations', desc: '会话列表（或 ?id= 取单个含消息）' },
  { method: 'POST', path: '/api/chat/conversations', desc: '新建会话' },
  { method: 'PUT', path: '/api/chat/conversations', desc: '保存/更新会话' },
  { method: 'DELETE', path: '/api/chat/conversations', desc: '批量删除会话' },
  { method: 'GET', path: '/api/chat/providers', desc: '内置供应商目录' },
  { method: 'POST', path: '/api/chat/models', desc: '获取供应商模型列表' },
  { method: 'POST', path: '/api/chat/balance', desc: '查询供应商余额' },
  { method: 'POST', path: '/api/chat/mcp/tools', desc: '拉取 MCP 服务器工具列表' },
  { method: 'POST', path: '/api/chat/stream', desc: '流式补全（SSE）' },
];

/** 编译后的路由表（含 match 正则），供 hub 与 hub-aware 鉴权重用。 */
export function buildStaticRoutes() {
  return API_ROUTES.map((r) => ({ ...r, match: compileRouteMatcher(r.path) }));
}

/**
 * 从路由表匹配一个具体请求（method + pathname），返回模板路由条目或 null。
 * 命中时优先匹配更长的模板路径（先按 path 长度降序），确保 /:id 不会抢走
 * /tags 等更具体的路由判定。
 * @param {string} method 大写 HTTP 方法
 * @param {string} pathname 去掉查询串的路径
 * @param {RouteEntry[]} [routes] 传入 buildStaticRoutes() 的结果；默认重建
 */
export function matchStaticRoute(method, pathname, routes = buildStaticRoutes()) {
  const candidates = routes.filter((r) => r.method === method && r.match.test(pathname));
  if (!candidates.length) return null;
  candidates.sort((a, b) => b.path.length - a.path.length);
  return candidates[0];
}