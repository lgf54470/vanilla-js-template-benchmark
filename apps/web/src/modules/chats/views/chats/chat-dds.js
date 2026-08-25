/**
 * chat-dds —— 下拉 / 弹层控制（closeDds / toggleDd）。
 *
 * 移植自参考项目 module.js 的「下拉 / 弹层控制」节：右侧面板（滚动容器）内
 * 的菜单用 fixed 定位避免被 overflow 裁剪，其余保持绝对定位 + 向上弹出
 * （超出视口 60% 时上翻）。
 */

export function closeDds() {
  document.querySelectorAll('.chat-dd-menu.is-open').forEach((m) => {
    m.classList.remove('is-open');
    if (m.style.position === 'fixed') {
      m.style.position = '';
      m.style.left = '';
      m.style.top = '';
      m.style.bottom = '';
      m.style.width = '';
    }
  });
}
export function toggleDd(trigger) {
  const wrap = trigger.closest('.chat-dd');
  if (!wrap) return;
  const menu = wrap.querySelector('[data-chat-dd-menu]');
  if (!menu) return;
  const wasOpen = menu.classList.contains('is-open');
  closeDds();
  if (wasOpen) return;
  menu.classList.add('is-open');
  const rect = wrap.getBoundingClientRect();
  // 右侧面板(滚动容器)内的菜单用 fixed 定位,避免被 overflow 裁剪;
  // 其余(输入框等)保持绝对定位 + 向上弹出
  if (wrap.closest('.chat-right')) {
    const estH = Math.min(menu.scrollHeight || 320, 320);
    menu.style.position = 'fixed';
    menu.style.left = Math.max(8, Math.min(rect.left, window.innerWidth - 330)) + 'px';
    menu.style.width = Math.min(Math.max(rect.width, 240), 320) + 'px';
    menu.style.marginTop = '0';
    menu.style.marginBottom = '0';
    if (rect.bottom + estH > window.innerHeight - 8 && rect.top > estH) {
      menu.style.top = 'auto';
      menu.style.bottom = (window.innerHeight - rect.top + 4) + 'px';
    } else {
      menu.style.top = (rect.bottom + 4) + 'px';
      menu.style.bottom = 'auto';
    }
    return;
  }
  if (rect.bottom > window.innerHeight * 0.6) {
    menu.style.bottom = '100%';
    menu.style.top = 'auto';
    menu.style.marginBottom = '4px';
  } else {
    menu.style.top = '100%';
    menu.style.bottom = 'auto';
    menu.style.marginTop = '4px';
  }
}
