/**
 * settings 子页 — 账号（移植自 html-template settings/module.js pageAccount）。
 *
 * - 自定义下拉（语言）复用 [data-dropdown] 弹层机制，选项点击由 settings-view 的
 *   事件委托写入 account.language（经 settingsService.applySettingValue）；
 * - 自定义日历替代原生 date 输入：月份翻页/选日/清除由 settings-view 委托处理，
 *   翻页仅重渲染 [data-cal-root]，不写设置。
 */
import { escAttr, escHtml, dropdownContentClass, dropdownItemClass, buttonClass } from '../../../../shared/utils/ui.js';
import { contentSection } from './page-profile.js';

const ACCOUNT_LANGUAGES = [
  { label: 'English', value: 'en' },
  { label: 'French', value: 'fr' },
  { label: 'German', value: 'de' },
  { label: 'Spanish', value: 'es' },
  { label: 'Portuguese', value: 'pt' },
  { label: 'Russian', value: 'ru' },
  { label: 'Japanese', value: 'ja' },
  { label: 'Korean', value: 'ko' },
  { label: 'Chinese', value: 'zh' },
];

/** 当前浏览的年月（0 基），翻页/选日跨页保持。 */
let calView = null;

function pad2(n) {
  return n < 10 ? `0${n}` : String(n);
}

