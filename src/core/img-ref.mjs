// SPDX-License-Identifier: Apache-2.0
// 另存为时图片引用是否改写的决策。
//
// 从 src/app.js 抽出的纯逻辑模块（改造路线 reports/06 阶段 1.2）。约定：本文件【不依赖 DOM、不依赖 app.js 的状态、
// 不读全局】，只通过参数进出——所以 tools/test-pure.mjs 可以直接 import 它做单元测试，不必再从源码里『抠函数』。
// 需要 DOM / i18n / 当前标签的调用方留在 app.js。函数上方的注释是随代码一起搬过来的历史决策记录，请保留。

// 另存为时单张图片引用的改写决策（纯逻辑，回归测试覆盖）：
// 拷贝成功 → 改写为 <targetSub>/<finalName>；失败 → 保留原引用，
// 避免把引用改写成指向不存在的 <stem>_images/ 断链路径（运行时反馈的回归点）。
/** @param {boolean} copied @param {string} targetSub @param {string} finalName @param {string} origRef @returns {string} */
export function imgRefAfterSave(copied, targetSub, finalName, origRef) {
  return copied ? (targetSub + "/" + finalName) : origRef;
}
