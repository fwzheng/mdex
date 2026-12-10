// SPDX-License-Identifier: Apache-2.0
/* ---------- 图查看器（mermaid 矢量图 / markdown 普通图片，独立 OS 窗口或页内弹窗）----------
点击预览区的 mermaid 图或 <img> → 新建独立窗口（Tauri）或页内弹窗（浏览器）显示，支持缩放/平移/居中/全屏。
缩放走【改元素 width/height】（SVG 矢量重绘不糊；IMG 位图放大仍糊，故初始 fit 封顶 1× 不放大）。
平移用 transform:translate。mermaid 图支持 live update：编辑区重渲后按 data-src-offset 匹配块，经后端
emit_viewer_update 定向推新 SVG，本窗口监听 viewer-update 热替换（保留缩放、居中）。全屏走 Tauri setFullscreen。 */
//
// 图查看器：mermaid 矢量图 / markdown 普通图片，独立 OS 窗口（Tauri）或页内弹窗（浏览器）。
// 从 src/app.js 抽出（改造路线 reports/06 阶段 1.3）。下面这个 IIFE 函数体【逐字不变】；它原来给外层的 `openViewer` 赋值，
// 现在那个声明一起搬了进来，工厂最后把它返回。依赖显式列出：稳定的是函数 / 初始化后不再变的绑定，
// 可变状态（dragging）经 deps 的 getter 惰性读取。
import { $ } from "./dom.mjs";
import { swallow } from "./swallow.mjs";

const T = window.__TAURI__;                                   // Tauri 桥（与 app.js 里的同一个对象）
const isTauri = !!(T && T.core && T.core.invoke);

