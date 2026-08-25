/**
 * docs 视图 —— 每页正文的纯 HTML 构建器 + 页面元信息（可单测，无 DOM 依赖）。
 *
 * 与参考项目 js/modules/docs/sub/*.js 一致：4 个子模块各自独立的正文结构
 * （section 段落 / 有序·无序列表 / 代码块），文案全部来自模块词典 t()。
 */

import { escHtml } from '../../../../shared/utils/ui.js';

/* ---------- 页面元信息：子模块 id → 英雄区图标 + i18n 命名空间 ----------
 * nsKey 为词典命名空间（仅 get-started 与子模块 id 不同：child id 用连字符
 * `get-started`，词典命名空间用驼峰 `getStarted`，其余一致）。
 */
export const PAGES = {
  introduction: { icon: 'book-open', nsKey: 'introduction' },
  'get-started': { icon: 'rocket', nsKey: 'getStarted' },
  tutorials: { icon: 'circle-check', nsKey: 'tutorials' },
  changelog: { icon: 'scroll-text', nsKey: 'changelog' },
};

export function isDocsPage(id) {
  return Object.prototype.hasOwnProperty.call(PAGES, id);
}

/** section：h2 标题 + 正文段。 */
function section(t, headKey, bodyKey) {
  return (
    '<div>' +
    '<h2 class="font-heading text-lg font-medium">' + escHtml(t(headKey)) + '</h2>' +
    '<p class="mt-2 text-sm text-muted-foreground">' + escHtml(t(bodyKey)) + '</p>' +
    '</div>'
  );
}

/** 无序列表（挂在某段之后，参考 introduction/changelog）。 */
function ul(t, keyPrefix, count) {
  let items = '';
  for (let i = 1; i <= count; i += 1) items += `<li>${escHtml(t(`${keyPrefix}.l${i}`))}</li>`;
  return `<ul class="mt-3 list-disc space-y-1 pl-5">${items}</ul>`;
}

/** 简介：架构（h2+p+ul）+ 零依赖 + 解耦。 */
export function introductionBody(t) {
  return (
    '<div>' +
    '<h2 class="font-heading text-lg font-medium">' + escHtml(t('docs.introduction.s1')) + '</h2>' +
    '<p class="mt-2 text-sm text-muted-foreground">' + escHtml(t('docs.introduction.s1p')) + '</p>' +
    ul(t, 'docs.introduction', 4) +
    '</div>' +
    section(t, 'docs.introduction.s2', 'docs.introduction.s2p') +
    section(t, 'docs.introduction.s3', 'docs.introduction.s3p')
  );
}

/** 快速开始：运行 + 三步新增模块 + 无需改动其它文件。 */
export function getStartedBody(t) {
  return (
    '<div>' +
    '<h2 class="font-heading text-lg font-medium">' + escHtml(t('docs.getStarted.s1')) + '</h2>' +
    '<p class="mt-2 text-sm text-muted-foreground">' + escHtml(t('docs.getStarted.s1p')) + '</p>' +
    '</div>' +
    '<div>' +
    '<h2 class="font-heading text-lg font-medium">' + escHtml(t('docs.getStarted.s2')) + '</h2>' +
    '<p class="mt-2 text-sm text-muted-foreground">' + escHtml(t('docs.getStarted.s2p')) + '</p>' +
    '<ol class="mt-3 list-decimal space-y-1 pl-5">' +
    `<li><code>${escHtml(t('docs.getStarted.step1'))}</code></li>` +
    `<li>${escHtml(t('docs.getStarted.step2'))}</li>` +
    `<li>${escHtml(t('docs.getStarted.step3'))}</li>` +
    '</ol></div>' +
    section(t, 'docs.getStarted.s3', 'docs.getStarted.s3p')
  );
}

/** 教程：清单 / 实现 / 子模块，各带代码块。 */
export function tutorialsBody(t) {
  const codeBlock = (key) => `<pre><code>${escHtml(t(key))}</code></pre>`;
  return (
    '<div>' +
    '<h2 class="font-heading text-lg font-medium">' + escHtml(t('docs.tutorials.s1')) + '</h2>' +
    '<p class="mt-2 text-sm text-muted-foreground">' + escHtml(t('docs.tutorials.s1p')) + '</p>' +
    codeBlock('docs.tutorials.code1') +
    '</div>' +
    '<div>' +
    '<h2 class="font-heading text-lg font-medium">' + escHtml(t('docs.tutorials.s2')) + '</h2>' +
    '<p class="mt-2 text-sm text-muted-foreground">' + escHtml(t('docs.tutorials.s2p')) + '</p>' +
    codeBlock('docs.tutorials.code2') +
    '</div>' +
    section(t, 'docs.tutorials.s3', 'docs.tutorials.s3p')
  );
}

/** 更新日志：版本标题 + 变更清单。 */
export function changelogBody(t) {
  return (
    '<div>' +
    '<h2 class="font-heading text-lg font-medium">' + escHtml(t('docs.changelog.v1')) + '</h2>' +
    ul(t, 'docs.changelog', 5) +
    '</div>'
  );
}

/** 子模块 id → 正文构建函数。 */
export const BODY_BUILDERS = {
  introduction: introductionBody,
  'get-started': getStartedBody,
  tutorials: tutorialsBody,
  changelog: changelogBody,
};