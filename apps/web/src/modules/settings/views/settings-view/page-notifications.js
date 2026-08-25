/**
 * settings 子页 — 通知（移植自 html-template settings/module.js pageNotifications）。
 *
 * 真实 input 隐藏、视觉用自定义控件（sp-radio-dot / sp-switch / sp-checkbox），
 * label 包裹点击切换；change 事件由 settings-view 委托写入 settings:notifications。
 */
import { buttonClass, escHtml } from '../../../../shared/utils/ui.js';
import { iconSvg } from '../../../../shared/icons/index.js';
import { contentSection } from './page-profile.js';

/** 胶囊开关行：视觉 span + 真实 checkbox（change 事件委托更新）。 */
function switchRow(t, labelKey, descKey, on, disabled, setting) {
  return (
    '<label class="sp-switch-row">' +
    '<div class="sp-switch-info">' +
    `<span class="sp-label">${escHtml(t(labelKey))}</span>` +
    `<p class="sp-field-desc">${escHtml(t(descKey))}</p>` +
    '</div>' +
    `<span role="switch" aria-checked="${on}" class="sp-switch${on ? ' is-on' : ''}${disabled ? ' is-disabled' : ''}"></span>` +
    `<input type="checkbox" class="sp-switch-input" data-setting="${setting}"${on ? ' checked' : ''}${disabled ? ' disabled' : ''} />` +
    '</label>'
  );
}

/** 通知页：通知方式单选 + 邮件通知开关 + 移动端复选框。 */
export function pageNotifications(ctx) {
  const { t } = ctx;
  const n = ctx.settings.notifications || {};
  const radioItem = (value, labelKey) =>
    '<label class="sp-radio">' +
    `<input type="radio" class="sp-radio-input" name="notify-type" data-setting="notifications.type" value="${value}"${n.type === value ? ' checked' : ''} />` +
    '<span class="sp-radio-dot" aria-hidden="true"></span>' +
    `<span class="sp-label">${escHtml(t(labelKey))}</span>` +
    '</label>';
  const body =
    '<form class="sp-form">' +
    '<div class="sp-field">' +
    `<label class="sp-label">${escHtml(t('settings.notifications.notifyLabel'))}</label>` +
    radioItem('all', 'settings.notifications.type.all') +
    radioItem('mentions', 'settings.notifications.type.mentions') +
    radioItem('none', 'settings.notifications.type.none') +
    '</div>' +
    '<div>' +
    `<h3 class="mb-4 text-lg font-medium" style="font-family:var(--font-heading-base,inherit)">${escHtml(t('settings.notifications.emailSection'))}</h3>` +
    '<div style="display:flex;flex-direction:column;gap:1rem">' +
    switchRow(t, 'settings.notifications.communication.label', 'settings.notifications.communication.description', !!n.communication, false, 'notifications.communication') +
    switchRow(t, 'settings.notifications.marketing.label', 'settings.notifications.marketing.description', !!n.marketing, false, 'notifications.marketing') +
    switchRow(t, 'settings.notifications.social.label', 'settings.notifications.social.description', !!n.social, false, 'notifications.social') +
    switchRow(t, 'settings.notifications.security.label', 'settings.notifications.security.description', true, true, 'notifications.security') +
    '</div></div>' +
    '<label class="sp-checkbox-row">' +
    `<input type="checkbox" class="sp-checkbox-input" data-setting="notifications.mobile"${n.mobile ? ' checked' : ''} />` +
    '<span class="sp-checkbox">' +
    iconSvg('check', { class: 'size-3' }) +
    '</span>' +
    '<div class="sp-switch-info" style="gap:0.25rem">' +
    `<span class="sp-label" style="line-height:1.5">${escHtml(t('settings.notifications.mobile.label'))}</span>` +
    `<p class="sp-field-desc">${escHtml(t('settings.notifications.mobile.descriptionBefore'))} <a href="#/settings" data-link="/settings">${escHtml(t('settings.notifications.mobile.mobileSettings'))}</a> ${escHtml(t('settings.notifications.mobile.descriptionAfter'))}</p>` +
    '</div></label>' +
    `<button type="button" class="${buttonClass('default')}">${escHtml(t('settings.notifications.submit'))}</button>` +
    '</form>';
  return contentSection(t, 'settings.notifications.title', 'settings.notifications.description', body);
}
