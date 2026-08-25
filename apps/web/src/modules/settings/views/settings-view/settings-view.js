/**
 * settings 视图 — 页面外壳 + 子页分发 + 事件委托（移植自 html-template settings/module.js）。
 *
 * - 5 个子页（个人资料/账号/外观/通知/显示）由 mount 传入的 childId 分发渲染，
 *   页内子导航（sp-nav）与主侧边栏二级菜单一致；
 * - 真实 input 的 change/input 事件委托写入设置内核（逐键 input 走 noRerender
 *   不抢焦点；change/选择/开关后重渲染）；自定义控件（下拉选项/日历日/翻页）与
 *   头像选择器交互在此处理；
 * - 订阅 app:settingschanged：外观页的主题/侧边栏/色板/分段控件由 app-shell 委托
 *   写入后，本视图据此重渲染当前子页。
 */
import { BaseComponent, defineComponent } from '../../../../core/component/index.js';
import { iconSvg } from '../../../../shared/icons/index.js';
import { escHtml, notFound } from '../../../../shared/utils/ui.js';
import { pageProfile } from './page-profile.js';
import { pageAccount, calendarNav } from './page-account.js';
import { pageAppearance } from './page-appearance.js';
import { pageNotifications } from './page-notifications.js';
import { pageDisplay } from './page-display.js';
import { pageLlm, installLlmView } from './page-llm.js';
import { installAvatarPicker } from './avatar-picker.js';

/** 页内子导航（与主侧边栏二级菜单一致）。 */
const NAV = [
  { id: 'profile', route: '/settings', icon: 'user-cog', titleKey: 'settings.profile.title' },
  { id: 'account', route: '/settings/account', icon: 'wrench', titleKey: 'settings.account.title' },
  { id: 'appearance', route: '/settings/appearance', icon: 'palette', titleKey: 'settings.appearance.title' },
  { id: 'notifications', route: '/settings/notifications', icon: 'bell', titleKey: 'settings.notifications.title' },
  { id: 'display', route: '/settings/display', icon: 'monitor', titleKey: 'settings.display.title' },
  { id: 'llm', route: '/settings/llm', icon: 'sparkles', titleKey: 'settings.llm.title' },
];

const PAGES = {
  profile: pageProfile,
  account: pageAccount,
  appearance: pageAppearance,
  notifications: pageNotifications,
  display: pageDisplay,
  llm: pageLlm,
};

class SettingsView extends BaseComponent {
  /** 当前设置快照（内核单一事实源）。 */
  get settings() {
    return this.settingsService.getSettings();
  }

  connectedCallback() {
    // app:settingschanged：外观/主题/侧边栏/通知等控件写入后重渲染当前子页
    // （input 逐键走 noRerender，不触发，避免抢焦点）
    // 大模型页自带独立异步状态与事件委托，不随 settings 变更整页重渲染（避免丢编辑）。
    this.on(document, 'app:settingschanged', () => {
      if (this.childId === 'llm') return;
      this.render();
    });

    // change：选择/复选/单选/失焦（写入后可重渲染同步 UI）
    // input：逐键输入（noRerender，不重渲染避免抢焦点）
    this.on(this, 'change', (e) => {
      const el = e.target;
      if (el && el.hasAttribute && el.hasAttribute('data-setting')) {
        const value = el.type === 'checkbox' ? !!el.checked : el.value;
        this.settingsService.applySettingValue(el.getAttribute('data-setting'), value);
      }
    });
    this.on(this, 'input', (e) => {
      const el = e.target;
      if (el && el.hasAttribute && el.hasAttribute('data-setting')) {
        const value = el.type === 'checkbox' ? !!el.checked : el.value;
        this.settingsService.applySettingValue(el.getAttribute('data-setting'), value, true);
      }
    });
    // 自定义控件：下拉选项 / 日历选日与清除 / 日历翻页（写值统一走设置内核）
    this.on(this, 'click', (e) => {
      const target = e.target;
      if (!target || !target.closest) return;
      const opt = target.closest('[data-select-option]');
      if (opt) {
        this.settingsService.applySettingValue(opt.getAttribute('data-setting'), opt.getAttribute('data-value'));
        return;
      }
      const calDay = target.closest('[data-calendar-day]');
      if (calDay) {
        this.settingsService.applySettingValue('account.dob', calDay.getAttribute('data-value'));
        return;
      }
      const calClear = target.closest('[data-calendar-clear]');
      if (calClear) {
        this.settingsService.applySettingValue('account.dob', '');
        return;
      }
      const calPrev = target.closest('[data-calendar-prev]');
      const calNext = target.closest('[data-calendar-next]');
      if (calPrev || calNext) {
        calendarNav(calPrev ? -1 : 1, { t: this.t, settings: this.settings });
      }
    });

    installAvatarPicker(this);
    super.connectedCallback();
  }

  render() {
    const t = this.t;
    const settings = this.settings;
    const pageId = this.childId ?? 'profile';
    const ctx = {
      t,
      settings,
      moduleRegistry: this.ctx?.moduleRegistry ?? [],
      apiClient: this.ctx?.apiClient,
    };

    const renderer = PAGES[pageId] ?? null;
    const bodyHtml = renderer ? renderer(ctx) : notFound(t);

    const navHtml = NAV.map(
      (n) =>
        `<a href="#${n.route}" data-link="${n.route}" class="sp-nav-link${n.id === pageId ? ' is-active' : ''}">` +
        iconSvg(n.icon, { class: 'size-4' }) +
        `<span>${escHtml(t(n.titleKey))}</span>` +
        '</a>'
    ).join('');

    this.innerHTML =
      '<div class="sp-page">' +
      '<div class="sp-page-head">' +
      `<h1>${escHtml(t('settings.title'))}</h1>` +
      `<p>${escHtml(t('settings.description'))}</p>` +
      '</div>' +
      '<div class="sp-sep"></div>' +
      '<div class="sp-body">' +
      '<aside class="sp-nav-col"><nav class="sp-nav">' +
      navHtml +
      '</nav></aside>' +
      '<div class="sp-content">' +
      bodyHtml +
      '</div>' +
      '</div>' +
      '</div>';

    // 大模型页：安装事件委托 + 触发数据加载（进入该子页时）
    if (pageId === 'llm') {
      const llmCtx = Object.assign({}, ctx, {
        apiClient: this.ctx?.apiClient,
        t: this.t,
      });
      installLlmView(this, llmCtx);
    }
  }
}

defineComponent('settings-view', SettingsView);
