// SPDX-License-Identifier: Apache-2.0
//
// 预览虚拟化（大文档）
//
// 从 src/app.js 抽出的模块（改造路线 reports/06 阶段 1.5）。整段声明搬进工厂函数，对外用到的函数由工厂 return。
// 依赖全部显式列出，并一律经 deps.x 惰性访问（不在创建时求值）：可变状态不会在创建时被固化，
// 也不依赖各段的抽取顺序。


export function createPreviewVirtualization(deps) {
  // 仅把可见区域（含缓冲）的块挂进 DOM，上下用 spacer 撑出总高度，滚动时按需切换可见块。
  // 这样预览 DOM 节点数与文档大小无关，只随可见区域变化——大文档也能丝滑滚动与即时编辑。
  // 小文档（块数 ≤ 阈值）走原 innerHTML 全量渲染，避免滚动条估算误差。
  const VIRT_THRESHOLD = 300;
  let lastFullHtml = "";       // 最近一次完整渲染的 HTML（供 PDF 导出使用，不依赖预览 DOM）
  let vblocks = [];            // 块 DOM 节点数组（来自 template 解析，未挂载到预览）
  let vheights = [];           // 每块高度：实测缓存，否则估算
  let vprefix = [0];           // 前缀和，vprefix[i] = 前 i 块高度之和
  let vRangeStart = -1, vRangeEnd = -1;
  let vScrollRaf = 0;
  let vSpacerTop = null, vContent = null, vSpacerBottom = null;

  // 按节点结构粗略估算块高度（px）。实测后会缓存真实值覆盖。避免对每块做 outerHTML 序列化。
  function estimateFromNode(el) {
    const tag = el.tagName;
    if (tag === "H1") return 52;
    if (tag === "H2") return 42;
    if (tag === "H3") return 34;
    if (tag === "H4" || tag === "H5" || tag === "H6") return 30;
    if (tag === "HR") return 24;
    if (tag === "PRE") {
      // 折行粗估：基线 nl(源码换行数) + 超宽源码行补视觉行。显示宽度 CJK/全角=2、约 60 宽度/行
      // （仅虚拟化初始估算；滚入视口后 offsetHeight 实测覆盖，见 renderVisible）。
      const text = el.textContent || "";
      const nl = (text.match(/\n/g) || []).length;
      let extra = 0;
      for (const ln of text.split("\n")) {
        const cjk = (ln.match(/[　-鿿가-힯＀-￯]/g) || []).length;
        const w = ln.length + cjk;              // CJK/全角按 2 宽度
        if (w > 60) extra += Math.ceil(w / 60) - 1;
      }
      return 40 + (Math.max(1, nl) + extra) * 18;
    }
    if (tag === "UL" || tag === "OL") return 20 + Math.max(1, el.querySelectorAll("li").length) * 28;
    if (tag === "TABLE") return 20 + Math.max(1, el.querySelectorAll("tr").length) * 30;
    if (tag === "BLOCKQUOTE") return 36 + Math.max(1, el.querySelectorAll("p").length) * 28;
    const lines = el.querySelectorAll("p,br").length;
    const tlen = (el.textContent || "").length;
    return 28 + Math.max(1, lines) * 26 + (tlen > 200 ? Math.floor((tlen - 200) / 40) * 24 : 0);
  }
  function vRecomputePrefix() {
    vprefix = [0];
    for (let i = 0; i < vblocks.length; i++) vprefix.push(vprefix[i] + vheights[i]);
  }
  // 用已解析的 template 初始化虚拟化结构（复用 render() 的解析结果，不再二次解析）
  function vSetup(tpl) {
    vblocks = Array.from(tpl.content.children);
    vheights = vblocks.map(estimateFromNode);
    vRecomputePrefix();
    vRangeStart = vRangeEnd = -1;
    // 建立 spacer / content 三段结构
    vSpacerTop = document.createElement("div");
    vContent = document.createElement("div");
    vContent.className = "vcontent";
    vSpacerBottom = document.createElement("div");
    deps.preview.appendChild(vSpacerTop);
    deps.preview.appendChild(vContent);
    deps.preview.appendChild(vSpacerBottom);
  }
  function vClear() {
    if (deps.hljsObserver) { deps.hljsObserver.disconnect(); }
    deps.preview.innerHTML = ""; // 清空所有内容（全量 html 或 spacer 结构），避免模式切换时残留
    vSpacerTop = vContent = vSpacerBottom = null;
    vblocks = []; vheights = []; vprefix = [0]; vRangeStart = vRangeEnd = -1;
    // 注意：不清 winSkel/winPrefix（全文骨架独立于 DOM 挂载；render 非窗口化路径已负责清，避免
    // 这里清掉后 renderIntoPreview 的 winStart>=0&&winSkel.length 守卫瞬时失效）
  }

  return { VIRT_THRESHOLD, get lastFullHtml() { return lastFullHtml; }, set lastFullHtml(v) { lastFullHtml = v; }, get vblocks() { return vblocks; }, set vblocks(v) { vblocks = v; }, get vheights() { return vheights; }, set vheights(v) { vheights = v; }, get vprefix() { return vprefix; }, set vprefix(v) { vprefix = v; }, get vRangeStart() { return vRangeStart; }, set vRangeStart(v) { vRangeStart = v; }, get vRangeEnd() { return vRangeEnd; }, set vRangeEnd(v) { vRangeEnd = v; }, get vScrollRaf() { return vScrollRaf; }, set vScrollRaf(v) { vScrollRaf = v; }, get vSpacerTop() { return vSpacerTop; }, set vSpacerTop(v) { vSpacerTop = v; }, get vContent() { return vContent; }, set vContent(v) { vContent = v; }, get vSpacerBottom() { return vSpacerBottom; }, set vSpacerBottom(v) { vSpacerBottom = v; }, vRecomputePrefix, vSetup, vClear };
}
