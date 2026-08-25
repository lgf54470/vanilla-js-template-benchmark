/**
 * apps 视图 —— 静态数据 + 纯逻辑（供视图渲染复用、单元测试直接断言）。
 *
 * 与参考项目 js/modules/apps/module.js 顶部一致：15 个品牌应用（名称/logo/连接状态/描述），
 * 筛选（名称子串，不区分大小写）+ 连接状态下拉 + 排序（按名称升/降）。
 */

/** 应用列表（与参考项目一致：名称/品牌 logo/连接状态/描述）。 */
export const APPS = [
  { name: 'Telegram', logo: 'telegram', connected: false, desc: 'Connect with Telegram for real-time communication.' },
  { name: 'Notion', logo: 'notion', connected: true, desc: 'Effortlessly sync Notion pages for seamless collaboration.' },
  { name: 'Figma', logo: 'figma', connected: true, desc: 'View and collaborate on Figma designs in one place.' },
  { name: 'Trello', logo: 'trello', connected: false, desc: 'Sync Trello cards for streamlined project management.' },
  { name: 'Slack', logo: 'slack', connected: false, desc: 'Integrate Slack for efficient team communication.' },
  { name: 'Zoom', logo: 'zoom', connected: true, desc: 'Host Zoom meetings directly from the dashboard.' },
  { name: 'Stripe', logo: 'stripe', connected: false, desc: 'Easily manage Stripe transactions and payments.' },
  { name: 'Gmail', logo: 'gmail', connected: true, desc: 'Access and manage Gmail messages effortlessly.' },
  { name: 'Medium', logo: 'medium', connected: false, desc: 'Explore and share Medium stories on your dashboard.' },
  { name: 'Skype', logo: 'skype', connected: false, desc: 'Connect with Skype contacts seamlessly.' },
  { name: 'Docker', logo: 'docker', connected: false, desc: 'Effortlessly manage Docker containers on your dashboard.' },
  { name: 'GitHub', logo: 'github', connected: false, desc: 'Streamline code management with GitHub integration.' },
  { name: 'GitLab', logo: 'gitlab', connected: false, desc: 'Efficiently manage code projects with GitLab integration.' },
  { name: 'Discord', logo: 'discord', connected: false, desc: 'Connect with Discord for seamless team communication.' },
  { name: 'WhatsApp', logo: 'whatsapp', connected: false, desc: 'Easily integrate WhatsApp for direct messaging.' },
];

/** 视图状态（参考项目同名闭包变量：筛选词 / 连接状态下拉 / 排序方向）。 */
export const state = { term: '', type: 'all', sort: 'asc' };

/** 过滤 + 排序后的应用列表（引用 APPS 切片，不改动原数组）。 */
export function filteredApps() {
  const list = APPS.slice();
  const term = state.term.trim().toLowerCase();
  if (state.type === 'connected') {
    for (let i = list.length - 1; i >= 0; i -= 1) if (!list[i].connected) list.splice(i, 1);
  } else if (state.type === 'notConnected') {
    for (let i = list.length - 1; i >= 0; i -= 1) if (list[i].connected) list.splice(i, 1);
  }
  if (term) {
    for (let i = list.length - 1; i >= 0; i -= 1) {
      if (list[i].name.toLowerCase().indexOf(term) === -1) list.splice(i, 1);
    }
  }
  list.sort((a, b) => {
    const c = a.name.localeCompare(b.name);
    return state.sort === 'asc' ? c : -c;
  });
  return list;
}

/** 切换某个应用的连接状态（按名称匹配，就地更新单例 APPS）。 */
export function toggleConnected(name) {
  APPS.forEach((a) => { if (a.name === name) a.connected = !a.connected; });
}