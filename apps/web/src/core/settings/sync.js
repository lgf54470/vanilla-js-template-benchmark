/**
 * core/settings/sync —— 设置与数据库 app_settings 的双向同步（移植自 html-template app.js）。
 *
 * - 本地任何修改（外观/显示/工作空间/配置文件等）防抖 400ms 写回服务端（批量 PUT）；
 * - 登录后从服务端拉取设置（服务端为准），本地 localStorage 仅做首屏乐观展示；
 * - 工作空间隔离：注册表（workspaces / activeWorkspace）写 global 作用域，
 *   其余设置按工作空间分片，切换时旧数据先落库、再加载目标工作空间。
 */

import { FONTS, K, RADII } from './defaults.js';
import { readSettings, applySettings, persistSettings, resetAllSettings } from './index.js';
import { defaultProfiles, findProfile, profileApply, profileCapture } from './profiles.js';
import { findWorkspace, normalizeWorkspace, uniqueWorkspaceId, slugify } from './workspaces.js';

/** 配置文件域：命中这些键时把当前设置同步进激活配置文件的快照（VSCode 行为：改动即保存）。 */
const PROFILE_DOMAIN_KEYS = [
  'theme', 'appearance', 'notifications', 'sidebarOpen', 'sidebarVariant',
  'sidebarCollapsible', 'sidebarWidth', 'hiddenNav',
];

/** 服务端可覆盖的设置子集（排除 locale 等仅本地字段），用于变化检测。 */
function serverSettingsSnapshot(s) {
  return JSON.stringify({
    theme: s.theme,
    appearance: s.appearance,
    sidebarOpen: s.sidebarOpen,
    sidebarVariant: s.sidebarVariant,
    sidebarCollapsible: s.sidebarCollapsible,
    sidebarWidth: s.sidebarWidth,
    hiddenNav: s.hiddenNav,
    profile: s.profile,
    account: s.account,
    notifications: s.notifications,
    workspaces: s.workspaces,
    activeWorkspace: s.activeWorkspace,
    profiles: s.profiles,
    activeProfile: s.activeProfile,
  });
}

/** 本地设置 → 数据库 KV（键遵循 <domain>:<name> 命名规范）。 */
export function serverSettingsPayload(s) {
  const a = s.appearance;
  return {
    'settings:appearance': JSON.stringify({
      theme: s.theme,
      style: a.style,
      baseColor: a.baseColor,
      chartColor: a.chartColor,
      radius: a.radius,
      bodyFont: a.bodyFont,
      headingFont: a.headingFont,
      menuColor: a.menuColor,
      menuAppearance: a.menuAppearance,
    }),
    'settings:display': JSON.stringify({
      sidebarOpen: !!s.sidebarOpen,
      sidebarVariant: s.sidebarVariant,
      sidebarCollapsible: s.sidebarCollapsible,
      sidebarWidth: s.sidebarWidth,
      hiddenNav: s.hiddenNav || [],
    }),
    'settings:profile': JSON.stringify(s.profile || {}),
    'settings:account': JSON.stringify(s.account || {}),
    'settings:notifications': JSON.stringify(s.notifications || {}),
    'settings:workspaces': JSON.stringify(s.workspaces || []),
    'settings:activeWorkspace': String(s.activeWorkspace || ''),
    'settings:profiles': JSON.stringify(s.profiles || []),
    'settings:activeProfile': String(s.activeProfile || ''),
  };
}

/** 全局键：工作空间注册表 + 当前指针（唯一跨工作空间共享的服务端设置）。 */
function globalSettingsPayload(s) {
  return {
    'settings:workspaces': JSON.stringify(s.workspaces || []),
    'settings:activeWorkspace': String(s.activeWorkspace || ''),
  };
}

