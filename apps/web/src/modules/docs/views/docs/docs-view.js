/**
 * docs 视图 —— 组件与渲染（移植自参考项目 js/modules/docs/sub/*.js）。
 *
 * 单个组件服务 4 个二级子路由：mount 时写入 view.childId（index.js 读 ctx.route.child.id），
 * render 据此从 docs-data 取英雄区图标与正文构建器（BODY_BUILDERS[childId]）。
 * 布局与参考一致：图标 + 标题 + 描述 + 子模块徽标的英雄卡 + 正文卡（max-w-3xl）
 */

import { BaseComponent, defineComponent } from '../../../../core/component/index.js';
import { iconSvg } from '../../../../shared/icons/index.js';
import {
  badgeClass, cardClass, cardContentClass, escHtml,
} from '../../../../shared/utils/ui.js';
import { PAGES, isDocsPage, BODY_BUILDERS } from './docs-data.js';

/** 英雄卡：圆角图标 + 标题 + 描述 + 「子模块演示」徽标。 */
function heroCard(t, page) {
  return (
    '<div data-slot="card" data-size="default" class="' + cardClass('') + '">' +
    '<div class="' + cardContentClass('flex flex-col items-center gap-4 py-16 text-center') + '">' +
    '<div class="flex size-16 items-center justify-center rounded-2xl bg-primary/10 text-primary">' +
    iconSvg(page.icon, { class: 'size-8' }) +
    '</div>' +
    `<h1 class="font-heading text-2xl font-semibold tracking-tight">${escHtml(t(`docs.${page.nsKey}.title`))}</h1>` +
    `<p class="max-w-md text-sm text-muted-foreground">${escHtml(t(`docs.${page.nsKey}.desc`))}</p>` +
    `<span data-slot="badge" data-variant="secondary" class="${badgeClass('secondary')}">${escHtml(t('docs.wip'))}</span>` +
    '</div></div>'
  );
}

/** 正文卡：装配该子模块的正文区块。 */
function bodyCard(t, childId) {
  const build = BODY_BUILDERS[childId];
  const body = build ? build(t) : '';
  return (
    '<div data-slot="card" data-size="default" class="' + cardClass('') + '">' +
    '<div class="' + cardContentClass('flex flex-col gap-6') + '">' +
    body +
    '</div></div>'
  );
}

class DocsView extends BaseComponent {
  render() {
    const childId = this.childId && isDocsPage(this.childId) ? this.childId : 'introduction';
    const page = PAGES[childId];
    const holder = document.createElement('div');
    holder.innerHTML =
      '<div class="mx-auto flex max-w-3xl flex-col gap-6 docs-page">' +
      heroCard(this.t, page) +
      bodyCard(this.t, childId) +
      '</div>';
    this.replaceChildren(holder);
  }
}

defineComponent('docs-view', DocsView);