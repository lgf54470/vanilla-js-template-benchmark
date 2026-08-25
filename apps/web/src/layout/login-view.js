/**
 * layout/login-view —— 登录页（移植自 html-template js/core/auth.js renderLogin）。
 *
 * - 居中登录卡片：锁图标 + 标题 + 描述 + 密码输入；
 * - 2×4 会话有效期网格（3/6/9/12/24 小时、7/14/30 天）+ 独立整行「下一次浏览器打开」；
 * - 令牌存储策略沿用 core/api-client：固定时长 → 本地存储，直到下次打开 → 会话存储；
 * - 样式来自 vendored 设计系统（.auth-* / .auth-expiry-*）。
 */

import { h } from '../shared/utils/dom.js';
import { iconSvg } from '../shared/icons/index.js';
import { escHtml } from '../shared/utils/ui.js';
import { AUTH_DURATIONS, UNTIL_BROWSER_CLOSE } from '../../../../packages/contracts/error-codes.js';

const BROWSER_EXPIRY = { id: UNTIL_BROWSER_CLOSE, labelKey: 'auth.expiry.browser' };

export function renderLoginView({ ctx }) {
  const t = ctx.i18n.t.bind(ctx.i18n);
  const { apiClient, logger } = ctx;
  let pendingExpiry = AUTH_DURATIONS[4].id; // 默认 24h（与参考项目一致）
  let busy = false;

  const passwordInput = h('input', {
    id: 'auth-password',
    type: 'password',
    class: 'auth-input',
    placeholder: t('auth.passwordPlaceholder'),
    'aria-label': t('auth.passwordLabel'),
    autocomplete: 'current-password',
  });

  const errorBox = h('p', { class: 'auth-error', role: 'alert' });

  function setError(message) {
    errorBox.textContent = message || '';
  }

  async function doLogin(expiry) {
    if (busy) return;
    const password = passwordInput.value;
    if (!password) {
      setError(t('auth.required'));
      return;
    }
    busy = true;
    loginBtn.disabled = true;
    try {
      await apiClient.login(password, expiry);
      // 登录成功后由 auth:logged-in 事件驱动壳层切换
    } catch (err) {
      busy = false;
      loginBtn.disabled = false;
      const msg = err && err.status
        ? err.message || t('auth.error')
        : t('auth.serverRequired');
      if (logger) logger.warn('login failed', { message: msg });
      setError(msg);
    }
  }

  function expiryItemMarkup(item, selected) {
    const cls = `auth-expiry-item${selected ? ' is-selected' : ''}`;
    return (
      `<button type="button" data-auth-expiry="${item.id}" class="${cls}">` +
      (selected ? `<span class="auth-expiry-check">${iconSvg('circle-check')}</span>` : '') +
      `<span>${escHtml(t(item.labelKey))}</span>` +
      '</button>'
    );
  }

  function selectExpiry(id) {
    pendingExpiry = id;
    root.querySelectorAll('[data-auth-expiry]').forEach((b) => {
      const sel = b.dataset.authExpiry === id;
      b.classList.toggle('is-selected', sel);
      b.setAttribute('aria-pressed', String(sel));
      const check = b.querySelector('.auth-expiry-check');
      if (check) check.remove();
      if (sel && !b.querySelector('.auth-expiry-check')) {
        const span = document.createElement('span');
        span.className = 'auth-expiry-check';
        span.innerHTML = iconSvg('circle-check');
        b.appendChild(span);
      }
    });
  }

  const grid = h('div', {
    class: 'auth-expiry-grid',
    innerHTML: AUTH_DURATIONS
      .map((it) => expiryItemMarkup(it, pendingExpiry === it.id))
      .join(''),
  });
  const browserRow = h('div', {
    class: 'auth-expiry-grid auth-expiry-grid-browser',
    innerHTML: expiryItemMarkup(BROWSER_EXPIRY, false),
  });

  const loginBtn = h('button', { type: 'submit', class: 'auth-submit', onClick: (e) => { e.preventDefault(); doLogin(pendingExpiry); } }, [
    h('span', { innerHTML: iconSvg('log-in', { class: 'size-4' }) }),
    h('span', {}, t('auth.login')),
  ]);

  const root = h('div', { class: 'auth-wrap' }, [
    h('div', { class: 'auth-card', dataset: { slot: 'card', size: 'default' } }, [
      h('div', { class: 'auth-card-head' }, [
        h('div', { class: 'auth-logo', innerHTML: iconSvg('lock', { class: 'size-6' }) }),
        h('h1', {}, t('auth.title')),
        h('p', {}, t('auth.description')),
      ]),
      h('form', {
        class: 'auth-form',
        autocomplete: 'off',
        onSubmit: (e) => { e.preventDefault(); doLogin(pendingExpiry); },
      }, [
        h('div', { class: 'auth-field' }, [
          h('label', { class: 'auth-label', htmlFor: 'auth-password' }, t('auth.passwordLabel')),
          passwordInput,
        ]),
        h('div', { class: 'auth-field' }, [
          h('span', { class: 'auth-label' }, t('auth.expiryLabel')),
          grid,
          browserRow,
        ]),
        errorBox,
        loginBtn,
      ]),
    ]),
    h('p', { class: 'auth-footer' }, t('auth.footer')),
  ]);

  // 网格点击（根节点未挂载前用事件委托到 root）
  root.addEventListener('click', (e) => {
    const exp = e.target.closest?.('[data-auth-expiry]');
    if (exp) selectExpiry(exp.dataset.authExpiry);
  });

  // 挂载后聚焦密码框
  setTimeout(() => {
    try {
      passwordInput.focus();
    } catch {
      /* ignore */
    }
  }, 0);

  return root;
}
