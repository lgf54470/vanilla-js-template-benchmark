/**
 * settings 子页 — 个人资料（移植自 html-template settings/module.js pageProfile + avatarSection）。
 *
 * - 所有字段经 data-setting 实时同步数据库 settings:profile（change/input 事件委托见
 *   settings-view.js，输入逐键 noRerender 不抢焦点，失焦/选择后重渲染）；
 * - 头像选择器（首字母/图标/Emoji/上传图片）的交互由 avatar-picker.js 处理，
 *   此处只负责渲染（预览 + 类型标签 + 图标/Emoji 网格 + 上传按钮）。
 */
import { iconSvg } from '../../../../shared/icons/index.js';
import { avatarHtml, buttonClass, escAttr, escHtml } from '../../../../shared/utils/ui.js';
import { AVATAR_EMOJIS, AVATAR_ICONS, AVATAR_TYPES } from '../../../../core/settings/defaults.js';
import { sanitizeAvatar } from '../../../../core/settings/index.js';

/** 通用布局：标题 + 描述 + 分隔线 + 内容体。 */
export function contentSection(t, titleKey, descKey, body) {
  return (
    '<div class="sp-section">' +
    `<h3>${escHtml(t(titleKey))}</h3>` +
    `<p class="sp-section-desc">${escHtml(t(descKey))}</p>` +
    '<div class="sp-sep"></div>' +
    '<div class="sp-section-body"><div class="sp-section-inner">' +
    body +
    '</div></div>' +
    '</div>'
  );
}

/** 头像选择器（预览 + 类型标签 + 各类型选项；交互见 avatar-picker.js）。 */
export function avatarSection(t, p) {
  const avatar = sanitizeAvatar(p.avatar);
  const type = avatar.type;
  const tabs = AVATAR_TYPES.map(
    (tp) =>
      `<button type="button" data-avatar-type="${tp}" class="sp-avatar-tab${type === tp ? ' is-active' : ''}">${escHtml(t(`avatar.type.${tp}`))}</button>`
  ).join('');
  const iconGrid = AVATAR_ICONS.map(
    (name) =>
      `<button type="button" data-avatar-icon="${name}" class="sp-avatar-opt${type === 'icon' && avatar.value === name ? ' is-active' : ''}" data-tip="${name}">${iconSvg(name)}</button>`
  ).join('');
  const emojiGrid = AVATAR_EMOJIS.map(
    (em) =>
      `<button type="button" data-avatar-emoji="${em}" class="sp-avatar-opt${type === 'emoji' && avatar.value === em ? ' is-active' : ''}">${em}</button>`
  ).join('');
  const opt = (tp, inner) =>
    `<div data-avatar-opt="${tp}"${type === tp ? '' : ' style="display:none"'}">${inner}</div>`;
  return (
    '<div class="sp-field">' +
    `<label class="sp-label">${escHtml(t('avatar.title'))}</label>` +
    '<div class="sp-avatar-row">' +
    '<span class="shrink-0">' +
    avatarHtml(p, 'sp-avatar-lg', true) +
    '</span>' +
    '<div class="sp-avatar-col">' +
    '<div class="sp-avatar-tabs">' +
    tabs +
    '</div>' +
    opt('initial', `<p class="sp-field-desc">${escHtml(t('avatar.initialDesc'))}</p>`) +
    opt('icon', `<p class="sp-field-desc">${escHtml(t('avatar.iconDesc'))}</p><div class="sp-avatar-grid">${iconGrid}</div>`) +
    opt('emoji', `<p class="sp-field-desc">${escHtml(t('avatar.emojiDesc'))}</p><div class="sp-avatar-grid">${emojiGrid}</div>`) +
    opt(
      'image',
      `<p class="sp-field-desc">${escHtml(t('avatar.imageDesc'))}</p>` +
        '<div class="sp-avatar-upload">' +
        '<input type="file" data-avatar-file accept="image/*" style="display:none" />' +
        `<button type="button" data-avatar-upload class="${buttonClass('outline', 'sm')}">` +
        iconSvg('image-plus', { class: 'size-4' }) +
        `${escHtml(t('avatar.upload'))}</button>` +
        '</div>' +
        '<p class="sp-avatar-error" data-avatar-error></p>'
    ) +
    '</div>' +
    '</div>' +
    '</div>'
  );
}

/** 个人资料页：头像 + 用户名/邮箱/简介/链接（实时同步，按钮为静态展示）。 */
export function pageProfile(ctx) {
  const { t } = ctx;
  const p = ctx.settings.profile || {};
  const links = Array.isArray(p.links) && p.links.length ? p.links : ['', ''];
  const body =
    '<form class="sp-form">' +
    avatarSection(t, p) +
    '<div class="sp-field">' +
    `<label class="sp-label">${escHtml(t('settings.profile.username.label'))}</label>` +
    `<input class="sp-input" type="text" data-setting="profile.username" value="${escAttr(p.username)}" placeholder="${escHtml(t('settings.profile.username.placeholder'))}" />` +
    `<p class="sp-field-desc">${escHtml(t('settings.profile.username.description'))}</p>` +
    '</div>' +
    '<div class="sp-field">' +
    `<label class="sp-label">${escHtml(t('settings.profile.email.label'))}</label>` +
    `<input class="sp-input" type="email" data-setting="profile.email" value="${escAttr(p.email)}" placeholder="${escHtml(t('settings.profile.email.placeholder'))}" />` +
    `<p class="sp-field-desc">${escHtml(t('settings.profile.email.descriptionBefore'))} <a href="#/settings" data-link="/settings">${escHtml(t('settings.profile.email.emailSettings'))}</a>.</p>` +
    '</div>' +
    '<div class="sp-field">' +
    `<label class="sp-label">${escHtml(t('settings.profile.bio.label'))}</label>` +
    `<textarea class="sp-textarea" data-setting="profile.bio" placeholder="${escHtml(t('settings.profile.bio.placeholder'))}">${escHtml(p.bio || '')}</textarea>` +
    `<p class="sp-field-desc">${escHtml(t('settings.profile.bio.descriptionBefore'))} <span>${escHtml(t('settings.profile.bio.mention'))}</span> ${escHtml(t('settings.profile.bio.descriptionAfter'))}</p>` +
    '</div>' +
    '<div class="sp-field">' +
    `<label class="sp-label">${escHtml(t('settings.profile.urls.label'))}</label>` +
    `<p class="sp-field-desc">${escHtml(t('settings.profile.urls.description'))}</p>` +
    `<input class="sp-input" type="url" data-setting="profile.links.0" value="${escAttr(links[0])}" />` +
    `<input class="sp-input" type="url" data-setting="profile.links.1" value="${escAttr(links[1])}" />` +
    `<button type="button" class="${buttonClass('outline', 'sm')}">${escHtml(t('settings.profile.urls.add'))}</button>` +
    '</div>' +
    `<button type="button" class="${buttonClass('default')}">${escHtml(t('settings.profile.submit'))}</button>` +
    '</form>';
  return contentSection(t, 'settings.profile.title', 'settings.profile.description', body);
}
