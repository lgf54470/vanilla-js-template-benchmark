/**
 * layout/sidebar —— 侧边栏渲染（移植自 html-template js/core/shell.js sidebarHtml）。
 *
 * 结构（自上而下）：
 *  - 工作空间切换器（顶部下拉：列表 + 新增/编辑/删除）
 *  - 主菜单组（navItems，支持含 children 的可折叠父菜单）
 *  - 用户菜单（底部下拉：头像 + 个人资料/配置文件/设置/登出）
 *  - 拖拽调宽手柄（data-resize-handle）
 * 交互事件由 app-shell 的 document 级事件委托统一处理。
 */

import { iconSvg } from '../shared/icons/index.js';
import {
  avatarHtml, buttonClass, cn, dropdownContentClass, dropdownItemClass,
  dropdownLabelClass, dropdownSeparator, escAttr, escHtml,
} from '../shared/utils/ui.js';
import { workspaceDisplayName, findWorkspace } from '../core/settings/workspaces.js';
import { defaultWorkspaces } from '../core/settings/workspaces.js';
import { defaultProfiles, findProfile, profileDisplayName } from '../core/settings/profiles.js';

/** 工作空间图标（按工作空间强调色着底）。 */
function workspaceIcon(ws, boxClass) {
  return (
    `<span class="${boxClass} flex shrink-0 items-center justify-center swatch-${ws.color}" style="color:#fff">` +
    iconSvg(ws.icon, { class: 'size-4' }) +
    '</span>'
  );
}

/** 从模块注册表构建导航项（过滤显示页隐藏的菜单项，支持父级 'id' 与子级 'parent:child'）。 */
export function buildNavItems(moduleRegistry, settings, t) {
  const out = [];
  for (const module of moduleRegistry) {
    if (settings.hiddenNav.includes(module.id)) continue;
    const item = { id: module.id, title: t(module.labelKey), icon: module.icon, href: module.children?.[0]?.path ?? '' };
    const children = module.children ?? [];
    if (children.length > 1 || (children.length === 1 && children[0].id !== module.id)) {
      const subs = children.filter((c) => !settings.hiddenNav.includes(`${module.id}:${c.id}`));
      if (subs.length) item.children = subs.map((c) => ({ id: c.id, title: t(c.labelKey), href: c.path }));
    }
    out.push(item);
  }
  return out;
}

