/**
 * theme-init.js —— 首屏主题防闪烁（FOUC）守护脚本（移植自 html-template index.html PREPAINT）。
 *
 * 渲染阻塞：同步读取 localStorage 缓存的偏好（键前缀 html-template-），
 * 在应用启动前应用主题 / 语言 / 外观 / 侧边栏属性，避免闪烁：
 *   - 语言：<html lang>（非法值回退 zh-CN）
 *   - 主题：.dark class + color-scheme（system 时跟随 prefers-color-scheme）
 *   - 外观：style-/base-/chart-/menu-color-/menu-appearance- 前缀 class
 *   - 圆角 / 字体：--radius / --font-sans-base / --font-heading-base CSS 变量
 *   - 侧边栏：data-sidebar-variant / data-sidebar-collapsible
 *   - 兼容旧模块：data-theme / data-theme-pref（--color-* 深色体系）
 * 服务端 app_settings 的校准在应用启动后执行（服务端为准，本地仅乐观展示）。
 */
(function () {
  try {
    function get(key) {
      try {
        return localStorage.getItem(key);
      } catch (e) {
        return null;
      }
    }
    var root = document.documentElement;
    // 语言
    var loc = get('html-template-locale');
    root.lang = loc === 'zh-CN' || loc === 'zh-TW' || loc === 'en' ? loc : 'zh-CN';
    // 主题（.dark class 驱动参考设计系统；data-theme 兼容旧模块）
    var stored = get('html-template-theme');
    var dark =
      stored === 'dark' ||
      (stored !== 'light' && matchMedia('(prefers-color-scheme: dark)').matches);
    root.classList.toggle('dark', dark);
    root.style.colorScheme = dark ? 'dark' : 'light';
    root.dataset.theme = dark ? 'dark' : 'light';
    root.dataset.themePref = stored === 'dark' || stored === 'light' ? stored : 'system';
    // 外观 class
    var ap = {
      style: 'nova',
      base: 'zinc',
      chart: 'zinc',
      'menu-color': 'default',
      'menu-appearance': 'solid',
    };
    Object.keys(ap).forEach(function (k) {
      var v = get('html-template-' + k);
      root.classList.add(k + '-' + (v || ap[k]));
    });
    // 圆角 / 字体
    var radius = get('html-template-radius');
    if (radius) root.style.setProperty('--radius', radius);
    var font = get('html-template-font');
    if (font) root.style.setProperty('--font-sans-base', font);
    var headingFont = get('html-template-heading-font');
    if (headingFont) root.style.setProperty('--font-heading-base', headingFont);
    // 侧边栏属性
    root.setAttribute(
      'data-sidebar-variant',
      get('html-template-sidebar-variant') || 'inset'
    );
    root.setAttribute(
      'data-sidebar-collapsible',
      get('html-template-sidebar-collapsible') || 'icon'
    );
  } catch (e) {
    /* 隐私模式等场景下 localStorage 不可用，静默使用默认浅色 */
    document.documentElement.dataset.theme = 'light';
  }
})();
