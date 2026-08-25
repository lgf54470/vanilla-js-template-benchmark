/**
 * settings 大模型子页 — HTML 构建工具（移植自 html-template settings/module.js 的
 * llmSelectHtml / llmComboHtml / llmOptItem / spSliderHtml / llmFormatTokens /
 * llmParseTokens / llmOptHtml 等纯渲染/解析函数）。
 *
 * 与参考项目保持一致：
 * - 下拉复用 [data-dropdown] 弹层机制（sp-select-trigger / dropdownContentClass）；
 * - 滑条用自研 .sp-slider（替代原生 range，交互见 llm-events.js）；
 * - 所有数值/枚举都打印成可逆的 data-* 编码，事件委托按编码解析写回。
 */

import {
  dropdownContentClass,
  dropdownItemClass,
  escAttr,
  escHtml,
} from '../../../../shared/utils/ui.js';

/** 数字/时长 token 的人类可读格式（2K / 500K / 1M）。
 *
 * 仅对整千/整百万缩位；非整千/整百万（如 8192、16384）直接显示原值，
 * 避免 toFixed 产生 “8.2K” 这类误导显示 —— 与下拉预设（如 “8K (8,192)”）一致，
 * 用户选择 8K 后输入框应回显 8192 而非 8.2K。
 */
export function llmFormatTokens(n) {
  n = Number(n);
  if (!isFinite(n) || n <= 0) return '';
  if (n % 1000000 === 0) return `${n / 1000000}M`;
  if (n % 1000 === 0) return `${n / 1000}K`;
  return String(n);
}

/** 解析人类可读 token 值（"8k" -> 8000,"0.5M" -> 500000）。返回整数或 null。 */
export function llmParseTokens(v) {
  const s = String(v == null ? '' : v).trim().toLowerCase();
  if (!s) return null;
  const m = s.match(/^([\d.]+)\s*(k|m)?$/);
  if (!m) {
    const n = Number(s);
    return Number.isFinite(n) ? Math.round(n) : null;
  }
  const num = parseFloat(m[1]);
  const mult = m[2] === 'm' ? 1000000 : m[2] === 'k' ? 1000 : 1;
  return Math.round(num * mult);
}

const CHEVRON =
  '<svg class="sp-select-chevron" xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6"></path></svg>';

const CHECK_ICON =
  '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="size-4"><path d="M20 6 9 17l-5-5"></path></svg>';

/** 下拉选项（data-llm-opt 编码任意值，可含冒号）。 */
export function llmOptItem(attrValue, label, active) {
  return (
    '<button type="button" role="option" data-llm-opt="' +
    escAttr(attrValue) +
    '" class="' +
    dropdownItemClass(active ? ' bg-accent text-accent-foreground' : '') +
    '">' +
    '<span class="flex-1 text-left">' +
    escHtml(label) +
    '</span>' +
    (active ? CHECK_ICON : '') +
    '</button>'
  );
}

/** 下拉（替代原生 select）。 */
export function llmSelectHtml(label, menuHtml) {
  return (
    '<div class="relative" data-dropdown>' +
    '<button type="button" data-dropdown-trigger class="sp-select-trigger" aria-haspopup="listbox">' +
    '<span class="sp-select-label">' +
    escHtml(label) +
    '</span>' +
    CHEVRON +
    '</button>' +
    '<div role="listbox" data-dropdown-menu class="' +
    dropdownContentClass('sp-select-menu min-w-44') +
    '">' +
    menuHtml +
    '</div>' +
    '</div>'
  );
}

/** 输入框 + 下拉箭头组合框（单一控件，类 shadcn Combobox）。 */
export function llmComboHtml(fieldName, value, placeholder, menuHtml) {
  return (
    '<div class="relative" data-dropdown>' +
    '<div class="sp-llm-combo">' +
    '<input class="sp-llm-combo-input" data-llm-field="' +
    escAttr(fieldName) +
    '" value="' +
    escAttr(value) +
    '" placeholder="' +
    escAttr(placeholder) +
    '" autocomplete="off">' +
    '<button type="button" data-dropdown-trigger class="sp-llm-combo-btn" aria-haspopup="listbox" tabindex="-1">' +
    CHEVRON +
    '</button>' +
    '</div>' +
    '<div role="listbox" data-dropdown-menu class="' +
    dropdownContentClass('sp-select-menu min-w-48') +
    '">' +
    menuHtml +
    '</div>' +
    '</div>'
  );
}

/** 自研滑条（替代原生 range）。pointerdown/move/up 交互见 llm-events.js。
 * 当前值经 data-sp-label-val（label 右侧）实时回显，滑条内不再重复显示数值。 */
export function spSliderHtml(param, min, max, step, value) {
  const pct = Math.round(((value - min) / (max - min)) * 100);
  return (
    '<div class="sp-slider-row">' +
    '<div class="sp-slider" data-sp-slider="' +
    escAttr(param) +
    '" data-min="' +
    min +
    '" data-max="' +
    max +
    '" data-step="' +
    step +
    '" data-value="' +
    value +
    '">' +
    '<div class="sp-slider-track"><div class="sp-slider-fill" style="width:' +
    pct +
    '%"></div></div>' +
    '<div class="sp-slider-thumb" style="left:' +
    pct +
    '%"></div>' +
    '</div>' +
    '</div>'
  );
}

/** provider 覆盖下拉的选项数组（温度/采样/token）。 */
export const OVERRIDE_OPTS = {
  temperature: [
    ['', 'useGlobal'],
    ['0', '0'],
    ['0.5', '0.5'],
    ['0.7', '0.7'],
    ['1', '1'],
    ['1.5', '1.5'],
    ['2', '2'],
  ],
  topP: [
    ['', 'useGlobal'],
    ['0', '0'],
    ['0.3', '0.3'],
    ['0.5', '0.5'],
    ['0.7', '0.7'],
    ['1', '1'],
  ],
  maxTokens: [
    ['', 'useGlobal'],
    ['2048', '2K'],
    ['4096', '4K'],
    ['8192', '8K'],
    ['16384', '16K'],
    ['32768', '32K'],
    ['65536', '64K'],
    ['131072', '128K'],
    ['262144', '256K'],
    ['393216', '384K'],
  ],
};

/** token 快捷值下拉。 */
export const MAXTOKEN_PRESETS = [
  [2048, '2K (2,048)'],
  [4096, '4K (4,096)'],
  [8192, '8K (8,192)'],
  [16384, '16K (16,384)'],
  [32768, '32K (32,768)'],
  [65536, '64K (65,536)'],
  [131072, '128K (131,072)'],
  [262144, '256K (262,144)'],
  [393216, '384K (393,216)'],
  [524288, '512K (524,288)'],
  [1048576, '1M (1,048,576)'],
  [2097152, '2M (2,097,152)'],
];

/** MCP 协议分段选择按钮。 */
export function llmProtoRow(protocol) {
  const isSse = protocol === 'sse';
  return (
    '<div class="sp-llm-proto-row">' +
    '<button type="button" class="sp-llm-proto" data-llm-f-protocol="https"><span class="sp-llm-proto-val">Streamable HTTP</span>' +
    (!isSse ? '<span class="sp-llm-proto-check">' + CHECK_ICON + '</span>' : '') +
    '</button>' +
    '<button type="button" class="sp-llm-proto" data-llm-f-protocol="sse"><span class="sp-llm-proto-val">SSE (HTTP+SSE)</span>' +
    (isSse ? '<span class="sp-llm-proto-check">' + CHECK_ICON + '</span>' : '') +
    '</button>' +
    '</div>'
  );
}