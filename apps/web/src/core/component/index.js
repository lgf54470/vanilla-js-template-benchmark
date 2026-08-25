/**
 * core/component —— BaseComponent 基类（ARCHITECTURE.md § 5.3）。
 *
 * 不用 Shadow DOM（ADR-0004）：组件渲染进轻量 DOM，
 * 根节点自动带 data-component="<name>" 属性，配合 CSS 前缀约定隔离样式。
 * 约定：自定义元素标签统一 fb- 前缀（如 <fb-button>）。
 */

const RENDER_QUEUE = new Set();

function flushRenderQueue() {
  for (const el of RENDER_QUEUE) {
    if (el.isConnected) el.render();
  }
  RENDER_QUEUE.clear();
}

function scheduleRender(el) {
  RENDER_QUEUE.add(el);
  queueMicrotask(flushRenderQueue);
}

export class BaseComponent extends HTMLElement {
  constructor() {
    super();
    this._disposers = [];
  }

  connectedCallback() {
    this.render();
  }

  disconnectedCallback() {
    for (const dispose of this._disposers) dispose();
    this._disposers = [];
  }

  attributeChangedCallback() {
    scheduleRender(this);
  }

  /** 子类实现：构建 DOM。渲染期间调用 this.replaceChildren(...)。 */
  render() {}

  /** 注册事件监听并在组件卸载时自动清理。 */
  on(target, type, fn, opts) {
    target.addEventListener(type, fn, opts);
    this._disposers.push(() => target.removeEventListener(type, fn, opts));
  }

  /**
   * 订阅 store 切片：切片变化即重渲染（卸载时自动取消订阅）。
   * 可选 selector 只订阅相关字段——selector 返回的对象各字段用 Object.is 浅比较，
   * 全部相等则跳过渲染，避免无关字段变更触发整树 replaceChildren（AGENTS.md § 3 渲染性能）。
   * @param {object} store
   * @param {string} name
   * @param {(state: object) => object} [selector]
   * @returns {object} 当前切片代理
   */
  bindSlice(store, name, selector) {
    if (!store) throw new Error('bindSlice: store is required');
    let last = null;
    const handler = () => {
      const state = store.getSlice(name);
      const snapshot = selector ? selector(state) : state;
      if (last && snapshotsEqual(last, snapshot)) return;
      last = snapshot;
      this.render();
    };
    this._disposers.push(store.subscribe(name, handler));
    return store.getSlice(name);
  }

  /** 派发冒泡的自定义事件。 */
  emit(name, detail) {
    this.dispatchEvent(new CustomEvent(name, { detail, bubbles: true, composed: true }));
  }
}

/** 浅比较两个选择器快照（字段数一致且逐字段 Object.is 相等）。 */
function snapshotsEqual(a, b) {
  const ka = Object.keys(a);
  if (ka.length !== Object.keys(b).length) return false;
  for (const k of ka) {
    if (!Object.is(a[k], b[k])) return false;
  }
  return true;
}

const DEFINED = new Set();

/** 注册自定义元素（幂等）。标签名自动加 fb- 前缀。 */
export function defineComponent(name, cls) {
  const tag = name.startsWith('fb-') ? name : `fb-${name}`;
  if (DEFINED.has(tag)) return tag;
  if (!customElements.get(tag)) customElements.define(tag, cls);
  DEFINED.add(tag);
  return tag;
}
