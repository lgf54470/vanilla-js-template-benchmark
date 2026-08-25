/**
 * settings-view：显示（语言/主题）、个人资料（名称）。
 *
 * - 语言/主题修改即时生效（服务端为准，写穿透后应用本地）；
 * - 网关密码修改已移除：密码哈希仅来自环境变量 AUTH_PASSWORD_HASH，不入库。
 */

import { BaseComponent, defineComponent } from '../../../../core/component/index.js';
import { h } from '../../../../shared/utils/dom.js';
import { toast } from '../../../../shared/components/composed/toast.js';

const LOCALES = [
  { value: 'zh-CN', label: '简体中文' },
  { value: 'zh-TW', label: '繁體中文' },
  { value: 'en', label: 'English' },
];

const THEMES = [
  { value: 'system', labelKey: 'theme.system' },
  { value: 'light', labelKey: 'theme.light' },
  { value: 'dark', labelKey: 'theme.dark' },
];

class SettingsView extends BaseComponent {
  connectedCallback() {
    super.connectedCallback();
    this.bindSlice(this.store, this.slice, (s) => ({
      all: s.all,
      loading: s.loading,
      error: s.error,
    }));
    this.load();
  }

  async load() {
    this.store.setSlice(this.slice, { loading: true, error: null });
    try {
      const all = await this.api.getAllSettings();
      this.store.setSlice(this.slice, { all, loading: false });
      this.render();
    } catch (err) {
      this.store.setSlice(this.slice, { loading: false, error: err.message });
      this.logger.error('settings load failed', err);
    }
  }

  /** 保存显示设置并即时生效。 */
  async saveDisplay() {
    const locale = this.querySelector('[name="setting-locale"]')?.value ?? this.i18n.locale;
    const theme = this.querySelector('input[name="setting-theme"]:checked')?.value ?? 'system';
    try {
      await this.api.setSetting('settings:display', { locale, theme });
      if (locale !== this.i18n.locale) await this.i18n.setLocale(locale);
      this.theme.setPref(theme);
      const { all } = this.store.getSlice(this.slice);
      this.store.setSlice(this.slice, {
        all: { ...all, 'settings:display': { value: { locale, theme }, isEncrypted: false } },
      });
      toast.show({ title: this.t('settings.saved'), variant: 'success' });
      this.render();
    } catch (err) {
      this.logger.error('settings display save failed', err);
      toast.show({ title: this.t('settings.saveFailed'), variant: 'error' });
    }
  }

  async saveProfile() {
    const name = this.querySelector('#profile-name')?.value?.trim() ?? '';
    try {
      await this.api.setSetting('settings:profile', { name });
      await this.ctx.refreshProfile?.();
      toast.show({ title: this.t('settings.saved'), variant: 'success' });
    } catch (err) {
      this.logger.error('settings profile save failed', err);
      toast.show({ title: this.t('settings.saveFailed'), variant: 'error' });
    }
  }

  render() {
    const t = this.t;
    const { all, loading, error } = this.store.getSlice(this.slice);
    const display = all?.['settings:display']?.value ?? {};
    const profile = all?.['settings:profile']?.value ?? {};

    this.replaceChildren(h('div', { class: 'settings-view' }, [
      h('div', { class: 'settings-view__header' }, [
        h('h2', {}, t('settings.view.title')),
        h('p', { class: 'text-muted text-sm' }, t('settings.view.subtitle')),
      ]),
      loading ? h('p', { class: 'text-muted' }, t('common.loading')) : null,
      error ? h('div', { class: 'settings-view__error' }, [
        h('span', {}, `${t('common.unknownError')}：${error}`),
        h('button', { class: 'fb-btn fb-btn--outline fb-btn--sm', type: 'button', onClick: () => this.load() }, t('common.retry')),
      ]) : null,
      !loading ? [
        // 显示
        h('fb-card', { title: t('settings.display.title') }, [
          h('div', { class: 'settings-form' }, [
            h('label', { class: 'settings-form__field' }, [
              h('span', { class: 'settings-form__label' }, t('settings.display.locale')),
              h('select', { class: 'fb-select__control', name: 'setting-locale' },
                LOCALES.map((l) => h('option', { value: l.value, selected: (display.locale ?? this.i18n.locale) === l.value }, l.label))),
            ]),
            h('div', { class: 'settings-form__field' }, [
              h('span', { class: 'settings-form__label' }, t('settings.display.theme')),
              h('div', { class: 'settings-form__radios' },
                THEMES.map((th) => h('label', { class: 'settings-form__radio' }, [
                  h('input', { type: 'radio', name: 'setting-theme', value: th.value, checked: (display.theme ?? 'system') === th.value }),
                  h('span', {}, t(th.labelKey)),
                ]))),
            ]),
            h('button', { class: 'fb-btn fb-btn--primary fb-btn--sm', type: 'button', onClick: () => this.saveDisplay() }, t('common.save')),
          ]),
        ]),
        // 个人资料
        h('fb-card', { title: t('settings.profile.title') }, [
          h('div', { class: 'settings-form' }, [
            h('label', { class: 'settings-form__field' }, [
              h('span', { class: 'settings-form__label' }, t('settings.profile.name')),
              h('input', {
                class: 'fb-input__control',
                id: 'profile-name',
                type: 'text',
                maxlength: '50',
                placeholder: t('settings.profile.namePlaceholder'),
                value: profile.name ?? '',
              }),
            ]),
            h('button', { class: 'fb-btn fb-btn--primary fb-btn--sm', type: 'button', onClick: () => this.saveProfile() }, t('common.save')),
          ]),
        ]),
        // 密码提示（仅显示说明，无修改表单）
        h('fb-card', { title: t('settings.security.title') }, [
          h('div', { class: 'settings-form' }, [
            h('p', { class: 'text-muted text-sm' }, t('settings.security.envOnlyHint')),
          ]),
        ]),
      ] : null,
    ]));
  }
}

defineComponent('settings-view', SettingsView);