/** 数据库值 → 本地存储键（白名单校验由 readSettings 兜底），返回合并后的设置对象。 */
function mergeServerSettings(raw) {
  if (!raw || typeof raw !== 'object') return null;
  let appearance = null;
  let display = null;
  try {
    appearance = JSON.parse(raw['settings:appearance'] || 'null');
  } catch {
    appearance = null;
  }
  try {
    display = JSON.parse(raw['settings:display'] || 'null');
  } catch {
    display = null;
  }
  const set = (key, value) => {
    try {
      window.localStorage.setItem(K(key), value);
    } catch {
      /* ignore */
    }
  };
  if (appearance && typeof appearance === 'object') {
    if (appearance.theme) set('theme', String(appearance.theme));
    if (appearance.style) set('style', String(appearance.style));
    if (appearance.baseColor) set('base', String(appearance.baseColor));
    if (appearance.chartColor) set('chart', String(appearance.chartColor));
    if (appearance.radius) {
      const r = RADII.find((x) => x.value === appearance.radius);
      if (r) set('radius', r.px);
    }
    if (appearance.bodyFont) {
      const bf = FONTS.find((x) => x.value === appearance.bodyFont);
      if (bf) set('font', bf.stack);
    }
    if (appearance.headingFont) {
      const hf = FONTS.find((x) => x.value === appearance.headingFont);
      if (hf) set('heading-font', hf.stack);
    }
    if (appearance.menuColor) set('menu-color', String(appearance.menuColor));
    if (appearance.menuAppearance) set('menu-appearance', String(appearance.menuAppearance));
  }
  if (display && typeof display === 'object') {
    if (display.sidebarOpen != null) set('sidebar-open', String(!!display.sidebarOpen));
    if (display.sidebarVariant) set('sidebar-variant', String(display.sidebarVariant));
    if (display.sidebarCollapsible) set('sidebar-collapsible', String(display.sidebarCollapsible));
    if (display.sidebarWidth != null) set('sidebar-width', String(display.sidebarWidth));
    if (Array.isArray(display.hiddenNav)) set('hidden-nav', JSON.stringify(display.hiddenNav));
  }
  for (const domain of ['profile', 'account', 'notifications']) {
    const rawKey = `settings:${domain}`;
    if (typeof raw[rawKey] !== 'string' || !raw[rawKey]) continue;
    try {
      JSON.parse(raw[rawKey]);
      set(domain, raw[rawKey]);
    } catch {
      /* 脏数据忽略，保持本地值 */
    }
  }
  if (typeof raw['settings:workspaces'] === 'string' && raw['settings:workspaces']) {
    try {
      const ws = JSON.parse(raw['settings:workspaces']);
      if (Array.isArray(ws) && ws.length) set('workspaces', JSON.stringify(ws));
    } catch {
      /* 脏数据忽略，保持本地值 */
    }
  }
  if (typeof raw['settings:activeWorkspace'] === 'string' && raw['settings:activeWorkspace']) {
    set('active-workspace', raw['settings:activeWorkspace']);
  }
  if (typeof raw['settings:profiles'] === 'string' && raw['settings:profiles']) {
    try {
      const ps = JSON.parse(raw['settings:profiles']);
      if (Array.isArray(ps) && ps.length) set('profiles', JSON.stringify(ps));
    } catch {
      /* 脏数据忽略，保持本地值 */
    }
  }
  if (typeof raw['settings:activeProfile'] === 'string' && raw['settings:activeProfile']) {
    set('active-profile', raw['settings:activeProfile']);
  }
  return readSettings();
}

/**
 * 创建设置同步器。
 * @param {{ api: object; logger: object; getSettings: () => object; setSettings: (s: object) => void; onSettingsApplied?: () => void }} opts
 */
