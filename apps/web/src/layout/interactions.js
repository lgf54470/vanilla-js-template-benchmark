/**
 * layout/interactions —— 交互层（移植自 html-template js/core/interactions.js）。
 *
 * - 拖拽调整侧边栏宽度（pointer 事件 + rAF 节流，收尾持久化到设置）；
 * - 移动端抽屉侧边栏（<768px 由 data-sidebar-trigger 打开，复用 sidebarHtml 渲染）。
 */

import { sidebarHtml } from './sidebar.js';
import { iconSvg } from '../shared/icons/index.js';
import { SIDEBAR_MAX_WIDTH, SIDEBAR_MIN_WIDTH } from '../core/settings/defaults.js';

let settingsService = null;
let getShellContext = null;

// ---------- 拖拽调整侧边栏宽度 ----------
let dragging = false;
let rafId = null;
let lastX = 0;
let dragWidth = 0;

document.addEventListener('pointerdown', (e) => {
  const handle = e.target.closest ? e.target.closest('[data-resize-handle]') : null;
  if (!handle) return;
  dragging = true;
  document.body.classList.add('sidebar-resizing');
  try {
    handle.setPointerCapture(e.pointerId);
  } catch {
    /* ignore */
  }
});

function applyDragWidth() {
  rafId = null;
  const wrapper = document.querySelector('[data-slot="sidebar-wrapper"]');
  if (!wrapper) return;
  const left = wrapper.getBoundingClientRect().left;
  dragWidth = Math.min(
    SIDEBAR_MAX_WIDTH,
    Math.max(SIDEBAR_MIN_WIDTH, Math.round(lastX - left)),
  );
  wrapper.style.setProperty('--sidebar-width', `${dragWidth}px`);
}

document.addEventListener('pointermove', (e) => {
  if (!dragging) return;
  lastX = e.clientX;
  if (rafId === null) rafId = requestAnimationFrame(applyDragWidth);
});

function endResize() {
  if (!dragging) return;
  dragging = false;
  document.body.classList.remove('sidebar-resizing');
  if (rafId !== null) {
    cancelAnimationFrame(rafId);
    rafId = null;
  }
  if (dragWidth && settingsService) settingsService.setSidebarWidth(dragWidth);
}
document.addEventListener('pointerup', endResize);
document.addEventListener('pointercancel', endResize);
document.addEventListener('lostpointercapture', endResize);

// ---------- 移动端侧边栏 ----------
const mql = window.matchMedia('(max-width: 767px)');
let isMobileView = mql.matches;

function openMobileSidebar() {
  if (document.querySelector('[data-mobile-sidebar]')) return;
  const overlay = document.createElement('div');
  overlay.dataset.mobileOverlay = '';
  overlay.className = 'fixed inset-0 z-40 bg-black/50';
  overlay.addEventListener('click', closeMobileSidebar);
  const sheet = document.createElement('div');
  sheet.dataset.mobileSidebar = '';
  sheet.className = 'fixed inset-y-0 left-0 z-50 flex w-72 flex-col bg-sidebar text-sidebar-foreground shadow-lg';
  const ctx = getShellContext();
  sheet.innerHTML = sidebarHtml(
    ctx.navItems,
    ctx.settings,
    ctx.t,
    ctx.pathname,
    ctx.openSubmenus,
  );
  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'absolute top-3 right-3 flex size-7 items-center justify-center rounded-lg hover:bg-sidebar-accent';
  closeBtn.innerHTML =
    `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="size-4"><path d="M18 6 6 18"></path><path d="m6 6 12 12"></path></svg>`;
  closeBtn.setAttribute('aria-label', 'Close sidebar');
  closeBtn.addEventListener('click', closeMobileSidebar);
  sheet.append(closeBtn);
  document.body.append(overlay, sheet);
}

function closeMobileSidebar() {
  const overlay = document.querySelector('[data-mobile-overlay]');
  if (overlay) overlay.remove();
  const sheet = document.querySelector('[data-mobile-sidebar]');
  if (sheet) sheet.remove();
}

mql.addEventListener('change', (ev) => {
  isMobileView = ev.matches;
  if (!isMobileView) closeMobileSidebar();
});

export function initInteractions({ settingsService: svc, getShellContext: ctx }) {
  settingsService = svc;
  getShellContext = ctx;
}

/** 是否为移动端视口（<768px）。 */
export function isMobile() {
  return isMobileView;
}

export { openMobileSidebar, closeMobileSidebar };