function todayIso() {
  const d = new Date();
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

function isoToDate(iso) {
  if (!iso) return null;
  const d = new Date(`${iso}T00:00:00`);
  return Number.isNaN(d.getTime()) ? null : d;
}

function monthTitle(year, month, locale) {
  try {
    return new Date(year, month, 1).toLocaleDateString(locale === 'en' ? 'en-US' : locale, {
      year: 'numeric',
      month: 'long',
    });
  } catch {
    return `${year}-${month + 1}`;
  }
}

function formatDob(iso, locale) {
  const d = isoToDate(iso);
  if (!d) return '';
  try {
    return d.toLocaleDateString(locale === 'en' ? 'en-US' : locale, {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    });
  } catch {
    return iso;
  }
}

function calendarInnerHtml(year, month, selected, t, locale) {
  const startWeekday = new Date(year, month, 1).getDay(); // 0=周日
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const weekdays = String(t('settings.account.dob.weekdays')).split(',');
  const today = todayIso();
  const cells = [];
  for (let w = 0; w < startWeekday; w += 1) cells.push('<span class="sp-cal-empty"></span>');
  for (let d = 1; d <= daysInMonth; d += 1) {
    const iso = `${year}-${pad2(month + 1)}-${pad2(d)}`;
    const cls = `sp-cal-day${iso === selected ? ' is-selected' : ''}${iso === today ? ' is-today' : ''}`;
    cells.push(`<button type="button" data-calendar-day data-value="${iso}" class="${cls}">${d}</button>`);
  }
  return (
    '<div class="sp-cal-head">' +
    '<button type="button" data-calendar-prev class="sp-cal-nav" aria-label="Previous month">' +
    '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m15 18-6-6 6-6"></path></svg>' +
    '</button>' +
    `<div class="sp-cal-title">${escHtml(monthTitle(year, month, locale))}</div>` +
    '<button type="button" data-calendar-next class="sp-cal-nav" aria-label="Next month">' +
    '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m9 18 6-6-6-6"></path></svg>' +
    '</button>' +
    '</div>' +
    '<div class="sp-cal-weekdays">' +
    weekdays.map((w) => `<span>${escHtml(w)}</span>`).join('') +
    '</div>' +
    '<div class="sp-cal-grid">' +
    cells.join('') +
    '</div>' +
    `<button type="button" data-calendar-clear class="sp-cal-clear">${escHtml(t('settings.account.dob.clear'))}</button>`
  );
}

function initCalView(iso) {
  const d = isoToDate(iso) || new Date();
  calView = { year: d.getFullYear(), month: d.getMonth() };
}

/** 月份翻页后仅重建日历弹层内容（不写设置、不整页重渲染）。 */
export function calendarNav(delta, ctx) {
  if (!calView) return;
  calView.month += delta;
  if (calView.month < 0) {
    calView.month = 11;
    calView.year -= 1;
  } else if (calView.month > 11) {
    calView.month = 0;
    calView.year += 1;
  }
  const root = document.querySelector('[data-cal-root]');
  if (!root) return;
  const ac = ctx.settings.account || {};
  root.innerHTML = calendarInnerHtml(calView.year, calView.month, ac.dob, ctx.t, ctx.settings.locale);
}

/** 自定义下拉（语言选择），选项点击后由视图委托写 account.language。 */
function languageSelectHtml(t, value) {
  const selected = ACCOUNT_LANGUAGES.find((l) => l.value === value) ?? null;
  const options = ACCOUNT_LANGUAGES.map((l) => {
    const active = l.value === value;
    return (
      `<button type="button" role="option" aria-selected="${active}" data-select-option data-setting="account.language" data-value="${l.value}" class="${dropdownItemClass(active ? ' bg-accent text-accent-foreground' : '')}">` +
      `<span class="flex-1 text-left">${escHtml(l.label)}</span>` +
      (active
        ? '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="size-4"><path d="M20 6 9 17l-5-5"></path></svg>'
        : '') +
      '</button>'
    );
  }).join('');
  return (
    '<div class="relative" data-dropdown>' +
    '<button type="button" data-dropdown-trigger class="sp-select-trigger" aria-haspopup="listbox">' +
    `<span class="sp-select-label">${escHtml(selected ? selected.label : t('settings.account.language.selectPlaceholder'))}</span>` +
    '<svg class="sp-select-chevron" xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6"></path></svg>' +
    '</button>' +
    `<div role="listbox" data-dropdown-menu class="${dropdownContentClass('sp-select-menu min-w-48')}">` +
    options +
    '</div>' +
    '</div>'
  );
}

/** 自定义日期触发器 + 日历弹层（选日写 account.dob）。 */
function datePickerHtml(t, ac, locale) {
  initCalView(ac.dob);
  const shown = formatDob(ac.dob, locale);
  return (
    '<div class="relative" data-dropdown>' +
    '<button type="button" data-dropdown-trigger class="sp-select-trigger" aria-haspopup="dialog">' +
    `<span class="sp-select-label${shown ? '' : ' sp-select-placeholder'}">${escHtml(shown || t('settings.account.dob.placeholder'))}</span>` +
    '<svg class="sp-select-chevron" xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M8 2v4"></path><path d="M16 2v4"></path><rect width="18" height="18" x="3" y="4" rx="2"></rect><path d="M3 10h18"></path></svg>' +
    '</button>' +
    `<div data-dropdown-menu class="${dropdownContentClass('sp-cal-pop min-w-64')}">` +
    `<div data-cal-root data-year="${calView.year}" data-month="${calView.month}">` +
    calendarInnerHtml(calView.year, calView.month, ac.dob, t, locale) +
    '</div>' +
    '</div>' +
    '</div>'
  );
}

/** 账号页：名称 + 出生日期（自定义日历）+ 语言（自定义下拉）。 */
export function pageAccount(ctx) {
  const { t } = ctx;
  const ac = ctx.settings.account || {};
  const body =
    '<form class="sp-form">' +
    '<div class="sp-field">' +
    `<label class="sp-label">${escHtml(t('settings.account.name.label'))}</label>` +
    `<input class="sp-input" type="text" data-setting="account.name" value="${escAttr(ac.name)}" placeholder="${escHtml(t('settings.account.name.placeholder'))}" />` +
    `<p class="sp-field-desc">${escHtml(t('settings.account.name.description'))}</p>` +
    '</div>' +
    '<div class="sp-field">' +
    `<label class="sp-label">${escHtml(t('settings.account.dob.label'))}</label>` +
    datePickerHtml(t, ac, ctx.settings.locale) +
    `<p class="sp-field-desc">${escHtml(t('settings.account.dob.description'))}</p>` +
    '</div>' +
    '<div class="sp-field">' +
    `<label class="sp-label">${escHtml(t('settings.account.language.label'))}</label>` +
    languageSelectHtml(t, ac.language) +
    `<p class="sp-field-desc">${escHtml(t('settings.account.language.description'))}</p>` +
    '</div>' +
    `<button type="button" class="${buttonClass('default')}">${escHtml(t('settings.account.submit'))}</button>` +
    '</form>';
  return contentSection(t, 'settings.account.title', 'settings.account.description', body);
}
