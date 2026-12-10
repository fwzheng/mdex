// SPDX-License-Identifier: Apache-2.0
// 路径工具（BUG-080 家族：Windows 的反斜杠与正斜杠混用）。
//
// 从 src/app.js 抽出的纯逻辑模块（改造路线 reports/06 阶段 1.2）。约定：本文件【不依赖 DOM、不依赖 app.js 的状态、
// 不读全局】，只通过参数进出——所以 tools/test-pure.mjs 可以直接 import 它做单元测试，不必再从源码里『抠函数』。
// 需要 DOM / i18n / 当前标签的调用方留在 app.js。函数上方的注释是随代码一起搬过来的历史决策记录，请保留。

// 同时认 / 与 \：Windows 下 Rust 返回的是反斜杠绝对路径（C:\Users\...），仅按 / 切会得到空目录
// → tab.dir 为空 → resolveImages 的 !dir 守卫跳过所有相对路径图（BUG-080）。
/** @param {string} p @returns {string} */
export function dirOf(p) { const i = Math.max(p.lastIndexOf("/"), p.lastIndexOf("\\")); return i >= 0 ? p.slice(0, i) : ""; }

/** @param {string} p @returns {string} */
export function baseName(p) { const i = Math.max(p.lastIndexOf("/"), p.lastIndexOf("\\")); return i >= 0 ? p.slice(i + 1) : p; }

/** @param {string} fromDir @param {string} toAbs @returns {string} */
export function relPath(fromDir, toAbs) {
  if (!fromDir) return toAbs;
  // 按 [\\/] 切：同时认 Unix / 与 Windows \（fromDir/toAbs 可能混用分隔符，BUG-080）
  const a = fromDir.split(/[\\/]/), b = toAbs.split(/[\\/]/);
  let i = 0; while (i < a.length && i < b.length && a[i] === b[i]) i++;
  let rel = b.slice(i).join("/"); let up = a.length - i; while (up-- > 0) rel = "../" + rel;
  return rel || ".";
}
