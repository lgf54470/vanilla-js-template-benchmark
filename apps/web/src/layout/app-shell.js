/**
 * layout/app-shell —— 整体骨架装配（ARCHITECTURE.md § 5.1）。
 *
 * - 鉴权门：无会话 → 登录视图；有会话 → Sidebar + Header + Main；
 * - 监听 auth:session-expired / auth:logged-in 切换两种形态；
 * - Main 是唯一滚动区域，也是模块唯一允许渲染的挂载点。
 */

import { h } from '../shared/utils/dom.js';
import { createRouter } from '../core/router/index.js';
import { loadStylesheet } from '../core/styles/index.js';
import { renderSidebar } from './sidebar.js';
import { renderHeader } from './header.js';
import { renderLoginView } from './login-view.js';

export class AppShell {
  /**
   * @param {{ root: HTMLElement; ctx: object }} opts
   */
  constructor({ root, ctx }) {
    this.root = root;
    this.ctx = ctx;
    this.router = null;
    this.cleanups = [];
    this.mainSlot = null;
    this.sidebar = null;
    this.hostHeaderTitle = null;
  }

  async init() {
    await loadStylesheet(new URL('./app-shell.css', import.meta.url).href);
    this.cleanups.push(this.ctx.eventBus.on('auth:session-expired', () => this.showLogin()));
    this.cleanups.push(this.ctx.eventBus.on('auth:logged-out', () => this.showLogin()));
    this.cleanups.push(this.ctx.eventBus.on('auth:logged-in', () => this.showApp()));
    // 语言切换后刷新侧边栏/顶栏文案与页面标题（ARCHITECTURE.md § 5.6）
    this.cleanups.push(this.ctx.eventBus.on('i18n:locale-changed', () => this.onLocaleChanged()));

    if (this.ctx.apiClient.getSession()) {
      await this.showApp();
    } else {
      this.showLogin();
    }
  }

  /** i18n:locale-changed 处理：重建已渲染文案，不重挂当前模块（避免丢失表单状态）。 */
  onLocaleChanged() {
    this.sidebar?.refreshLabels();
    this.header?.refreshLabels();
    this.router?.refreshTitle();
  }

  async showApp() {
    this.renderShell();
    // 服务端设置校准（语言/主题，服务端为准，ARCHITECTURE.md § 5.3/5.6）
    try {
      const pub = await this.ctx.apiClient.get('/api/settings/public');
      if (pub?.locale) await this.ctx.i18n.setLocale(pub.locale);
      if (pub?.theme) this.ctx.theme.setPref(pub.theme);
    } catch (err) {
      this.ctx.logger.warn('settings calibration failed', { message: err.message });
    }
  }

  renderShell() {
    const main = h('main', { class: 'app-shell__main', id: 'main-slot' });
    const headerTitle = document.createElement('span');
    const sidebar = renderSidebar({ moduleRegistry: this.ctx.moduleRegistry, ctx: this.ctx, onNavigate: (p) => this.router?.navigate(p), titleEl: headerTitle });
    const header = renderHeader({ ctx: this.ctx, onMenu: () => sidebar.toggleDrawer(), titleEl: headerTitle });

    const shell = h('div', { class: 'app-shell' }, [sidebar.el, header.el, main]);
    this.root.replaceChildren(shell);
    this.mainSlot = main;
    this.sidebar = sidebar;
    this.header = header;

    const getContext = () => ({
      ...this.ctx,
      route: this.router ? this.currentRoute : undefined,
      navigate: (p) => this.router?.navigate(p),
    });
    this.router = createRouter({
      moduleRegistry: this.ctx.moduleRegistry,
      container: main,
      logger: this.ctx.logger,
      getContext,
    });
    this.router.start(location.pathname);
    // 路由切换时同步侧边栏高亮与标题
    this.ctx.eventBus.on('route:changed', () => sidebar.refreshActive());
    sidebar.refreshActive();
  }

  showLogin() {
    this.router = null;
    const view = renderLoginView({ ctx: this.ctx });
    this.root.replaceChildren(view);
  }

  destroy() {
    for (const dispose of this.cleanups) dispose();
    this.cleanups = [];
  }
}
