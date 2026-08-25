/**
 * settings 头像选择器交互（移植自 html-template js/core/avatar.js）。
 *
 * - 类型标签（首字母/图标/Emoji/上传图片）切换、图标/Emoji 点选、上传文件处理；
 * - 上传图片与主流网站一致：自动居中裁方并压缩为 256×256 JPEG dataURL，
 *   原文件限制 200KB；结果经 sanitizeAvatar 校验后写 profile.avatar；
 * - 写入走 settingsService.applySettingValue → updateSettings 广播
 *   app:settingschanged，个人资料页据此重渲染（预览 + 激活态同步）。
 */

import { sanitizeAvatar } from '../../../../core/settings/index.js';

const MAX_UPLOAD_BYTES = 200 * 1024; // 200KB 上传大小限制
const AVATAR_SIZE = 256; // 裁切压缩后的边长（px）

/** 各类型当前值缓存（切换类型时保留已选值；image 存 dataURL）。 */
const VALUE_CACHE = { icon: 'user', emoji: '😀', image: '' };

export function setAvatarValue(view, type, value) {
  VALUE_CACHE[type] = value;
  // 与参考一致：写入前经 sanitizeAvatar 白名单校验（类型枚举 + 值长度上限）
  view.settingsService.applySettingValue('profile.avatar', sanitizeAvatar({ type, value }));
}

/** 切换类型标签：改用该类型的缓存值（首次使用默认值）。 */
function setType(view, type) {
  const settings = view.settingsService.getSettings();
  const cur = settings.profile?.avatar || {};
  const value = cur.type === type ? cur.value : VALUE_CACHE[type];
  setAvatarValue(view, type, value);
}

/** 处理上传文件：校验类型与 200KB 大小 → 居中裁方 → 压缩为 256×256 dataURL。 */
function processImage(file) {
  return new Promise((resolve, reject) => {
    if (!file) {
      reject(new Error('no_file'));
      return;
    }
    if (!/^image\//.test(file.type || '')) {
      reject(new Error('not_image'));
      return;
    }
    if (file.size > MAX_UPLOAD_BYTES) {
      reject(new Error('too_large'));
      return;
    }
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('read_failed'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('decode_failed'));
      img.onload = () => {
        try {
          const side = Math.min(img.width, img.height);
          const sx = Math.max(0, Math.round((img.width - side) / 2));
          const sy = Math.max(0, Math.round((img.height - side) / 2));
          const canvas = document.createElement('canvas');
          canvas.width = AVATAR_SIZE;
          canvas.height = AVATAR_SIZE;
          const ctx2d = canvas.getContext('2d');
          ctx2d.imageSmoothingEnabled = true;
          ctx2d.imageSmoothingQuality = 'high';
          ctx2d.drawImage(img, sx, sy, side, side, 0, 0, AVATAR_SIZE, AVATAR_SIZE);
          resolve(canvas.toDataURL('image/jpeg', 0.9));
        } catch {
          reject(new Error('encode_failed'));
        }
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

function handleFile(view, file) {
  const errEl = view.querySelector('[data-avatar-error]');
  const t = view.t;
  if (errEl) errEl.textContent = '';
  if (!file) return;
  processImage(file)
    .then((dataUrl) => {
      setAvatarValue(view, 'image', dataUrl);
    })
    .catch((err) => {
      const msg =
        err && err.message === 'too_large'
          ? t('avatar.sizeError')
          : err && err.message === 'not_image'
            ? t('avatar.typeError')
            : t('avatar.readError');
      if (errEl) errEl.textContent = msg;
    });
}

/**
 * 在设置视图上安装头像选择器交互（事件监听随组件卸载自动清理）。
 * @param {HTMLElement} view fb-settings-view 实例（需具备 settingsService/t/logger）
 */
export function installAvatarPicker(view) {
  view.on(view, 'click', (e) => {
    const target = e.target;
    if (!target || !target.closest) return;
    const tab = target.closest('[data-avatar-type]');
    if (tab) {
      setType(view, tab.getAttribute('data-avatar-type'));
      return;
    }
    const iconOpt = target.closest('[data-avatar-icon]');
    if (iconOpt) {
      setAvatarValue(view, 'icon', iconOpt.getAttribute('data-avatar-icon'));
      return;
    }
    const emojiOpt = target.closest('[data-avatar-emoji]');
    if (emojiOpt) {
      setAvatarValue(view, 'emoji', emojiOpt.getAttribute('data-avatar-emoji'));
      return;
    }
    if (target.closest('[data-avatar-upload]')) {
      const input = view.querySelector('[data-avatar-file]');
      if (input) input.click();
    }
  });
  view.on(view, 'change', (e) => {
    const el = e.target;
    if (el && el.hasAttribute && el.hasAttribute('data-avatar-file')) {
      handleFile(view, el.files && el.files[0]);
    }
  });
}
