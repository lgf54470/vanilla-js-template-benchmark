/**
 * layout/app-shell —— App Shell 编排器（移植自 html-template app.js 的壳层逻辑）。
 *
 * - 鉴权门：无会话 → 登录视图；有会话 → Sidebar + Header + Main；
 * - 全量重渲染（renderApp）：语言切换 / 工作空间切换 / 配置文件切换 / 重置设置；
 * - 局部更新：主题按钮原位同步、用户菜单原位同步、侧边栏重建（locale / 侧边栏变体 / 折叠 / 宽度 / 隐藏菜单 / 工作空间）、
 *   设置面板内容重建（保留滚动位置）；
 * - document 级事件委托统一处理 Shell 交互（导航/主题/语言/下拉/面板/侧边栏折叠/子菜单/设置卡片/登出）；
 * - 登录后从服务端拉取设置校准（服务端为准），切回前台时后台核对一次。
 */

import { h } from '../shared/utils/dom.js';
import { createRouter } from '../core/router/index.js';
import { loadStylesheet } from '../core/styles/index.js';
import { avatarHtml as avatarHtmlFor } from '../shared/utils/ui.js';
import { sidebarHtml, buildNavItems } from './sidebar.js';
import { headerHtml } from './header.js';
import { renderLoginView } from './login-view.js';
import {
  closeSettingsSheet, isSettingsSheetOpen, openSettingsSheet, rerenderSettingsSheet,
} from './settings-sheet.js';
import { initWorkspaceDialogs } from './workspace.js';
import { initProfileDialogs } from './profile.js';
import { initInteractions, closeMobileSidebar, openMobileSidebar, isMobile } from './interactions.js';

export class AppShell {
  /**
   * @param {{ root: HTMLElement; ctx: object }} opts
   */
  constructor({ root, ctx }) {
    this.root = root;
    this.ctx = ctx;
    this.router = null;
    this.cleanups = [];
    this.openSubmenus = {};
    this.mainSlot = null;
    this.sidebarEl = null;
    this.viewport = null;
    this.sidebarRoot = null;
    this.headerRoot = null;
    this.contentArea = null;
    this.settingsService = ctx.settingsService;
    this.settingsSync = ctx.settingsSync;
    this.t = ctx.i18n.t.bind(ctx.i18n);
  }

