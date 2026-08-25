/**
 * shared/utils/ui —— 共享 UI 组件 class 与通用页面渲染（移植自 html-template js/core/ui.js）。
 *
 * 供 Shell 与各模块复用：button / badge / card / dropdown / avatar / placeholder / 404 /
 * radio-group 卡片（设置面板与外观页共用）。样式依赖 vendored 设计系统（design-system/app.css）。
 */

import { iconSvg, previewIcon } from '../icons/index.js';
import { AVATAR_ICONS } from '../../core/settings/defaults.js';
// 搜索框公共组件（HTML + 全局行为委托），见 shared/components/composed/search-input.js；
// 这里仅转发保持 App.ui facade 契约（参考项目 App.ui.searchInput 同属 ui 门面）
export { searchInputHtml } from '../components/composed/search-input.js';

/** 拼接 HTML class 属性值：转义双引号，避免破坏 HTML 属性边界。 */
export function cn(...parts) {
  return parts.filter(Boolean).join(' ').replace(/"/g, '&quot;');
}

/* ---------- Button ---------- */
const BUTTON_BASE =
  'group/button inline-flex shrink-0 items-center justify-center border border-transparent bg-clip-padding text-sm font-medium whitespace-nowrap transition-all outline-none select-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 active:not-aria-[haspopup]:translate-y-px disabled:pointer-events-none disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 dark:aria-invalid:border-destructive/50 dark:aria-invalid:ring-destructive/40 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*="size-"])]:size-4';
const BUTTON_VARIANTS = {
  default: 'bg-primary text-primary-foreground hover:bg-primary/80',
  outline:
    'border-border bg-background hover:bg-muted hover:text-foreground aria-expanded:bg-muted aria-expanded:text-foreground dark:border-input dark:bg-input/30 dark:hover:bg-input/50',
  ghost:
    'hover:bg-muted hover:text-foreground aria-expanded:bg-muted aria-expanded:text-foreground dark:hover:bg-muted/50',
  destructive:
    'bg-destructive/10 text-destructive hover:bg-destructive/20 focus-visible:border-destructive/40 focus-visible:ring-destructive/20 dark:bg-destructive/20 dark:hover:bg-destructive/30 dark:focus-visible:ring-destructive/40',
};
const BUTTON_SIZES = {
  default:
    'h-8 gap-1.5 rounded-lg px-2.5 has-data-[icon=inline-end]:pr-2 has-data-[icon=inline-start]:pl-2',
  sm: 'h-7 gap-1 rounded-[min(var(--radius-md),12px)] px-2.5 text-[0.8rem] in-data-[slot=button-group]:rounded-lg has-data-[icon=inline-end]:pr-1.5 has-data-[icon=inline-start]:pl-1.5 [&_svg:not([class*="size-"])]:size-3.5',
  lg: 'h-9 gap-1.5 px-2.5 has-data-[icon=inline-end]:pr-2 has-data-[icon=inline-start]:pl-2',
  icon: 'size-8',
  'icon-sm': 'size-7 rounded-[min(var(--radius-md),12px)] in-data-[slot=button-group]:rounded-lg',
};

export function buttonClass(variant, size, extra) {
  return cn(
    BUTTON_BASE,
    BUTTON_VARIANTS[variant] || BUTTON_VARIANTS.default,
    BUTTON_SIZES[size] || BUTTON_SIZES.default,
    extra,
  );
}

/* ---------- Badge ---------- */
const BADGE_BASE =
  'group/badge inline-flex h-5 w-fit shrink-0 items-center justify-center gap-1 overflow-hidden rounded-4xl border px-2 py-0.5 text-xs font-medium whitespace-nowrap transition-all focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 has-data-[icon=inline-end]:pr-1.5 has-data-[icon=inline-start]:pl-1.5 aria-invalid:border-destructive aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40 [&>svg]:pointer-events-none [&>svg]:size-3!';
const BADGE_VARIANTS = {
  default: 'border-transparent bg-primary text-primary-foreground [a]:hover:bg-primary/80',
  secondary: 'border-transparent bg-secondary text-secondary-foreground [a]:hover:bg-secondary/80',
  outline: 'border-border text-foreground [a]:hover:bg-muted [a]:hover:text-muted-foreground',
};

export function badgeClass(variant, extra) {
  return cn(BADGE_BASE, BADGE_VARIANTS[variant] || BADGE_VARIANTS.secondary, extra);
}

/* ---------- Card ---------- */
const CARD_BASE =
  'group/card flex flex-col gap-(--card-spacing) overflow-hidden rounded-xl bg-card py-(--card-spacing) text-sm text-card-foreground ring-1 ring-foreground/10 [--card-spacing:--spacing(4)] has-data-[slot=card-footer]:pb-0 has-[>img:first-child]:pt-0 data-[size=sm]:[--card-spacing:--spacing(3)] data-[size=sm]:has-data-[slot=card-footer]:pb-0 *:[img:first-child]:rounded-t-xl *:[img:last-child]:rounded-b-xl';

export function cardClass(extra) {
  return cn(CARD_BASE, extra);
}

export function cardHeaderClass(extra) {
  return cn(
    'group/card-header @container/card-header grid auto-rows-min items-start gap-1 rounded-t-xl px-(--card-spacing) has-data-[slot=card-action]:grid-cols-[1fr_auto] has-data-[slot=card-description]:grid-rows-[auto_auto] [.border-b]:pb-(--card-spacing)',
    extra,
  );
}

export function cardTitleClass(extra) {
  return cn('font-heading text-base leading-snug font-medium group-data-[size=sm]/card:text-sm', extra);
}

export function cardContentClass(extra) {
  return cn('px-(--card-spacing)', extra);
}

/* ---------- Toggle ---------- */
export function toggleItemClass(pressed, extra) {
  return cn(
    'group/toggle inline-flex items-center justify-center gap-1 text-sm font-medium whitespace-nowrap transition-all outline-none hover:bg-muted hover:text-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-destructive/20 aria-pressed:bg-muted data-[state=on]:bg-muted dark:aria-invalid:ring-destructive/40 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*="size-"])]:size-4',
    'border border-input bg-transparent hover:bg-muted',
    pressed ? 'bg-muted' : '',
    extra,
  );
}

/* ---------- Dropdown ---------- */
export function dropdownContentClass(width) {
  return cn(
    'hidden absolute z-50 max-h-(--available-height) w-(--anchor-width) min-w-32 origin-(--transform-origin) overflow-x-hidden overflow-y-auto rounded-lg bg-popover p-1 text-popover-foreground shadow-md ring-1 ring-foreground/10 duration-100 outline-none data-[side=bottom]:slide-in-from-top-2 data-[side=inline-end]:slide-in-from-left-2 data-[side=top]:slide-in-from-bottom-2 data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95',
    width,
  );
}

export function dropdownItemClass(extra) {
  return cn(
    'group/dropdown-menu-item flex w-full cursor-default items-center gap-2 rounded-md px-2 py-1.5 text-sm outline-none select-none data-[disabled]:pointer-events-none data-[disabled]:opacity-50 focus-visible:bg-accent focus-visible:text-accent-foreground data-[highlighted]:bg-accent data-[highlighted]:text-accent-foreground',
    extra,
  );
}

export function dropdownLabelClass(extra) {
  return cn('px-2 py-1.5 text-sm font-semibold text-muted-foreground', extra);
}

export function dropdownSeparator() {
  return '<div role="separator" data-slot="dropdown-menu-separator" class="-mx-1 my-1 h-px bg-border"></div>';
}

/* ---------- 转义 ---------- */
export function escAttr(v) {
  return String(v == null ? '' : v)
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export function escHtml(v) {
  return String(v == null ? '' : v)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

/* ---------- Avatar（首字母/图标/Emoji/上传图片） ---------- */
export function avatarHtml(profile, sizeClass, large) {
  const avatar = profile && profile.avatar;
  const type = avatar && avatar.type;
  const value = avatar && typeof avatar.value === 'string' ? avatar.value : '';
  const base = `flex shrink-0 items-center justify-center overflow-hidden rounded-full ${sizeClass || 'size-8'}`;
  if (type === 'image' && value.startsWith('data:image/')) {
    return `<span class="${base} bg-muted"><img src="${escAttr(value)}" alt="" style="width:100%;height:100%;object-fit:cover" /></span>`;
  }
  if (type === 'emoji' && value) {
    return `<span class="${base} bg-primary/10" style="font-size:${large ? '2.5rem' : '1.25rem'}">${escHtml(value)}</span>`;
  }
  if (type === 'icon') {
    const iconName = AVATAR_ICONS.includes(value) ? value : 'user';
    return `<span class="${base} bg-primary text-primary-foreground">${iconSvg(iconName, { class: large ? 'size-8' : 'size-4' })}</span>`;
  }
  const source = (profile && (profile.username || profile.email)) || 'A';
  const letter = (source.trim().charAt(0) || 'A').toUpperCase();
  return `<span class="${base} bg-primary text-sm font-semibold text-primary-foreground"${large ? ' style="font-size:1.75rem"' : ''}>${escHtml(letter)}</span>`;
}

/* ---------- 通用页面渲染 ---------- */
/** 子页面占位卡（移植中尚未实现的模块/页面共用）。 */
export function placeholderCard(t, icon, title, desc) {
  return (
    '<div class="mx-auto flex max-w-3xl flex-col gap-6">' +
    '<div data-slot="card" data-size="default" class="' + cardClass('') + '">' +
    '<div class="' + cardContentClass('flex flex-col items-center gap-4 py-16 text-center') + '">' +
    '<div class="flex size-16 items-center justify-center rounded-2xl bg-primary/10 text-primary">' +
    iconSvg(icon, { class: 'size-8' }) +
    '</div>' +
    '<h1 class="font-heading text-2xl font-semibold tracking-tight">' + title + '</h1>' +
    '<p class="max-w-md text-sm text-muted-foreground">' + desc + '</p>' +
    '<span data-slot="badge" data-variant="secondary" class="' + badgeClass('secondary') + '">' + t('placeholder.wip') + '</span>' +
    '<a href="#/" data-link="/" class="mt-2"><button type="button" class="' + buttonClass('outline') + '">' +
    iconSvg('arrow-left', { class: 'size-4' }) + t('placeholder.back') +
    '</button></a>' +
    '</div></div></div>'
  );
}

/** 未知路由 404 兜底。 */
export function notFound(t) {
  return (
    '<div class="mx-auto flex max-w-3xl flex-col gap-6">' +
    '<div data-slot="card" data-size="default" class="' + cardClass('') + '">' +
    '<div class="' + cardContentClass('flex flex-col items-center gap-4 py-16 text-center') + '">' +
    '<div class="flex size-16 items-center justify-center rounded-2xl bg-primary/10 text-primary">' +
    iconSvg('file-question', { class: 'size-8' }) +
    '</div>' +
    '<h1 class="font-heading text-2xl font-semibold tracking-tight">404</h1>' +
    '<p class="max-w-md text-sm text-muted-foreground">' + t('notFound.desc') + '</p>' +
    '<a href="#/" data-link="/" class="mt-2"><button type="button" class="' + buttonClass('outline') + '">' +
    t('placeholder.back') +
    '</button></a>' +
    '</div></div></div>'
  );
}

/* ---------- Radio-group 卡片（设置面板与外观页共用，样式见 app.css .rg-*） ---------- */
const RG_GRID_COLS = { 2: 'rg-cols-2', 3: 'rg-cols-3', 4: 'rg-cols-4', 6: 'rg-cols-6', 7: 'rg-cols-7' };

export function rgGridClass(cols) {
  return `rg-grid ${RG_GRID_COLS[cols] || 'rg-cols-3'}`;
}

export function radioSectionTitle(label) {
  return `<div class="rg-section-title"><span>${label}</span></div>`;
}

function radioCheck(selected) {
  return selected ? `<span class="rg-opt-check">${iconSvg('circle-check')}</span>` : '';
}

/** 图标预览卡（主题/侧边栏/布局）：选中描边 ring-primary + 阴影 + 对勾徽标。 */
export function radioIconCard(iconName, label, selected, isTheme, extra) {
  const fill = isTheme
    ? ''
    : selected
      ? 'fill-primary stroke-primary'
      : 'fill-muted-foreground stroke-muted-foreground';
  return (
    `<button type="button" data-settings-card="${extra}" aria-pressed="${selected}" class="rg-opt${selected ? ' is-active' : ''}">` +
    '<span class="rg-opt-frame">' + radioCheck(selected) + previewIcon(iconName, fill) + '</span>' +
    `<span class="rg-opt-label">${label}</span>` +
    '</button>'
  );
}

/** 色板卡（基础色/强调色）：bordered 卡片 + 对勾徽标。 */
export function radioSwatchPicker(current, options, cols, kind) {
  return (
    `<div class="${rgGridClass(cols)}">` +
    options
      .map((c) => {
        const sel = current === c;
        return (
          `<button type="button" data-swatch="${kind}" data-value="${c}" aria-pressed="${sel}" class="rg-opt${sel ? ' is-active' : ''}">` +
          '<span class="rg-opt-swatch">' + radioCheck(sel) +
          `<span class="rg-opt-dot swatch-${c}"></span>` +
          `<span class="rg-opt-swatch-label">${c}</span>` +
          '</span>' +
          '</button>'
        );
      })
      .join('') +
    '</div>'
  );
}

/** 文本卡（风格/字体/圆角/菜单）：h-14 描边卡片 + 对勾徽标。 */
export function radioSegmented(options, current, cols, kind) {
  return (
    `<div class="${rgGridClass(cols)}">` +
    options
      .map((o) => {
        const sel = current === o.value;
        return (
          `<button type="button" data-segmented="${kind}" data-value="${o.value}" aria-pressed="${sel}" class="rg-opt${sel ? ' is-active' : ''}">` +
          '<span class="rg-opt-text">' + radioCheck(sel) +
          '<span class="text-sm font-medium">' + o.label + '</span>' +
          '</span>' +
          '</button>'
        );
      })
      .join('') +
    '</div>'
  );
}

/** 只读信息行（图标库/菜单强调色等）。 */
export function radioReadonlyRow(label, value) {
  return (
    '<div class="flex items-center justify-between">' +
    '<span class="text-sm font-semibold text-muted-foreground">' + label + '</span>' +
    `<span class="rounded-full bg-muted px-2.5 py-0.5 text-xs font-medium text-muted-foreground">${value}</span>` +
    '</div>'
  );
}

/* ---------- Toast（轻提示，类 shadcn sonner 风格） ---------- */
export function toast(message, type) {
  if (typeof document === 'undefined' || !document.body) return;
  let holder = document.querySelector('[data-toast-region]');
  if (!holder) {
    holder = document.createElement('div');
    holder.setAttribute('data-toast-region', '');
    holder.className = 'fixed top-4 right-4 z-[100] flex w-80 max-w-[calc(100vw-2rem)] flex-col gap-2';
    document.body.appendChild(holder);
  }
  const el = document.createElement('div');
  el.setAttribute('data-toast', '');
  el.setAttribute('data-variant', type === 'error' ? 'error' : 'default');
  el.className = 'flex items-start gap-2 rounded-lg border bg-popover p-3 text-sm text-popover-foreground shadow-md ring-1 ring-foreground/10';
  el.innerHTML =
    `<svg class="mt-0.5 size-4 shrink-0 ${type === 'error' ? 'text-destructive' : 'text-primary'}" xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2v20M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"></path></svg>` +
    `<span class="flex-1 leading-5">${String(message == null ? '' : message).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')}</span>`;
  holder.appendChild(el);
  setTimeout(() => {
    el.style.transition = 'opacity 0.2s ease, transform 0.2s ease';
    el.style.opacity = '0';
    el.style.transform = 'translateY(-4px)';
    setTimeout(() => {
      if (el.parentNode) el.parentNode.removeChild(el);
    }, 200);
  }, 2600);
}

export const ui = {
  cn,
  buttonClass,
  badgeClass,
  cardClass,
  cardHeaderClass,
  cardTitleClass,
  cardContentClass,
  toggleItemClass,
  dropdownContentClass,
  dropdownItemClass,
  dropdownLabelClass,
  dropdownSeparator,
  avatarHtml,
  placeholderCard,
  notFound,
  toast,
  radio: {
    gridClass: rgGridClass,
    sectionTitle: radioSectionTitle,
    iconCard: radioIconCard,
    swatchPicker: radioSwatchPicker,
    segmented: radioSegmented,
    readonlyRow: radioReadonlyRow,
  },
};
