/**
 * core/settings/service —— 设置服务（移植自 html-template app.js 的设置内核部分）。
 *
 * 持有当前设置对象，提供统一更新入口：
 * - updateSettings(patch)：合并 → 配置文件快照同步 → apply/persist → 服务端防抖写回；
 * - 主题/外观变更广播 'app:themechange'（供图表等模块重建配色）；
 * - 工作空间 / 配置文件的切换、增删改编排。
 *
 * 状态变化通知：onChange 回调（shell 订阅后决定重建侧边栏/顶栏/设置面板/内容区）。
 */

import {
  applySettings, persistSettings, resetAllSettings, readSettings,
} from './index.js';
import {
  defaultProfiles, findProfile, profileApply, profileCapture,
} from './profiles.js';
import { normalizeWorkspace, uniqueWorkspaceId, slugify } from './workspaces.js';

/** 配置文件域：命中这些键时把当前设置同步进激活配置文件的快照（改动即保存）。 */
const PROFILE_DOMAIN_KEYS = [
  'theme', 'appearance', 'notifications', 'sidebarOpen', 'sidebarVariant',
  'sidebarCollapsible', 'sidebarWidth', 'hiddenNav',
];

/**
 * @param {{ api: object; logger: object; sync: object; onChange?: (opts: { full?: boolean }) => void; onLocaleChange?: (locale: string) => Promise<void> }} opts
 *   sync 为 createSettingsSync 的返回值（服务端同步能力）。
 *   onLocaleChange 由 main.js 注入：先加载新语言的核心+模块文案，再 i18n.setLocale 广播
 *   i18n:locale-changed（shell 订阅后整树重建），保证重渲染时 t() 已拿到新语言词典。
 */
