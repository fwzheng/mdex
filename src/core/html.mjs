// SPDX-License-Identifier: Apache-2.0
// HTML 转义。
//
// 从 src/app.js 抽出的纯逻辑模块（改造路线 reports/06 阶段 1.2）。约定：本文件【不依赖 DOM、不依赖 app.js 的状态、
// 不读全局】，只通过参数进出——所以 tools/test-pure.mjs 可以直接 import 它做单元测试，不必再从源码里『抠函数』。
// 需要 DOM / i18n / 当前标签的调用方留在 app.js。函数上方的注释是随代码一起搬过来的历史决策记录，请保留。

/** @param {string} s @returns {string} */
export function escapeHtml(s) {
  return s.replace(/[&<>"']/g, (c) => (/** @type {Record<string, string>} */ ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[c]));
}