export function createSettingsSync({ api, logger, getSettings, setSettings }) {
  let serverSyncTimer = null;

  function isAuthed() {
    return Boolean(api && api.getSession && api.getSession());
  }

  /** 写入数据库（防抖：拖拽调宽等高频调用只合并一次）。 */
  function pushSettingsToServer() {
    if (!isAuthed()) return; // 未登录仅本地
    if (serverSyncTimer) clearTimeout(serverSyncTimer);
    serverSyncTimer = setTimeout(() => {
      serverSyncTimer = null;
      const s = getSettings();
      api.put('/api/settings', { settings: serverSettingsPayload(s) }).catch((e) => {
        if (e && e.status !== 401) logger.warn('settings sync to server failed', { message: e.message });
      });
    }, 400);
  }

  /** 只写全局注册表，不携带任何工作空间数据，避免切换时污染新工作空间。 */
  function pushGlobalSettingsToServer() {
    if (!isAuthed()) return;
    api.put('/api/settings', { settings: globalSettingsPayload(getSettings()) }).catch((e) => {
      if (e && e.status !== 401) logger.warn('global workspace settings sync failed', { message: e.message });
    });
  }

  /** 立即把当前（旧）工作空间数据落库（跳过防抖），确保切换前不丢改动、不串库。 */
  function flushSettingsSync() {
    if (serverSyncTimer) {
      clearTimeout(serverSyncTimer);
      serverSyncTimer = null;
    }
    if (!isAuthed()) return;
    api.put('/api/settings', { settings: serverSettingsPayload(getSettings()) }).catch((e) => {
      if (e && e.status !== 401) logger.warn('workspace settings flush failed', { message: e.message });
    });
  }

  /** 重置工作空间字段为默认，保留注册表 / 当前指针 / 本地语言。 */
  function applyWorkspaceSwitch(registry, id, locale) {
    const fresh = resetAllSettings();
    fresh.workspaces = registry;
    fresh.activeWorkspace = id;
    fresh.locale = locale;
    setSettings(fresh);
    applySettings(fresh);
    persistSettings(fresh);
  }

  /** 从服务端加载目标工作空间数据并渲染（空工作空间回退默认）。 */
  async function loadWorkspaceSettings(id, onDone) {
    try {
      const raw = await api.get(`/api/settings?workspace=${encodeURIComponent(id)}`);
      const merged = mergeServerSettings(raw);
      const s = merged || getSettings();
      if (!merged) s.activeWorkspace = id;
      setSettings(s);
      applySettings(s);
      document.documentElement.lang = s.locale;
      onDone?.();
    } catch (e) {
      if (e && e.status !== 401) logger.warn('load workspace settings failed', { message: e.message });
      onDone?.();
    }
  }

  /** 登录后从数据库拉取设置并应用（服务端为准；失败时静默回退本地）。 */
  async function syncFromServer(onDone) {
    if (!isAuthed()) return onDone?.();
    try {
      const raw = await api.get('/api/settings');
      const merged = mergeServerSettings(raw);
      if (merged && serverSettingsSnapshot(getSettings()) !== serverSettingsSnapshot(merged)) {
        setSettings(merged);
        applySettings(merged);
        document.documentElement.lang = merged.locale;
        onDone?.();
        return;
      }
      onDone?.();
    } catch (e) {
      if (e && e.status !== 401) logger.warn('sync settings from server failed', { message: e.message });
      onDone?.();
    }
  }

  /** 切换工作空间：旧数据落库 → 重置 → 写全局指针 → 加载新数据。 */
  function switchWorkspace(id, onDone) {
    const s = getSettings();
    if (!id || id === s.activeWorkspace) return onDone?.();
    flushSettingsSync();
    applyWorkspaceSwitch(s.workspaces, id, s.locale);
    pushGlobalSettingsToServer();
    void loadWorkspaceSettings(id, onDone);
  }

  /** 新增 / 编辑工作空间。isEdit=false 时切入新空间；true 时仅更新注册表（标识不变）。 */
  function saveWorkspace(ws, isEdit, onDone) {
    if (!ws || !ws.names || !ws.names.en) return false;
    const s = getSettings();
    const list = (s.workspaces || []).slice();
    const entry = normalizeWorkspace(ws);
    if (isEdit) {
      if (!entry.id) return false;
      let found = false;
      const next = list.map((w) => {
        if (w.id === entry.id) {
          found = true;
          return entry;
        }
        return w;
      });
      if (!found) return false;
      setSettings({ ...s, workspaces: next });
      persistSettings(getSettings());
      pushGlobalSettingsToServer();
      onDone?.();
      return true;
    }
    entry.id = entry.id || uniqueWorkspaceId(`ws-${slugify(ws.names.en)}`, list, '');
    if (!entry.id) return false;
    flushSettingsSync();
    applyWorkspaceSwitch(list.concat([entry]), entry.id, s.locale);
    pushGlobalSettingsToServer();
    void loadWorkspaceSettings(entry.id, onDone);
    return true;
  }

  /** 删除工作空间前，后台清理该工作空间在 app_settings 中的全部数据行。 */
  function purgeWorkspaceData(id) {
    if (!isAuthed()) return;
    api.get(`/api/settings?workspace=${encodeURIComponent(id)}`)
      .then((raw) => {
        const keys = Object.keys(raw || {}).filter((k) => k !== 'settings:workspaces'
          && k !== 'settings:activeWorkspace' && !k.startsWith('settings:auth:'));
        if (!keys.length) return null;
        return api.del(`/api/settings?workspace=${encodeURIComponent(id)}`, { keys });
      })
      .catch((e) => {
        if (e && e.status !== 401) logger.warn('purge workspace data failed', { message: e.message });
      });
  }

  /** 删除工作空间：更新注册表与当前指针，至少保留一个工作空间。 */
  function deleteWorkspace(id, onDone) {
    const s = getSettings();
    const list = (s.workspaces || []).filter((w) => w.id !== id);
    if (!list.length) return false;
    const wasActive = s.activeWorkspace === id;
    const nextActive = wasActive ? list[0].id : s.activeWorkspace;
    flushSettingsSync();
    purgeWorkspaceData(id);
    if (wasActive) {
      applyWorkspaceSwitch(list, nextActive, s.locale);
      pushGlobalSettingsToServer();
      void loadWorkspaceSettings(nextActive, onDone);
      return true;
    }
    setSettings({ ...getSettings(), workspaces: list });
    persistSettings(getSettings());
    pushGlobalSettingsToServer();
    onDone?.();
    return true;
  }

  return {
    serverSettingsPayload: (s) => serverSettingsPayload(s),
    pushSettingsToServer,
    pushGlobalSettingsToServer,
    flushSettingsSync,
    syncFromServer,
    switchWorkspace,
    saveWorkspace,
    deleteWorkspace,
    isAuthed,
  };
}

export { findProfile, profileApply, profileCapture, defaultProfiles, findWorkspace };
