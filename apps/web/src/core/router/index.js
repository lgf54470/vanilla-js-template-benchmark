/**
 * core/router —— 基于 History API 的路由（ARCHITECTURE.md § 5.5）。
 *
 * 路由表由所有模块 module.config.js 的 children[].path 汇总生成，
 * 不单独维护路由配置文件。切换时先调用上一个模块 unmount() 清理，
 * 再懒加载新模块的 mount()。未知路径重定向到第一个默认子路由。
 */

export function createRouter({ moduleRegistry, container, logger, getContext }) {
  /** @type {Array<{ path: string; module: object; child: object }>} */
  const routes = [];
  for (const module of moduleRegistry) {
    for (const child of module.children ?? []) {
      routes.push({ path: child.path, module, child });
    }
  }

  let active = null; // { module, child, cleanup }
  let currentPath = null;

  // 每路径滚动位置缓存（返回列表页时恢复，LRU 上限 30 条防膨胀）。
  const scrollPositions = new Map();
  const SCROLL_CACHE_MAX = 30;

  function saveScroll(pathname) {
    if (!pathname || container.scrollTop <= 0) return;
    scrollPositions.set(pathname, container.scrollTop);
    if (scrollPositions.size > SCROLL_CACHE_MAX) {
      scrollPositions.delete(scrollPositions.keys().next().value);
    }
  }

  function restoreScroll(pathname) {
    const top = scrollPositions.get(pathname) ?? 0;
    requestAnimationFrame(() => {
      container.scrollTop = top;
    });
  }

  function defaultPath() {
    for (const module of moduleRegistry) {
      const def = (module.children ?? []).find((c) => c.default);
      if (def) return def.path;
    }
    return routes[0]?.path ?? '/';
  }

  /**
   * 匹配 pathname。支持 :param 段（如 /notes/:id）。
   * 返回 { route, params } 或 null。
   */
  function resolve(pathname) {
    const segs = pathname.split('/').filter(Boolean);
    for (const route of routes) {
      const pats = route.path.split('/').filter(Boolean);
      if (pats.length !== segs.length) continue;
      const params = {};
      let matched = true;
      for (let i = 0; i < pats.length; i += 1) {
        if (pats[i].startsWith(':')) {
          params[pats[i].slice(1)] = decodeURIComponent(segs[i]);
        } else if (pats[i] !== segs[i]) {
          matched = false;
          break;
        }
      }
      if (matched) return { route, params };
    }
    return null;
  }

  async function unmountActive() {
    if (active?.cleanup) {
      try {
        await active.cleanup();
      } catch (err) {
        logger?.error('module unmount failed', err, { module: active.module.id });
      }
    }
    active = null;
  }

  /** 依据当前激活子路由重设页面标题（语言切换后调用）。 */
  function applyTitle() {
    const key = active?.child?.labelKey;
    document.title = key ? (active.ctx?.i18n?.t?.(key) ?? '') : '';
  }

  async function mountPath(pathname) {
    // 切换前保存当前页面滚动位置（同路径重挂载不覆盖）
    if (currentPath && currentPath !== pathname) saveScroll(currentPath);
    currentPath = pathname;
    await unmountActive();
    const resolved = resolve(pathname);
    if (!resolved) {
      history.replaceState({}, '', defaultPath());
      return mountPath(defaultPath());
    }
    const { route, params } = resolved;
    try {
      const mod = await route.module.mount();
      const ctx = {
        ...getContext(),
        route,
        params,
        navigate: (p) => navigate(p),
      };
      const cleanup = await mod.mount(container, ctx);
      active = { module: route.module, child: route.child, cleanup, ctx };
      applyTitle();
      getContext().eventBus?.emit('route:changed', { path: pathname, module: route.module.id });
      // 渲染完成后恢复该路径的滚动位置（配合 api-client SWR 缓存，返回列表无闪烁）
      restoreScroll(pathname);
    } catch (err) {
      logger?.error('module mount failed', err, { module: route.module.id });
      container.replaceChildren();
      const msg = document.createElement('div');
      msg.className = 'route-error';
      msg.textContent = `加载失败：${err.message ?? err}`;
      container.appendChild(msg);
    }
  }

  function navigate(pathname) {
    if (pathname === location.pathname) {
      mountPath(pathname);
      return;
    }
    history.pushState({}, '', pathname);
    mountPath(pathname);
  }

  function start(initialPath) {
    window.addEventListener('popstate', () => mountPath(location.pathname));
    mountPath(initialPath ?? location.pathname);
  }

  return { navigate, start, resolve, routes, refreshTitle: applyTitle };
}
