/**
 * settings-view：显示（语言/主题）、个人资料（用户名）。
 *
 * - 语言/主题经 core/settings 内核读写（setLocale/setTheme）：内核统一负责
 *   applySettings / persistSettings / 服务端防抖同步 / 事件广播，视图不再直接
 *   读写后端接口（此前直接写 settings:display 会把侧边栏设置覆盖回默认）；
 * - 个人资料写入 profile.username（与参考项目 Settings → Profile 字段一致，
 *   经 applySettingValue 走同一内核链路）；
 * - 网关密码修改已移除：密码哈希仅来自环境变量 AUTH_PASSWORD_HASH，不入库。
 */

import { BaseComponent, defineComponent } from '../../../../core/component/index.js';
import { h } from '../../../../shared/utils/dom.js';
import { toast } from '../../../../shared/utils/ui.js';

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
  /** 当前设置（内核持有，单一事实源）。 */
  get settings() {
    return this.settingsService.getSettings();
  }

  saveDisplay() {
    const t = this.t;
    const current = this.settings;
    const locale = this.querySelector('[name="setting-locale"]')?.value ?? current.locale;
    const theme = this.querySelector('input[name="setting-theme"]:checked')?.value ?? current.theme;
    try {
      if (locale !== current.locale) this.settingsService.setLocale(locale);
      if (theme !== current.theme) this.settingsService.setTheme(theme);
      toast(t('settings.saved'));
      this.render();
    } catch (err) {
      this.logger.error('settings display save failed', err);
      toast(t('settings.saveFailed'), 'error');
    }
  }

  saveProfile() {
    const t = this.t;
    const name = this.querySelector('#profile-name')?.value?.trim() ?? '';
    try {
      this.settingsService.applySettingValue('profile.username', name);
      this.ctx?.refreshProfile?.();
      toast(t('settings.saved'));
      this.render();
    } catch (err) {
      this.logger.error('settings profile save failed', err);
      toast(t('settings.saveFailed'), 'error');
    }
  }

  render() {
    const t = this.t;
    const s = this.settings;
    const locale = s.locale ?? this.i18n.locale;
    const theme = s.theme ?? 'system';
    const username = s.profile?.username ?? '';

    this.replaceChildren(h('div', { class: 'settings-view' }, [
      h('div', { class: 'settings-view__header' }, [
        h('h2', {}, t('settings.view.title')),
        h('p', { class: 'text-muted text-sm' }, t('settings.view.subtitle')),
      ]),
      // 显示
      h('fb-card', { title: t('settings.display.title') }, [
        h('div', { class: 'settings-form' }, [
          h('label', { class: 'settings-form__field' }, [
            h('span', { class: 'settings-form__label' }, t('settings.display.locale')),
            h('select', { class: 'fb-select__control', name: 'setting-locale' },
              LOCALES.map((l) => h('option', { value: l.value, selected: locale === l.value }, l.label))),
          ]),
          h('div', { class: 'settings-form__field' }, [
            h('span', { class: 'settings-form__label' }, t('settings.display.theme')),
            h('div', { class: 'settings-form__radios' },
              THEMES.map((th) => h('label', { class: 'settings-form__radio' }, [
                h('input', { type: 'radio', name: 'setting-theme', value: th.value, checked: theme === th.value }),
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
              value: username,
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
    ]));
  }
}

defineComponent('settings-view', SettingsView);