export function createImageViewer(deps) {
  const { refreshDynamicLabels, mermaidI18n, sanitizeViewerContent } = deps;
  let openViewer = null;
  (function () {
    const mask = $("mermaid-viewer");
    if (!mask) return;
    const card = mask.querySelector(".mv-card");
    const stage = $("mv-stage");
    const content = $("mv-content");
    const zoomLabel = $("mv-zoom");
    const fsBtn = $("mv-fullscreen");
    if (!stage || !content || !card) return;

    let scale = 1, tx = 0, ty = 0;   // 缩放倍率 + 平移偏移
    let cw = 0, ch = 0;              // 内容自然尺寸（px，未缩放）
    let curEl = null;                // 当前内容元素（svg 或 img，缩放改其 width/height）
    let contentIsImg = false;        // 位图：初始 fit 封顶 1（放大糊）
    let fitScale = 1;
    let drag = null;                 // {x,y,tx,ty}
    const titleEl = $("mv-title");

    const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
    const setTitle = (s) => { if (titleEl) titleEl.textContent = s; };

    // 仅平移：拖拽高频调用，只改 transform（compositor，不触发布局回流）
    function applyPan() {
      content.style.transform = "translate(" + tx + "px," + ty + "px)";
    }
    // 缩放：改元素的 width/height → SVG 矢量重绘（放大不糊）；IMG 位图放大仍糊（固有）
    function applySize() {
      const w = cw * scale, h = ch * scale;
      if (curEl) { curEl.setAttribute("width", w); curEl.setAttribute("height", h); }
      content.style.width = w + "px";
      content.style.height = h + "px";
      zoomLabel.textContent = Math.round(scale * 100) + "%";
    }
    function renderView() { applySize(); applyPan(); }
    function computeFit() {
      const sw = stage.clientWidth, sh = stage.clientHeight;
      if (!cw || !ch || !sw || !sh) { fitScale = 1; return; }
      // contain：整图可见且尽量填满舞台。矢量不封顶；位图封顶 1× 避免放大糊。
      fitScale = Math.min(sw / cw, sh / ch);
      if (contentIsImg && fitScale > 1) fitScale = 1;
      if (fitScale < 0.05) fitScale = 0.05;
    }
    function recenter() {                  // 重置缩放到 fit 并居中（打开/重置用）
      const sw = stage.clientWidth, sh = stage.clientHeight;
      scale = fitScale;
      tx = Math.max(0, (sw - cw * scale) / 2);
      ty = Math.max(0, (sh - ch * scale) / 2);
      renderView();
    }
    function centerView() {                // 保持当前缩放、仅重新居中（居中按钮 / live update 用）
      const sw = stage.clientWidth, sh = stage.clientHeight;
      tx = Math.max(0, (sw - cw * scale) / 2);
      ty = Math.max(0, (sh - ch * scale) / 2);
      renderView();
    }
    function zoomAt(factor, cx, cy) {
      const sw = stage.clientWidth, sh = stage.clientHeight;
      if (cx == null) { cx = sw / 2; cy = sh / 2; }
      const ns = clamp(scale * factor, 0.1, 16);
      if (ns === scale) return;
      // 光标锚点：保持屏幕点 (cx,cy) 下的内容点不动。p=((cx-tx)/scale,(cy-ty)/scale)；新平移=cx-p*ns
      // （width/height 缩放下内容点 screen = tx + p*scale，与 transform:scale 同构，故公式不变）
      const px = (cx - tx) / scale, py = (cy - ty) / scale;
      tx = cx - px * ns; ty = cy - py * ns;
      scale = ns;
      renderView();
    }
    // 设置内容：svg 立即测尺寸（viewBox）；img 等 load 测 naturalWidth/Height。onReady 在 cw/ch 就绪后回调。
    function setupContent(el, onReady) {
      content.innerHTML = "";
      curEl = null;
      if (!el) { if (onReady) onReady(); return; }
      const tag = el.tagName.toLowerCase();
      if (tag === "svg") {
        contentIsImg = false;
        const clone = el.cloneNode(true);
        // 求自然尺寸：仅认纯数字像素的 width/height。mermaid 的 svg 常写 width="100%"+viewBox，
        // parseFloat("100%")=100 会误判且不回退 viewBox → 宽高比错乱、图被缩很小。故非像素值当 0 回退 viewBox。
        const pxAttr = (name) => {
          const v = (clone.getAttribute(name) || "").trim();
          return /^\d+(\.\d+)?$/.test(v) ? parseFloat(v) : 0;
        };
        let nw = pxAttr("width"), nh = pxAttr("height");
        const vb = (clone.getAttribute("viewBox") || "").trim().split(/[\s,]+/).map(Number);
        if (vb.length === 4) { if (!nw) nw = vb[2]; if (!nh) nh = vb[3]; }
        if (!nw || nw < 1) nw = 800;
        if (!nh || nh < 1) nh = 600;
        cw = nw; ch = nh;
        clone.removeAttribute("style");
        clone.setAttribute("width", nw); clone.setAttribute("height", nh);
        content.appendChild(clone);
        curEl = clone;
        setTitle(mermaidI18n().title);
        if (onReady) onReady();
      } else if (tag === "img") {
        contentIsImg = true;
        const img = document.createElement("img");
        const src = el.getAttribute("src") || el.src || "";
        const ready = (nw, nh) => {
          cw = nw || 800; ch = nh || 600;
          img.setAttribute("width", String(cw)); img.setAttribute("height", String(ch));
          img.style.maxWidth = "none"; img.style.maxHeight = "none";
          content.appendChild(img);
          curEl = img;
          setTitle(mermaidI18n().imageTitle);
          if (onReady) onReady();
        };
        img.onload = () => ready(img.naturalWidth, img.naturalHeight);
        img.onerror = () => ready(800, 600);
        img.src = src;
      } else {
        if (onReady) onReady();
      }
    }
    openViewer = function (el) {
      if (!el) return;
      mask.hidden = false;   // 先显示舞台，确保 rAF 时 clientWidth 有值
      setupContent(el, () => { requestAnimationFrame(() => { computeFit(); recenter(); }); });
    };
    // live update：交换内容，保留当前缩放、仅居中（避免编辑时缩放跳动）
    function updateContent(el) {
      const keep = scale;
      setupContent(el, () => { scale = keep; centerView(); });
    }
    function closeViewer() {
      exitFs();
      // 独立窗口模式：关闭窗口（而非仅隐藏遮罩）
      if (document.documentElement.classList.contains("mv-win")) {
        const w = getWin();
        if (w && w.close) { try { w.close(); } catch (e) { swallow("closeViewer#1", e); } }
        return;
      }
      mask.hidden = true;
      content.innerHTML = ""; content.style.transform = "";
      curEl = null; scale = 1; tx = 0; ty = 0;
    }

    // ---- 全屏：优先 Tauri 窗口 setFullscreen（系统级；WKWebView 下 Element.requestFullscreen 不可靠）----
    // isFullscreen 读权限在 core:default 内（默认允许）；setFullscreen 需 capabilities 另加 allow-set-fullscreen。
    let fsActive = false, fsPrior = false, fsUsingDom = false;
    function getWin() {
      if (!isTauri || !T) return null;
      try {
        const m = T.window || (T.webviewWindow || {});
        if (m.getCurrentWindow) return m.getCurrentWindow();
        if (m.getCurrentWebviewWindow) return m.getCurrentWebviewWindow();
      } catch (e) { swallow("getWin#1", e); }
      return null;
    }
    function syncFsTitle() { if (typeof refreshDynamicLabels === "function") refreshDynamicLabels(); }
    async function enterFs() {
      fsActive = true; mask.classList.add("mv-fs"); syncFsTitle();
      const w = getWin();
      if (w && w.setFullscreen) {
        try { fsPrior = w.isFullscreen ? await w.isFullscreen() : false; } catch (_) { fsPrior = false; }
        if (!fsPrior) {
          try { await w.setFullscreen(true); }
          catch (_) { fsActive = false; mask.classList.remove("mv-fs"); syncFsTitle(); } // 调用失败回滚状态
        }
        return;
      }
      // 回退：DOM Fullscreen API（浏览器/dev 环境）
      const req = /** @type {any} */ (card).requestFullscreen || /** @type {any} */ (card).webkitRequestFullscreen;
      if (req) { fsUsingDom = true; try { await req.call(card); } catch (_) { fsUsingDom = false; } }
    }
    async function exitFs() {
      if (!fsActive) return;
      fsActive = false; mask.classList.remove("mv-fs"); syncFsTitle();
      const w = getWin();
      if (w && w.setFullscreen && !fsPrior) { try { await w.setFullscreen(false); } catch (e) { swallow("exitFs#1", e); } }
      if (fsUsingDom && document.exitFullscreen) { try { await document.exitFullscreen(); } catch (e) { swallow("exitFs#2", e); } }
      fsUsingDom = false;
    }

    // 工具栏按钮
    $("mv-in").onclick = () => zoomAt(1.2);
    $("mv-out").onclick = () => zoomAt(1 / 1.2);
    $("mv-reset").onclick = () => { computeFit(); recenter(); };
    $("mv-center").onclick = centerView;          // 保持缩放、仅居中
    $("mv-close").onclick = closeViewer;
    fsBtn.onclick = () => { if (fsActive) exitFs(); else enterFs(); };
    // 点遮罩空白处关闭
    mask.addEventListener("click", (e) => { if (e.target === mask) closeViewer(); });
    // DOM 全屏状态变化联动标题（回退路径）
    document.addEventListener("fullscreenchange", syncFsTitle);
    document.addEventListener("webkitfullscreenchange", syncFsTitle);

    // 滚轮缩放（光标锚点）
    stage.addEventListener("wheel", (e) => {
      e.preventDefault();
      const r = stage.getBoundingClientRect();
      zoomAt(e.deltaY < 0 ? 1.12 : 1 / 1.12, e.clientX - r.left, e.clientY - r.top);
    }, { passive: false });

    // 指针拖拽平移（鼠标/触摸通用）
    stage.addEventListener("pointerdown", (e) => {
      if (e.pointerType === "mouse" && e.button !== 0) return;
      drag = { x: e.clientX, y: e.clientY, tx, ty };
      try { stage.setPointerCapture(e.pointerId); } catch (e) { swallow("toplevel#19", e); }
      stage.classList.add("mv-dragging");
    });
    stage.addEventListener("pointermove", (e) => {
      if (!drag) return;
      tx = drag.tx + (e.clientX - drag.x);
      ty = drag.ty + (e.clientY - drag.y);
      applyPan();
    });
    const endDrag = (e) => {
      if (!drag) return;
      drag = null; stage.classList.remove("mv-dragging");
      try { stage.releasePointerCapture(e.pointerId); } catch (e) { swallow("toplevel#20", e); }
    };
    stage.addEventListener("pointerup", endDrag);
    stage.addEventListener("pointercancel", endDrag);
    stage.addEventListener("pointerleave", endDrag);
    // 阻止查看器内 svg 节点链接冒泡到全局 opener 处理（mermaid 节点可能含 <a>）
    stage.addEventListener("click", (e) => e.stopPropagation(), true);

    // Escape 关闭（同时退出全屏；macOS 原生全屏下首次 Escape 可能被系统拦截退全屏，再按一次关闭）
    document.addEventListener("keydown", (e) => {
      if (e.key !== "Escape" || mask.hidden) return;
      e.preventDefault();
      closeViewer();
    });
    // 窗口尺寸变化时重算 fit 上限（不强制重置，保留用户当前视图）
    window.addEventListener("resize", () => { if (!mask.hidden) computeFit(); });
    // live update：接收主窗口定向推送的新内容（emit_to 仅投递给本查看器窗口，主窗口收不到）
    if (isTauri && T && T.event && T.event.listen) {
      T.event.listen("viewer-update", (e) => {
        const html = e && e.payload;
        if (typeof html !== "string" || !html) return;
        const tpl = document.createElement("template");
        tpl.innerHTML = sanitizeViewerContent(html.trim());
        const el = tpl.content.firstElementChild;
        if (el) updateContent(el);
      });
    }
  })();
  return openViewer;
}
