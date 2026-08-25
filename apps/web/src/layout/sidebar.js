/**
 * layout/sidebar —— 侧边栏（ARCHITECTURE.md § 5.1 响应式规则）。
 *
 * - ≥ lg：常驻展开；md~lg：仅图标窄栏；< md：隐藏，Header 汉堡触发抽屉。
 * - 一级菜单 = 模块，二级菜单 = 子模块（children）。
 */

import { h } from '../shared/utils/dom.js';
import { icon } from '../shared/icons/index.js';

export function renderSidebar({ moduleRegistry, ctx, onNavigate, titleEl }) {
  const t = ctx.i18n.t.bind(ctx.i18n);
  const nav = document.createElement('nav');

  function buildNav() {
    nav.replaceChildren();
    for (const module of moduleRegistry) {
      const label = t(module.labelKey);
      const item = h('div', { class: 'sidebar__group' });
      const head = h('button', {
        class: 'sidebar__item sidebar__item--parent',
        type: 'button',
        dataset: { path: module.children?.[0]?.path ?? '' },
        title: label,
      }, [
        h('span', { class: 'sidebar__icon' }, icon(module.icon)),
        h('span', { class: 'sidebar__label' }, label),
      ]);
      head.addEventListener('click', () => {
        const target = module.children?.find((c) => c.default)?.path ?? module.children?.[0]?.path;
        if (target) onNavigate(target);
      });
      item.appendChild(head);
      for (const child of module.children ?? []) {
        item.appendChild(h('button', {
          class: 'sidebar__item sidebar__item--child',
          type: 'button',
          dataset: { path: child.path },
        }, [
          h('span', { class: 'sidebar__icon sidebar__icon--child' }),
          h('span', { class: 'sidebar__label' }, t(child.labelKey)),
        ]));
      }
      nav.appendChild(item);
    }
  }

  function refreshActive() {
    const current = location.pathname;
    nav.querySelectorAll('.sidebar__item').forEach((el) => {
      const active = el.dataset.path === current;
      el.classList.toggle('sidebar__item--active', active);
      if (active) {
        const labelEl = el.querySelector('.sidebar__label');
        if (labelEl && titleEl) titleEl.textContent = labelEl.textContent;
      }
    });
  }

  const brand = h('div', { class: 'sidebar__brand' }, [
    h('span', { class: 'sidebar__brand-icon' }, icon('shield-check')),
    h('span', { class: 'sidebar__brand-name' }, t('common.appName')),
  ]);
  const footer = h('div', { class: 'sidebar__footer' }, [
    h('span', { class: 'sidebar__footer-note' }, t('sidebar.footerNote')),
  ]);
  const aside = h('aside', { class: 'app-shell__sidebar', 'aria-label': 'sidebar' }, [brand, nav, footer]);
  const drawerOverlay = h('div', { class: 'app-shell__drawer-overlay', hidden: true });

  buildNav();
  refreshActive();

  return {
    el: h('div', { class: 'sidebar-root' }, [aside, drawerOverlay]),
    refreshActive,
    /** 语言切换后重建菜单文案（i18n:locale-changed 订阅）。 */
    refreshLabels() {
      buildNav();
      refreshActive();
    },
    toggleDrawer() {
      const isOpen = aside.classList.toggle('app-shell__sidebar--open');
      drawerOverlay.hidden = !isOpen;
      if (isOpen) {
        const close = () => {
          aside.classList.remove('app-shell__sidebar--open');
          drawerOverlay.hidden = true;
        };
        drawerOverlay.onclick = close;
      }
    },
  };
}
