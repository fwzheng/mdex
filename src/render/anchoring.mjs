// SPDX-License-Identifier: Apache-2.0
//
// 换窗期间临时关掉预览的浏览器滚动锚定（CSS overflow-anchor）。
//
// 为什么：窗口化 / 虚拟化的预览靠"替换 vContent + 改 spacer 高度"换内容，而浏览器的滚动锚定会按它自己选的锚点
// 补偿 scrollTop——视口落在 spacer 里时它锚的是 spacer 的边缘，于是每换一次窗视口就跟着窗口边缘走（trace 实测
// 单次 3–6k px、可连续 4 次；BUG-178 的 4490px、BUG-180、"预览一路跑偏"都源于此）；视口有内容时锚点节点被整个
// 替换掉，补偿同样不可靠。换窗后视口该停在哪儿由我们自己决定（预览驱动：renderWindowLazy 的 afterSwapRestore 把
// 换窗前的内容放回视口中心；编辑器驱动：positionWindow / 静置 settle 对齐），这几帧不需要浏览器插手。
//
// 平时（图片、字体、mermaid 异步改变高度）仍然交给浏览器的滚动锚定——那是它擅长的，所以只关换窗这几帧。
// 用计数而不是开关：多个渲染并发时（后发的会让先发的作废），先结束的那个不能把锚定提前打开。

const depth = new WeakMap();   // 每个滚动容器一个进行中的换窗计数

/**
 * 在关闭 scroller 滚动锚定期间执行 fn（可以是 async）。fn 结束后隔两帧再打开：换窗那一帧的布局，以及 Chromium
 * 在 rAF 之后才做的锚定调整，都要落在关着的窗口里。
 * @param {HTMLElement} scroller
 * @template T
 * @param {() => T | Promise<T>} fn
 * @returns {Promise<T>}
 */
export async function scrollAnchoringOff(scroller, fn) {
  depth.set(scroller, (depth.get(scroller) || 0) + 1);
  scroller.style.overflowAnchor = "none";
  try { return await fn(); } finally {
    // 最后一个结束时，隔两帧再打开：换窗那一帧的布局，以及 Chromium 在 rAF 之后才做的锚定调整，都要落在关着的窗口里。
    // 这两帧里若又有新的换窗开始，depth.has 会重新为真——由它结束时再打开。
    if ((depth.get(scroller) || 0) <= 1) {
      depth.delete(scroller);
      requestAnimationFrame(() => requestAnimationFrame(() => { if (!depth.has(scroller)) scroller.style.overflowAnchor = ""; }));
    } else depth.set(scroller, /** @type {number} */ (depth.get(scroller)) - 1);
  }
}
