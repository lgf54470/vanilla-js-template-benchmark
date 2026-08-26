/**
 * core/env.js —— 运行时环境变量持有者（平台适配层写入，业务层只读）
 *
 * 各 entry.<platform>.js 启动时调用 setRuntimeEnv() 注入平台环境变量/绑定；
 * 业务代码统一经 getRuntimeEnv() 读取，避免散落地直接摸 process.env，
 * 也让集成测试可以注入独立的内存环境。
 */

/** @type {Record<string, unknown>} */
let runtimeEnv = {};

/** @param {Record<string, unknown>} env */
export function setRuntimeEnv(env) {
  runtimeEnv = { ...runtimeEnv, ...env };
}

export function getRuntimeEnv() {
  return runtimeEnv;
}

/** 测试辅助：完全重置（不合并） */
export function resetRuntimeEnv(env = {}) {
  runtimeEnv = { ...env };
}

/** 便捷读取：未配置时返回 undefined 或默认值 */
export function envValue(name, fallback) {
  const v = runtimeEnv[name];
  return v === undefined || v === '' ? fallback : v;
}
