/**
 * shared/components/composed/toast —— 全局轻提示（替代 window.alert，AGENTS.md 红线 8）。
 *
 * 单一实现收敛：toast 的唯一实现是 shared/utils/ui.js 的 `toast(message, type)`
 * （移植自参考项目 js/core/ui.js，shadcn sonner 风格）。本文件保留
 * `.show({ title, description, variant })` 对象式 API 作为兼容层，
 * 内部委托 ui.toast()，避免 notes/chat 等旧模块出现两套 toast 并存。
 *
 * 用法：toast.show({ title, description, variant: 'success'|'error'|'info'|'warning' });
 */
import { toast as uiToast } from '../../utils/ui.js';

export const toast = {
  show({ title = '', description = '', variant = 'info' } = {}) {
    const message = [String(title), description ? String(description) : ''].filter(Boolean).join(' · ');
    return uiToast(message, variant === 'error' ? 'error' : 'default');
  },
};