export function createSettingsService({ api, logger, sync, onChange, onLocaleChange }) {
  let settings = readSettings();
  applySettings(settings);

  /** 判断 patch 是否触及某类设置（避免每次击键都重建整棵侧边栏/顶栏）。 */
  function patchTouches(patch, keys) {
    return keys.some((k) => Object.prototype.hasOwnProperty.call(patch, k));
  }

  /** 把当前设置写回激活配置文件的快照（值未变化则跳过，避免无谓写存储）。 */
  function syncActiveProfileSnapshot() {
    const list = settings.profiles || [];
    const idx = list.findIndex((p) => p.id === settings.activeProfile);
    if (idx === -1) return;
    const snap = profileCapture(settings);
    if (JSON.stringify(list[idx].snapshot) === JSON.stringify(snap)) return;
    const next = list.slice();
    next[idx] = { ...list[idx], snapshot: snap };
    settings = { ...settings, profiles: next };
  }

  /** 更新设置：合并 → 配置文件快照 → apply/persist → 服务端同步 → 通知。 */
  function updateSettings(patch, opts = {}) {
    settings = { ...settings, ...patch };
    if (patchTouches(patch, PROFILE_DOMAIN_KEYS)) syncActiveProfileSnapshot();
    applySettings(settings);
    persistSettings(settings);
    sync.pushSettingsToServer();
    if (typeof document !== 'undefined') {
      // 主题/外观变化后通知模块重建图表配色（如 dashboard 的 Chart.js）
      if (patchTouches(patch, ['theme', 'appearance'])) {
        document.dispatchEvent(new CustomEvent('app:themechange'));
      }
    }
    // keys 透传给 shell 的 onSettingsChanged，驱动局部重建（侧边栏/顶栏/设置面板）
    if (!opts.noRerender) {
      onChange?.({ full: false, keys: Object.keys(patch) });
      // 广播给内容区视图（如 Settings 子页）：外观/主题/侧边栏/通知等控件由 shell 或
      // 模块委托处理后，设置页据此重渲染当前页（输入事件走 noRerender，不触发）。
      if (typeof document !== 'undefined') {
        document.dispatchEvent(new CustomEvent('app:settingschanged', { detail: { keys: Object.keys(patch) } }));
      }
    }
  }

  /** 写设置字段（路径如 profile.email / account.dob / notifications.mobile），自定义控件也可复用。 */
  function applySettingValue(setting, value, noRerender) {
    const parts = String(setting || '').split('.');
    if (parts.length < 2) return;
    const domain = parts[0];
    if (domain !== 'profile' && domain !== 'account' && domain !== 'notifications') return;
    const fields = parts.slice(1);
    const current = { ...settings[domain] };
    let target = current;
    for (let i = 0; i < fields.length - 1; i += 1) {
      const seg = fields[i];
      if (!target[seg] || typeof target[seg] !== 'object') target[seg] = {};
      target = target[seg];
    }
    target[fields[fields.length - 1]] = value;
    updateSettings({ [domain]: current }, noRerender ? { noRerender: true } : undefined);
  }

  function setTheme(theme) {
    updateSettings({ theme });
  }

  function setLocale(locale) {
    settings = { ...settings, locale };
    applySettings(settings);
    persistSettings(settings);
    if (onLocaleChange) {
      // 先加载新语言文案再广播，避免重渲染读到旧词典（顺序见 onLocaleChange 注释）
      void onLocaleChange(locale);
    } else {
      if (typeof document !== 'undefined') document.documentElement.lang = locale;
      onChange?.({ full: true });
    }
  }

  function setAppearance(patch) {
    updateSettings({ appearance: { ...settings.appearance, ...patch } });
  }

  function setSidebarVariant(v) {
    updateSettings({ sidebarVariant: v });
  }

  function setSidebarCollapsible(c) {
    updateSettings({ sidebarCollapsible: c });
  }

  function setSidebarWidth(w) {
    const clamped = Math.min(480, Math.max(160, Math.round(w)));
    updateSettings({ sidebarWidth: clamped }, { noRerender: true });
  }

  function setLayout(v) {
    if (v === 'default') setSidebarOpen(true);
    else {
      setSidebarOpen(false);
      setSidebarCollapsible(v === 'icon' ? 'icon' : 'offcanvas');
    }
  }

  /** 重置外观（主题/布局/外观），与 mpages Settings → Appearance 一致，不清除语言与宽度。 */
  function resetAppearance() {
    updateSettings({
      theme: 'system',
      appearance: { style: 'nova', baseColor: 'zinc', chartColor: 'zinc', radius: 'default', bodyFont: 'inter', headingFont: 'manrope', menuColor: 'default', menuAppearance: 'solid' },
      sidebarVariant: 'inset',
      sidebarCollapsible: 'icon',
    });
    setSidebarOpen(true);
  }

  // 折叠/展开需要重建侧边栏（data-state/data-collapsible 在 markup 根节点上），不能 noRerender
  function setSidebarOpen(open) {
    updateSettings({ sidebarOpen: !!open });
  }

  /** 重置全部设置（恢复出厂）并写回服务端。 */
  function resetSettings() {
    settings = resetAllSettings();
    applySettings(settings);
    if (typeof document !== 'undefined') document.documentElement.lang = settings.locale;
    sync.pushSettingsToServer();
    onChange?.({ full: true });
  }

  /* ---------- 配置文件（VSCode 风格） ---------- */

  /** 切换配置文件：先把当前设置存进当前激活配置的快照，再应用目标快照。 */
  function switchProfile(id) {
    const list = (settings.profiles || []).slice();
    const target = list.find((p) => p.id === id);
    if (!target || id === settings.activeProfile) return;
    for (let j = 0; j < list.length; j += 1) {
      if (list[j].id === settings.activeProfile) {
        list[j] = { ...list[j], snapshot: profileCapture(settings) };
      }
    }
    settings = profileApply({ ...settings, profiles: list }, target.snapshot);
    settings.activeProfile = target.id;
    applySettings(settings);
    persistSettings(settings);
    sync.pushSettingsToServer();
    onChange?.({ full: true });
  }

  /** 新建（基于当前设置快照并激活）或重命名当前配置文件；返回是否成功。 */
  function saveProfile(name, isEdit) {
    name = String(name == null ? '' : name).trim();
    if (!name) return false;
    const list = (settings.profiles || []).slice();
    if (isEdit) {
      let found = false;
      const next = list.map((p) => {
        if (p.id === settings.activeProfile) {
          found = true;
          return { ...p, name, nameKey: '' };
        }
        return p;
      });
      if (!found) return false;
      settings = { ...settings, profiles: next };
    } else {
      let id = `p-${Date.now().toString(36)}`;
      while (list.some((p) => p.id === id)) id = `p-${Date.now().toString(36)}`;
      list.push({ id, name, nameKey: '', snapshot: profileCapture(settings) });
      settings = { ...settings, profiles: list, activeProfile: id };
    }
    applySettings(settings);
    persistSettings(settings);
    sync.pushSettingsToServer();
    onChange?.({ full: true });
    return true;
  }

  /** 删除配置文件：至少保留一个；删除激活配置时切换到剩余第一个。 */
  function deleteProfile(id) {
    const list = (settings.profiles || []).filter((p) => p.id !== id);
    if (!list.length) return;
    const wasActive = settings.activeProfile === id;
    settings = { ...settings, profiles: list, activeProfile: wasActive ? list[0].id : settings.activeProfile };
    if (wasActive) {
      settings = profileApply(settings, list[0].snapshot);
      settings.activeProfile = list[0].id;
    }
    applySettings(settings);
    persistSettings(settings);
    sync.pushSettingsToServer();
    onChange?.({ full: true });
  }

  return {
    getSettings: () => settings,
    updateSettings,
    applySettingValue,
    setTheme,
    setLocale,
    setAppearance,
    setSidebarVariant,
    setSidebarCollapsible,
    setSidebarWidth,
    setLayout,
    resetAppearance,
    setSidebarOpen,
    resetSettings,
    switchProfile,
    saveProfile,
    deleteProfile,
    defaultProfiles,
    findProfile,
    normalizeWorkspace,
    uniqueWorkspaceId,
    slugify,
  };
}