  async init() {
    await loadStylesheet(new URL('./shell.css', import.meta.url).href);
    this.cleanups.push(this.ctx.eventBus.on('auth:session-expired', () => this.showLogin()));
    this.cleanups.push(this.ctx.eventBus.on('auth:logged-out', () => this.showLogin()));
    this.cleanups.push(this.ctx.eventBus.on('auth:logged-in', () => this.showApp()));
    // 语言切换由 settingsService.setLocale 触发 renderApp，这里仅兜底（如服务端校准语言变化）
    this.cleanups.push(this.ctx.eventBus.on('i18n:locale-changed', () => this.renderApp()));

    initInteractions({
      settingsService: this.settingsService,
      getShellContext: () => ({
        settings: this.settingsService.getSettings(),
        navItems: buildNavItems(this.ctx.moduleRegistry, this.settingsService.getSettings(), this.t),
        pathname: location.pathname,
        openSubmenus: this.openSubmenus,
        t: this.t,
      }),
    });
    this.cleanups.push(this.ctx.eventBus.on('route:changed', ({ path }) => this.onRouteChanged(path)));
    initWorkspaceDialogs({
      settingsService: this.settingsService,
      sync: this.settingsSync,
      i18n: this.ctx.i18n,
      onFullRender: () => this.renderApp(),
    });
    initProfileDialogs({
      settingsService: this.settingsService,
      i18n: this.ctx.i18n,
      onFullRender: () => this.renderApp(),
    });

    this.installDelegation();
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') this.settingsSync.syncFromServer(() => this.renderApp());
    });

    if (this.ctx.apiClient.getSession()) {
      await this.showApp();
    } else {
      this.showLogin();
    }
  }

  // ---------- 登录 / 应用 ----------
  showLogin() {
    this.teardownRouter();
    const view = renderLoginView({ ctx: this.ctx });
    this.root.replaceChildren(view);
  }

  async showApp() {
    this.renderApp();
    // 登录后从数据库拉取设置并应用（服务端为准；有变化才整页刷新）
    this.settingsSync.syncFromServer(() => this.renderApp());
  }

  teardownRouter() {
    this.router = null;
  }

  // ---------- 全量渲染 ----------
  renderApp() {
    const settings = this.settingsService.getSettings();
    document.documentElement.lang = settings.locale;
    const pathname = location.pathname;
    const navItems = buildNavItems(this.ctx.moduleRegistry, settings, this.t);
    const sidebarMarkup = sidebarHtml(navItems, settings, this.t, pathname, this.openSubmenus);

    const sidebarRoot = document.createElement('div');
    sidebarRoot.dataset.sidebarRoot = '';
    sidebarRoot.innerHTML = sidebarMarkup;

    const headerRoot = document.createElement('div');
    headerRoot.dataset.headerRoot = '';
    headerRoot.innerHTML = headerHtml(this.t, settings);

    const viewport = h('div', { dataset: { slot: 'scroll-area-viewport' }, class: 'size-full overflow-y-auto rounded-[inherit] transition-[color,box-shadow] outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-1' });
    const contentArea = h('div', { dataset: { contentArea: '' }, class: 'p-4' });
    viewport.appendChild(contentArea);

    const main = h('main', {
      dataset: { slot: 'sidebar-inset' },
      class: 'relative flex w-full flex-1 flex-col bg-background md:peer-data-[variant=inset]:m-2 md:peer-data-[variant=inset]:ml-0 md:peer-data-[variant=inset]:rounded-xl md:peer-data-[variant=inset]:shadow-sm md:peer-data-[variant=inset]:peer-data-[state=collapsed]:ml-2 flex min-h-0 flex-1 flex-col',
    }, [
      headerRoot,
      h('div', { dataset: { slot: 'scroll-area' }, class: 'relative min-h-0 flex-1' }, [viewport]),
    ]);

    const wrapper = h('div', {
      class: 'group/sidebar-wrapper flex min-h-svh w-full has-data-[variant=inset]:bg-sidebar h-full min-h-0!',
      dataset: { slot: 'sidebar-wrapper' },
    }, [sidebarRoot, main]);
    wrapper.style.setProperty('--sidebar-width', `${settings.sidebarWidth}px`);
    wrapper.style.setProperty('--sidebar-width-icon', '3rem');

    this.root.replaceChildren(wrapper);
    this.sidebarRoot = sidebarRoot;
    this.headerRoot = headerRoot;
    this.mainSlot = main;
    this.viewport = viewport;
    this.contentArea = contentArea;
    this.syncSidebarState();

    // 路由器目标 = 内容区；重新装配（模块卸载 + 重新挂载当前路由）
    const getContext = () => ({
      ...this.ctx,
      route: undefined,
      params: undefined,
      navigate: (p) => this.router?.navigate(p),
    });
    this.router = createRouter({
      moduleRegistry: this.ctx.moduleRegistry,
      container: contentArea,
      logger: this.ctx.logger,
      getContext,
    });
    this.router.start(pathname);
  }

  /** 侧边栏折叠/变体状态同步到 data-* 属性（随设置与配置文件切换）。 */
  syncSidebarState() {
    const settings = this.settingsService.getSettings();
    const root = this.sidebarRoot?.querySelector('[data-slot="sidebar"]');
    if (!root) return;
    root.setAttribute('data-state', settings.sidebarOpen ? 'expanded' : 'collapsed');
    root.setAttribute('data-collapsible', settings.sidebarOpen ? '' : settings.sidebarCollapsible);
    root.setAttribute('data-variant', settings.sidebarVariant);
    const container = this.sidebarRoot?.querySelector('[data-slot="sidebar-container"]');
    if (container) container.setAttribute('data-collapsible', settings.sidebarOpen ? '' : settings.sidebarCollapsible);
  }

  // ---------- 设置变更处理 ----------
  onSettingsChanged({ full, keys = [] }) {
    if (full) {
      this.renderApp();
      return;
    }
    const touches = (list) => list.some((k) => keys.includes(k));
    if (touches(['theme'])) this.syncHeaderThemeButtons();
    if (touches(['profile'])) this.syncUserMenu();
    if (touches(['locale', 'sidebarVariant', 'sidebarCollapsible', 'sidebarWidth', 'hiddenNav', 'workspaces', 'activeWorkspace', 'appearance', 'theme', 'sidebarOpen'])) {
      this.refreshSidebar();
    }
    if (isSettingsSheetOpen()) {
      rerenderSettingsSheet({ i18n: this.ctx.i18n, getSettings: () => this.settingsService.getSettings() });
    }
  }

  /** 仅重建侧边栏元素（不重建顶栏/内容区）。 */
  refreshSidebar() {
    if (!this.sidebarRoot) return;
    const settings = this.settingsService.getSettings();
    const navItems = buildNavItems(this.ctx.moduleRegistry, settings, this.t);
    this.sidebarRoot.innerHTML = sidebarHtml(navItems, settings, this.t, location.pathname, this.openSubmenus);
    this.syncSidebarState();
    this.updateNavActive(location.pathname);
  }

  /** 顶栏主题按钮原位同步（胶囊 radio group 选中态）。 */
  syncHeaderThemeButtons() {
    const settings = this.settingsService.getSettings();
    this.headerRoot?.querySelectorAll('[data-theme-btn]').forEach((btn) => {
      const pressed = btn.dataset.themeBtn === settings.theme;
      btn.setAttribute('aria-pressed', String(pressed));
      btn.classList.toggle('is-checked', pressed);
    });
  }

  /** 个人资料变化时原位更新用户菜单（头像/用户名/邮箱），避免整树重建。 */
  syncUserMenu() {
    const settings = this.settingsService.getSettings();
    const profile = settings.profile || {};
    const avatarMarkup = avatarHtmlFor(profile);
    const name = profile.username || 'Admin';
    const email = profile.email || 'admin@example.com';
    this.root.querySelectorAll('[data-user-avatar]').forEach((el) => { el.innerHTML = avatarMarkup; });
    this.root.querySelectorAll('[data-user-name]').forEach((el) => { el.textContent = name; });
    this.root.querySelectorAll('[data-user-email]').forEach((el) => { el.textContent = email; });
  }

  // ---------- 导航 ----------
  toggleSubmenu(id) {
    this.openSubmenus[id] = !this.openSubmenus[id];
    this.refreshSidebar();
  }

  updateNavActive(path) {
    this.root.querySelectorAll('[data-slot="sidebar-menu-button"]').forEach((el) => {
      const href = el.getAttribute('data-link');
      if (href == null) return;
      const active = href === path;
      el.classList.toggle('data-active', active);
      el.classList.toggle('bg-sidebar-accent', active);
      el.classList.toggle('font-medium', active);
      if (el.getAttribute('aria-current')) el.setAttribute('aria-current', active ? 'page' : '');
    });
  }

  // ---------- Dropdown ----------
  closeDropdowns() {
    document.querySelectorAll('[data-dropdown-menu]').forEach((m) => m.classList.remove('open'));
    document.querySelectorAll('[data-dropdown-trigger]').forEach((tr) => tr.removeAttribute('aria-expanded'));
  }

  toggleDropdown(trigger) {
    const wrap = trigger.closest('[data-dropdown]');
    if (!wrap) return;
    const menu = wrap.querySelector('[data-dropdown-menu]');
    if (!menu) return;
    const wasOpen = menu.classList.contains('open');
    this.closeDropdowns();
    if (wasOpen) return;
    const gap = 8; // 与触发器/视口的间距容差（px）
    // 先临时显示菜单以测真实尺寸（hidden/absolute 时 getBoundingClientRect 拿不到宽高）
    menu.style.visibility = 'hidden';
    menu.classList.add('open');
    const wrapRect = wrap.getBoundingClientRect();
    const menuRect = menu.getBoundingClientRect();
    menu.classList.remove('open');
    menu.style.visibility = '';
    // 纵向翻转：上方空间不足（菜单比下方剩余空间高，或触发点在视口低处）→ 向上
    const below = window.innerHeight - wrapRect.bottom - gap; // 触发器下方可用空间
    const above = wrapRect.top - gap; // 触发器上方可用空间
    const flipUp = wrapRect.bottom > window.innerHeight * 0.7 || below < 120;
    if (flipUp) {
      menu.style.bottom = '100%';
      menu.style.top = 'auto';
      menu.style.marginBottom = '4px';
      menu.style.marginTop = 'auto';
      menu.style.maxHeight = `${Math.max(144, above)}px`;
    } else {
      menu.style.top = '100%';
      menu.style.bottom = 'auto';
      menu.style.marginTop = '4px';
      menu.style.marginBottom = 'auto';
      menu.style.maxHeight = `${Math.max(144, below)}px`;
    }
    // 横向防溢出：菜单默认左对齐 wrap 左缘；若右缘超出视口，则右对齐到 wrap 右缘并向左展开
    // （右键/图标按钮位于工具栏最右，菜单应向左铺开，不能越过浏览器右边框）
    if (wrapRect.left + menuRect.width > window.innerWidth - gap) {
      menu.style.left = 'auto';
      menu.style.right = '0';
      menu.style.width = `${menuRect.width}px`;
    } else {
      menu.style.left = '';
      menu.style.right = 'auto';
      menu.style.width = '';
    }
    menu.classList.add('open');
    trigger.setAttribute('aria-expanded', 'true');
  }

  /** 路由渲染完成后的联动：滚动置顶 + 导航高亮 + 关闭抽屉/下拉 + 自动展开父菜单。 */
  onRouteChanged(path) {
    if (this.viewport) this.viewport.scrollTop = 0;
    const hit = this.findRouteModule(path ?? location.pathname);
    if (hit && hit.children && hit.children.length && !this.openSubmenus[hit.id]) {
      this.openSubmenus[hit.id] = true;
      this.refreshSidebar();
    } else {
      this.updateNavActive(location.pathname);
    }
    closeMobileSidebar();
    this.closeDropdowns();
  }

  /** 依据子路由路径查找所属模块。 */
  findRouteModule(path) {
    for (const module of this.ctx.moduleRegistry) {
      if ((module.children ?? []).some((c) => c.path === path)) return module;
    }
    return null;
  }

  // ---------- 事件委托 ----------
  installDelegation() {
    document.addEventListener('click', (e) => {
      const target = e.target;

      // 登出（顶栏按钮 / 侧边栏用户菜单）
      if (target.closest && target.closest('[data-signout]')) {
        closeSettingsSheet();
        this.ctx.apiClient.logout();
        return;
      }
      // 导航链接
      const link = target.closest ? target.closest('a[data-link]') : null;
      if (link) {
        e.preventDefault();
        this.router?.navigate(link.getAttribute('data-link') || '/');
        return;
      }
      // 用户菜单「个人资料 / 设置」→ 跳转设置模块
      if (target.closest && target.closest('[data-nav-profile]')) {
        const settingsPath = this.settingsModulePath() ?? '/settings';
        this.closeDropdowns();
        this.router?.navigate(settingsPath);
        return;
      }
      if (target.closest && target.closest('[data-nav-settings]')) {
        this.closeDropdowns();
        this.router?.navigate('/settings');
        return;
      }
      // 主题切换
      const themeBtn = target.closest ? target.closest('[data-theme-btn]') : null;
      if (themeBtn) {
        this.settingsService.setTheme(themeBtn.dataset.themeBtn);
        return;
      }
      // 语言切换
      const langBtn = target.closest ? target.closest('[data-lang]') : null;
      if (langBtn) {
        this.settingsService.setLocale(langBtn.dataset.lang);
        return;
      }
      // 下拉
      const ddTrigger = target.closest ? target.closest('[data-dropdown-trigger]') : null;
      if (ddTrigger) {
        this.toggleDropdown(ddTrigger);
        return;
      }
      // 设置面板
      if (target.closest && target.closest('[data-sheet-trigger]')) {
        openSettingsSheet({
          settingsService: this.settingsService,
          i18n: this.ctx.i18n,
          getSettings: () => this.settingsService.getSettings(),
        });
        return;
      }
      if (target.closest && (target.closest('[data-sheet-close]') || target.closest('[data-sheet-overlay]'))) {
        closeSettingsSheet();
        return;
      }
      // 侧边栏折叠 / 移动端抽屉
      const sidebarTrigger = target.closest ? target.closest('[data-sidebar-trigger]') : null;
      if (sidebarTrigger) {
        if (isMobile()) openMobileSidebar();
        else this.settingsService.setSidebarOpen(!this.settingsService.getSettings().sidebarOpen);
        return;
      }
      // 子菜单展开/收起
      const submenuToggle = target.closest ? target.closest('[data-submenu-toggle]') : null;
      if (submenuToggle) {
        this.toggleSubmenu(submenuToggle.dataset.submenuToggle);
        return;
      }
      // 设置面板卡片
      const settingsCard = target.closest ? target.closest('[data-settings-card]') : null;
      if (settingsCard) {
        const parts = (settingsCard.dataset.settingsCard || ':').split(':');
        const kind = parts[0];
        const value = parts[1];
        if (kind === 'theme') this.settingsService.setTheme(value);
        else if (kind === 'sidebar') this.settingsService.setSidebarVariant(value);
        else if (kind === 'layout') this.settingsService.setLayout(value);
        return;
      }
      // 色板
      const swatch = target.closest ? target.closest('[data-swatch]') : null;
      if (swatch) {
        const val = swatch.dataset.value || '';
        if (swatch.dataset.swatch === 'base') this.settingsService.setAppearance({ baseColor: val });
        else if (swatch.dataset.swatch === 'chart') this.settingsService.setAppearance({ chartColor: val });
        return;
      }
      // 分段控件
      const segmented = target.closest ? target.closest('[data-segmented]') : null;
      if (segmented) {
        const v = segmented.dataset.value || '';
        switch (segmented.dataset.segmented) {
          case 'style': this.settingsService.setAppearance({ style: v }); break;
          case 'body-font': this.settingsService.setAppearance({ bodyFont: v }); break;
          case 'heading-font': this.settingsService.setAppearance({ headingFont: v }); break;
          case 'radius': this.settingsService.setAppearance({ radius: v }); break;
          case 'menu-color': this.settingsService.setAppearance({ menuColor: v }); break;
          case 'menu-appearance': this.settingsService.setAppearance({ menuAppearance: v }); break;
        }
        return;
      }
      if (target.closest && target.closest('[data-reset-settings]')) {
        this.settingsService.resetSettings();
        return;
      }
      if (target.closest && target.closest('[data-reset-appearance]')) {
        this.settingsService.resetAppearance();
        return;
      }
      // 显示页：切换侧边栏菜单项可见性（设置项锁定）
      const navToggle = target.closest ? target.closest('[data-nav-toggle]') : null;
      if (navToggle) {
        const navId = navToggle.dataset.navToggle;
        if (navId && navId !== 'settings') {
          const hidden = this.settingsService.getSettings().hiddenNav.slice();
          const idx = hidden.indexOf(navId);
          if (idx === -1) hidden.push(navId);
          else hidden.splice(idx, 1);
          this.settingsService.updateSettings({ hiddenNav: hidden });
        }
        return;
      }
      // 点击外部关闭下拉
      if (!target.closest || !target.closest('[data-dropdown]')) this.closeDropdowns();
    });
  }

  /** 设置模块路径（用户菜单「个人资料」跳转用；无设置模块时回退 /settings）。 */
  settingsModulePath() {
    const mod = this.ctx.moduleRegistry.find((m) => m.id === 'settings');
    return mod?.children?.[0]?.path ?? '/settings';
  }

  destroy() {
    for (const dispose of this.cleanups) dispose();
    this.cleanups = [];
  }
}

