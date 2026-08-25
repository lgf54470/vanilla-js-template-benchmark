/**
 * layout/header —— 顶栏。
 * 包含：移动端汉堡按钮、当前页标题、三态主题开关、用户头像、退出登录。
 */

import { h } from '../shared/utils/dom.js';
import { icon } from '../shared/icons/index.js';

export function renderHeader({ ctx, onMenu, titleEl }) {
  const t = ctx.i18n.t.bind(ctx.i18n);
  const { theme, apiClient } = ctx;

  const menuBtn = h('button', {
    class: 'header__menu-btn',
    type: 'button',
    onClick: () => onMenu(),
  }, icon('menu'));

  const themeSwitch = document.createElement('fb-theme-switch');
  themeSwitch.setAttribute('value', theme.getPref());
  themeSwitch.addEventListener('change', (e) => {
    theme.setPref(e.detail.value);
  });

  const avatar = document.createElement('fb-avatar');
  avatar.setAttribute('size', 'sm');

  const logoutBtn = h('button', {
    class: 'header__icon-btn',
    type: 'button',
    onClick: () => apiClient.logout(),
  }, icon('log-out'));

  /** 语言切换后刷新全部文案（i18n:locale-changed 订阅）。 */
  function applyLabels() {
    menuBtn.setAttribute('aria-label', t('layout.menu'));
    themeSwitch.labels = { system: t('theme.system'), light: t('theme.light'), dark: t('theme.dark') };
    logoutBtn.setAttribute('title', t('common.logout'));
    logoutBtn.setAttribute('aria-label', t('common.logout'));
    avatar.setAttribute('name', ctx.profileName?.() ?? '');
  }
  applyLabels();

  const actions = h('div', { class: 'header__actions' }, [themeSwitch, avatar, logoutBtn]);

  const header = h('header', { class: 'app-shell__header' }, [menuBtn, h('h1', { class: 'header__title' }, titleEl), actions]);
  return { el: header, refreshLabels: applyLabels };
}