/** 侧边栏 HTML（纯字符串，用户可控内容已转义）。 */
export function sidebarHtml(navItems, settings, t, pathname, openSubmenus) {
  const navList = navItems
    .map((item) => {
      if (item.children && item.children.length) {
        const open = !!(openSubmenus && openSubmenus[item.id]);
        const sub = item.children
          .map((sub) => {
            const active = pathname === sub.href;
            return (
              '<li data-slot="sidebar-menu-sub-item" data-sidebar="menu-sub-item" class="group/menu-sub-item relative">' +
              `<a href="${sub.href}" data-link="${sub.href}" class="` +
              cn(
                'flex h-7 min-w-0 -translate-x-px items-center gap-2 overflow-hidden rounded-md px-2 text-sidebar-foreground ring-sidebar-ring outline-hidden group-data-[collapsible=icon]:hidden hover:bg-sidebar-accent hover:text-sidebar-accent-foreground focus-visible:ring-2 active:bg-sidebar-accent active:text-sidebar-accent-foreground disabled:pointer-events-none disabled:opacity-50 aria-disabled:pointer-events-none aria-disabled:opacity-50 data-[size=md]:text-sm data-[size=sm]:text-xs data-active:bg-sidebar-accent data-active:text-sidebar-accent-foreground [&>span:last-child]:truncate [&>svg]:size-4 [&>svg]:shrink-0 [&>svg]:text-sidebar-accent-foreground',
                active ? 'data-active bg-sidebar-accent text-sidebar-accent-foreground' : '',
              ) +
              `"><span>${escHtml(sub.title)}</span></a></li>`
            );
          })
          .join('');
        return (
          '<li data-slot="sidebar-menu-item" data-sidebar="menu-item" class="group/menu-item relative">' +
          `<button type="button" data-submenu-toggle="${item.id}" data-open="${open}" data-slot="sidebar-menu-button" data-sidebar="menu-button" class="` +
          cn(
            'peer/menu-button group/menu-button flex w-full items-center gap-2 overflow-hidden rounded-md p-2 text-left text-sm ring-sidebar-ring outline-hidden transition-[width,height,padding] group-has-data-[sidebar=menu-action]/menu-item:pr-8 group-data-[collapsible=icon]:size-8! group-data-[collapsible=icon]:p-2! hover:bg-sidebar-accent hover:text-sidebar-accent-foreground focus-visible:ring-2 active:bg-sidebar-accent active:text-sidebar-accent-foreground disabled:pointer-events-none disabled:opacity-50 aria-disabled:pointer-events-none aria-disabled:opacity-50 data-open:hover:bg-sidebar-accent data-open:hover:text-sidebar-accent-foreground data-active:bg-sidebar-accent data-active:font-medium data-active:text-sidebar-accent-foreground [&_svg]:size-4 [&_svg]:shrink-0 [&>span:last-child]:truncate',
          ) +
          '">' +
          iconSvg(item.icon, { class: 'size-4' }) +
          `<span>${escHtml(item.title)}</span>` +
          `<svg class="ml-auto size-4 ${open ? 'rotate-90' : ''}" xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m9 18 6-6-6-6"></path></svg>` +
          '</button>' +
          (open
            ? '<ul data-slot="sidebar-menu-sub" data-sidebar="menu-sub" class="mx-3.5 flex min-w-0 translate-x-px flex-col gap-1 border-l border-sidebar-border px-2.5 py-0.5 group-data-[collapsible=icon]:hidden">' + sub + '</ul>'
            : '') +
          '</li>'
        );
      }
      const active = pathname === item.href;
      return (
        '<li data-slot="sidebar-menu-item" data-sidebar="menu-item" class="group/menu-item relative">' +
        `<a href="${item.href}" data-link="${item.href}" data-slot="sidebar-menu-button" data-sidebar="menu-button" aria-current="${active ? 'page' : ''}" class="` +
        cn(
          'peer/menu-button group/menu-button flex w-full items-center gap-2 overflow-hidden rounded-md p-2 text-left text-sm ring-sidebar-ring outline-hidden transition-[width,height,padding] group-has-data-[sidebar=menu-action]/menu-item:pr-8 group-data-[collapsible=icon]:size-8! group-data-[collapsible=icon]:p-2! hover:bg-sidebar-accent hover:text-sidebar-accent-foreground focus-visible:ring-2 active:bg-sidebar-accent active:text-sidebar-accent-foreground disabled:pointer-events-none disabled:opacity-50 aria-disabled:pointer-events-none aria-disabled:opacity-50 data-open:hover:bg-sidebar-accent data-open:hover:text-sidebar-accent-foreground data-active:bg-sidebar-accent data-active:font-medium data-active:text-sidebar-accent-foreground [&_svg]:size-4 [&_svg]:shrink-0 [&>span:last-child]:truncate',
          active ? 'data-active bg-sidebar-accent font-medium text-sidebar-accent-foreground' : '',
        ) +
        '">' +
        iconSvg(item.icon, { class: 'size-4' }) +
        `<span>${escHtml(item.title)}</span>` +
        '</a></li>'
      );
    })
    .join('');

  const workspaces = settings.workspaces && settings.workspaces.length ? settings.workspaces : defaultWorkspaces();
  const activeWorkspace = findWorkspace(workspaces, settings.activeWorkspace);
  const workspaceItems = workspaces
    .map((ws) => {
      const isActive = ws.id === activeWorkspace.id;
      return (
        '<div role="menuitem" class="ws-menu-item">' +
        `<button type="button" data-workspace="${ws.id}" class="${dropdownItemClass('ws-menu-main gap-2 p-2')}">` +
        workspaceIcon(ws, 'size-6 rounded-md') +
        `<span class="min-w-0 flex-1 truncate text-left">${escHtml(workspaceDisplayName(ws, settings.locale))}</span>` +
        (isActive
          ? '<span class="ml-auto flex items-center">' + iconSvg('circle-check', { class: 'size-4 text-primary' }) + '</span>'
          : '') +
        '</button>' +
        '<span class="ws-menu-actions">' +
        `<button type="button" data-ws-edit="${ws.id}" data-tip="${escHtml(t('workspace.edit'))}" aria-label="${escHtml(t('workspace.edit'))}">` +
        iconSvg('pencil') +
        '</button>' +
        (workspaces.length > 1
          ? `<button type="button" data-ws-delete="${ws.id}" class="ws-menu-delete" data-tip="${escHtml(t('workspace.delete'))}" aria-label="${escHtml(t('workspace.delete'))}">` +
            iconSvg('trash-2') +
            '</button>'
          : '') +
        '</span>' +
        '</div>'
      );
    })
    .join('');

  const profile = settings.profile || {};
  const displayName = profile.username || 'Admin';
  const displayEmail = profile.email || 'admin@example.com';
  const profiles = settings.profiles && settings.profiles.length ? settings.profiles : defaultProfiles();
  const activeProfile = findProfile(profiles, settings.activeProfile);
  const activeProfileName = profileDisplayName(activeProfile, t);
  // 「配置文件」子菜单飞出列表（VSCode 风格：悬停右侧出现配置文件列表，底部为管理入口）
  const profileRows = profiles
    .map((p) => {
      const isActive = activeProfile && p.id === activeProfile.id;
      return (
        `<button type="button" role="menuitem" data-profile="${escAttr(p.id)}" class="${dropdownItemClass('gap-2.5')}${isActive ? ' bg-accent text-accent-foreground' : ''}">` +
        '<span class="pf-fly-badge">' + iconSvg('user-cog', { class: 'size-3.5' }) + '</span>' +
        `<span class="flex-1 truncate text-left">${escHtml(profileDisplayName(p, t))}</span>` +
        (isActive ? iconSvg('check', { class: 'size-3.5' }) : '') +
        '</button>'
      );
    })
    .join('');
  const userItems =
    `<div class="${dropdownLabelClass('p-0 font-normal')}">` +
    '<div class="flex items-center gap-2 px-1 py-1.5 text-left text-sm">' +
    `<span data-user-avatar class="shrink-0">${avatarHtml(profile, 'size-8')}</span>` +
    '<div class="grid flex-1 text-left text-sm leading-tight">' +
    `<span class="truncate font-semibold" data-user-name>${escHtml(displayName)}</span>` +
    `<span class="truncate text-xs" data-user-email>${escHtml(displayEmail)}</span>` +
    '</div></div>' +
    dropdownSeparator() +
    `<button type="button" role="menuitem" data-nav-profile class="${dropdownItemClass()}">` +
    iconSvg('user', { class: 'size-4' }) +
    `<span>${escHtml(t('sidebar.profile'))}</span></button>` +
    '<div class="relative" data-pf-submenu>' +
    `<button type="button" role="menuitem" data-open-profiles-sub class="${dropdownItemClass()}">` +
    iconSvg('user-cog', { class: 'size-4' }) +
    `<span>${escHtml(t('sidebar.profiles'))}</span>` +
    `<span class="ml-auto flex min-w-0 items-center gap-0.5">` +
    `<span class="truncate text-xs text-muted-foreground">${escHtml(activeProfileName)}</span>` +
    iconSvg('chevron-right', { class: 'size-3 shrink-0 text-muted-foreground' }) +
    '</span>' +
    '</button>' +
    '<div class="pf-flyout" data-profile-flyout>' +
    '<div class="pf-flyout-inner">' +
    profileRows +
    dropdownSeparator() +
    `<button type="button" role="menuitem" data-open-profiles class="${dropdownItemClass('gap-2')}">` +
    iconSvg('settings', { class: 'size-3.5' }) +
    `<span>${escHtml(t('profiles.manage'))}</span>` +
    '</button>' +
    '</div>' +
    '</div>' +
    '</div>' +
    `<button type="button" role="menuitem" data-nav-settings class="${dropdownItemClass()}">` +
    iconSvg('settings', { class: 'size-4' }) +
    `<span>${escHtml(t('sidebar.settings'))}</span></button>` +
    dropdownSeparator() +
    `<button type="button" role="menuitem" data-signout class="${dropdownItemClass()}">` +
    iconSvg('log-out', { class: 'size-4' }) +
    `<span>${escHtml(t('sidebar.signOut'))}</span></button>`;

  return (
    `<div class="group peer hidden text-sidebar-foreground md:block" data-state="${settings.sidebarOpen ? 'expanded' : 'collapsed'}" data-collapsible="${settings.sidebarOpen ? '' : settings.sidebarCollapsible}" data-variant="${settings.sidebarVariant}" data-side="left" data-slot="sidebar">` +
    '<div data-slot="sidebar-gap" class="relative w-(--sidebar-width) bg-transparent transition-[width] duration-200 ease-linear group-data-[collapsible=offcanvas]:w-0 group-data-[side=right]:rotate-180 ' +
    cn(
      settings.sidebarVariant === 'inset' || settings.sidebarVariant === 'floating'
        ? 'group-data-[collapsible=icon]:w-[calc(var(--sidebar-width-icon)+(--spacing(4)))]'
        : 'group-data-[collapsible=icon]:w-(--sidebar-width-icon)',
    ) +
    '"></div>' +
    '<div data-slot="sidebar-container" data-side="left" class="fixed inset-y-0 z-10 hidden h-svh w-(--sidebar-width) transition-[left,right,width] duration-200 ease-linear data-[side=left]:left-0 data-[side=left]:group-data-[collapsible=offcanvas]:left-[calc(var(--sidebar-width)*-1)] data-[side=right]:right-0 md:flex ' +
    cn(
      'p-2 group-data-[collapsible=icon]:w-[calc(var(--sidebar-width-icon)+(--spacing(4))+2px)]',
      settings.sidebarVariant === 'sidebar'
        ? 'group-data-[collapsible=icon]:w-(--sidebar-width-icon) group-data-[side=left]:border-r'
        : '',
    ) +
    '">' +
    '<div data-sidebar="sidebar" data-slot="sidebar-inner" class="flex size-full flex-col bg-sidebar ' +
    cn('group-data-[variant=floating]:rounded-lg group-data-[variant=floating]:shadow-sm group-data-[variant=floating]:ring-1 group-data-[variant=floating]:ring-sidebar-border') +
    '">' +
    '<div role="separator" aria-orientation="vertical" aria-label="Resize sidebar" data-tip="Drag to resize sidebar" data-resize-handle class="group/handle absolute inset-y-0 right-0 z-10 flex w-3 translate-x-1/2 cursor-col-resize touch-none items-center justify-center select-none">' +
    '<span class="h-10 w-1 rounded-full bg-border group-hover/handle:bg-muted-foreground/40"></span>' +
    '</div>' +
    '<div data-slot="sidebar-header" data-sidebar="header" class="flex flex-col gap-2 p-2">' +
    '<ul data-slot="sidebar-menu" data-sidebar="menu" class="flex w-full min-w-0 flex-col gap-0">' +
    '<li data-slot="sidebar-menu-item" data-sidebar="menu-item" class="group/menu-item relative">' +
    '<div class="relative" data-dropdown>' +
    `<button type="button" data-dropdown-trigger class="${buttonClass('ghost', 'lg', 'w-full rounded-lg p-2 text-left data-[state=open]:bg-sidebar-accent data-[state=open]:text-sidebar-accent-foreground group-data-[collapsible=icon]:size-8! group-data-[collapsible=icon]:p-0! group-data-[collapsible=icon]:justify-center')}" aria-haspopup="menu">` +
    '<span class="flex w-full items-center gap-2">' +
    workspaceIcon(activeWorkspace, 'size-8 rounded-lg') +
    '<span class="grid min-w-0 flex-1 text-left text-sm leading-tight group-data-[collapsible=icon]:hidden">' +
    `<span class="truncate text-left font-semibold" data-selected-workspace>${escHtml(workspaceDisplayName(activeWorkspace, settings.locale))}</span>` +
    `<span class="truncate text-left text-xs text-muted-foreground">${escHtml(t('sidebar.workspaces'))}</span>` +
    '</span>' +
    '<span class="ml-auto group-data-[collapsible=icon]:hidden">' +
    iconSvg('chevrons-up-down', { class: 'size-4' }) +
    '</span>' +
    '</span></button>' +
    `<div data-dropdown-menu class="${dropdownContentClass('w-(--radix-dropdown-menu-trigger-width) min-w-56 rounded-lg')}" data-side="right" role="menu">` +
    `<div class="px-2 py-1.5 text-xs text-muted-foreground">${escHtml(t('sidebar.workspaces'))}</div>` +
    workspaceItems +
    dropdownSeparator() +
    `<button type="button" role="menuitem" data-add-workspace class="${dropdownItemClass('gap-2 p-2')}">` +
    '<div class="flex size-6 items-center justify-center rounded-sm border bg-muted/30">' +
    iconSvg('plus', { class: 'size-3.5' }) +
    '</div>' +
    `<span>${escHtml(t('sidebar.createWorkspace'))}</span>` +
    '</button></div></div></li></ul></div>' +
    '<div data-slot="sidebar-content" data-sidebar="content" class="no-scrollbar flex min-h-0 flex-1 flex-col gap-0 overflow-auto group-data-[collapsible=icon]:overflow-hidden">' +
    '<div data-slot="sidebar-group" data-sidebar="group" class="relative flex w-full min-w-0 flex-col p-2">' +
    '<div data-slot="sidebar-group-label" data-sidebar="group-label" class="flex h-8 shrink-0 items-center rounded-md px-2 text-xs font-medium text-sidebar-foreground/70 ring-sidebar-ring outline-hidden transition-[margin,opacity] duration-200 ease-linear group-data-[collapsible=icon]:-mt-8 group-data-[collapsible=icon]:opacity-0 focus-visible:ring-2 [&>svg]:size-4 [&>svg]:shrink-0">' +
    `${escHtml(t('sidebar.main'))}` +
    '</div>' +
    '<div data-slot="sidebar-group-content" data-sidebar="group-content" class="w-full text-sm">' +
    '<ul data-slot="sidebar-menu" data-sidebar="menu" class="flex w-full min-w-0 flex-col gap-0">' +
    navList +
    '</ul>' +
    '</div></div></div>' +
    '<div data-slot="sidebar-footer" data-sidebar="footer" class="flex flex-col gap-2 p-2">' +
    '<ul data-slot="sidebar-menu" data-sidebar="menu" class="flex w-full min-w-0 flex-col gap-0">' +
    '<li data-slot="sidebar-menu-item" data-sidebar="menu-item" class="group/menu-item relative">' +
    '<div class="relative" data-dropdown>' +
    `<button type="button" data-dropdown-trigger class="${buttonClass('ghost', 'lg', 'w-full rounded-lg p-2 text-left data-[state=open]:bg-sidebar-accent data-[state=open]:text-sidebar-accent-foreground group-data-[collapsible=icon]:size-8! group-data-[collapsible=icon]:p-0! group-data-[collapsible=icon]:justify-center')}" aria-haspopup="menu">` +
    '<span class="flex w-full items-center gap-2">' +
    `<span data-user-avatar class="shrink-0">${avatarHtml(profile, 'size-8')}</span>` +
    '<span class="grid flex-1 text-left text-sm leading-tight group-data-[collapsible=icon]:hidden">' +
    `<span class="truncate font-semibold" data-user-name>${escHtml(displayName)}</span>` +
    `<span class="truncate text-xs" data-user-email>${escHtml(displayEmail)}</span>` +
    '</span>' +
    '<span class="ml-auto group-data-[collapsible=icon]:hidden">' +
    iconSvg('chevrons-up-down', { class: 'size-4' }) +
    '</span>' +
    '</span></button>' +
    `<div data-dropdown-menu class="${dropdownContentClass('w-(--radix-dropdown-menu-trigger-width) min-w-56 rounded-lg')}" data-side="right" role="menu">` +
    userItems +
    '</div>' +
    '</div></li></ul></div>' +
    '</div></div></div>'
  );
}
