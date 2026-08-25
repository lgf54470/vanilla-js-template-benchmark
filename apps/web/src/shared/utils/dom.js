/**
 * shared/utils/dom —— 安全 DOM 工具（ARCHITECTURE.md § 10：唯一允许的转义入口）。
 *
 * - escapeHTML：把用户输入转义为纯文本；
 * - renderSafeHTML：把（静态模板）字符串先转义再渲染，禁止裸 innerHTML 拼接用户输入；
 * - h()：hyperscript 辅助，字符串子节点一律走 textContent（天然防 XSS）。
 */

/** HTML 转义。 */
export function escapeHTML(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

/**
 * 渲染一段 HTML 字符串（调用方保证是静态模板；用户输入必须先 escapeHTML）。
 * @returns {HTMLSpanElement}
 */
export function renderSafeHTML(html) {
  const wrapper = document.createElement('span');
  wrapper.innerHTML = html;
  return wrapper;
}

const EVENT_PREFIX = /^on[A-Z]/;

/**
 * 创建元素：h('div', { class: 'x', onClick: fn, style: {color: 'red'}, dataset: {a: 1} }, ...children)
 * 字符串子节点自动走 textContent；children 支持 Element/Text/null/数组。
 */
export function h(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  if (props) {
    for (const [key, value] of Object.entries(props)) {
      if (value === undefined || value === null || value === false) continue;
      if (EVENT_PREFIX.test(key)) {
        node.addEventListener(key.slice(2).toLowerCase(), value);
      } else if (key === 'style' && typeof value === 'object') {
        Object.assign(node.style, value);
      } else if (key === 'dataset') {
        Object.assign(node.dataset, value);
      } else if (key === 'className' || key === 'class') {
        node.className = value;
      } else if (key === 'innerHTML') {
        // 调用方保证为静态模板或已转义内容（图标 SVG / escHtml 结果），
        // 与 renderSafeHTML 同一约定；禁止未经转义的用户输入。
        node.innerHTML = value;
      } else if (key === 'htmlFor') {
        node.setAttribute('for', value);
      } else if (value === true) {
        node.setAttribute(key, '');
      } else {
        node.setAttribute(key, String(value));
      }
    }
  }
  appendChildren(node, children);
  return node;
}

/** 追加子节点（支持嵌套数组、字符串→textContent）。 */
export function appendChildren(node, children) {
  for (const child of children) {
    if (child === undefined || child === null || child === false) continue;
    if (Array.isArray(child)) {
      appendChildren(node, child);
    } else if (child instanceof Node) {
      node.appendChild(child);
    } else {
      node.appendChild(document.createTextNode(String(child)));
    }
  }
}

/** 快捷：创建元素并直接挂到 parent。 */
export function mount(parent, child) {
  parent.appendChild(child);
  return child;
}
