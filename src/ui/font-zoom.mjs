// SPDX-License-Identifier: Apache-2.0
/* ---------- 编辑区/预览区字体缩放（各自独立，持久化）----------
编辑器 #editor 基准 14px、预览 #preview 基准 16px，各以倍率缩放。
编辑器侧必须同步 #editor-hl 覆盖层字号（bug_history BUG-056：覆盖层须与 textarea 逐项对齐），
并重测 measureEditorFont+computeEditorMap（BUG-060：折行映射依赖字体尺寸，ResizeObserver 不监听字号）。
预览侧刷 buildPreviewBlockY 缓存（BUG-062：块顶 Y 在渲染时测一次缓存，字号变需重测；虚拟化靠 vprefix 自校正）。
内部变量与外层可能冲突，整体包 IIFE 内仅暴露 initFontZoom（由 init() 调用）。 */
//
// 编辑区 / 预览区各自的字体缩放（持久化到 localStorage）。
// 从 src/app.js 抽出（改造路线 reports/06 阶段 1.3）。下面这个 IIFE 函数体【逐字不变】；它原来给外层的 `initFontZoom` 赋值，
// 现在那个声明一起搬了进来，工厂最后把它返回。依赖显式列出：稳定的是函数 / 初始化后不再变的绑定，
// 可变状态（vblocks）经 deps 的 getter 惰性读取。
import { $ } from "./dom.mjs";
import { swallow } from "./swallow.mjs";

export function createFontZoom(deps) {
  const { editor, preview, editorHl, scheduleRenderVisible, measureEditorFont, computeEditorMap, buildPreviewBlockY } = deps;
  let initFontZoom = null;
  (function () {
    const EZ_BASE = 14, PZ_BASE = 16;   // 基准字号（px），与 #editor/#preview CSS 一致
    const STEP = 0.1, ZMIN = 0.5, ZMAX = 2.5;
    let ez = 1, pz = 1;                 // 编辑器/预览 倍率
    const clampZ = (v) => (v < ZMIN ? ZMIN : v > ZMAX ? ZMAX : v);

    function applyEditor() {
      const px = EZ_BASE * ez;
      editor.style.fontSize = px + "px";
      if (editorHl) editorHl.style.fontSize = px + "px";   // BUG-056：AI 选区覆盖层同步
      const lvl = $("ez-lvl"); if (lvl) lvl.textContent = Math.round(ez * 100) + "%";
      measureEditorFont();           // 重测单字符宽/行高（measureEditorFont 已改为读 #editor 实际字号）
      computeEditorMap();            // 重算每行字符数/视觉行映射，否则滚动同步偏
      try { localStorage.setItem("md-editor-zoom", String(ez)); } catch (e) { swallow("applyEditor#1", e); }
    }
    function applyPreview() {
      preview.style.fontSize = (PZ_BASE * pz) + "px";
      const lvl = $("pz-lvl"); if (lvl) lvl.textContent = Math.round(pz * 100) + "%";
      buildPreviewBlockY();          // 非虚拟化：重测块顶 Y 缓存；虚拟化由 scheduleRenderVisible 刷新
      if (deps.vblocks.length) scheduleRenderVisible();
      try { localStorage.setItem("md-preview-zoom", String(pz)); } catch (e) { swallow("applyPreview#1", e); }
    }
    initFontZoom = function () {
      try { ez = clampZ(parseFloat(localStorage.getItem("md-editor-zoom")) || 1); } catch (_) { ez = 1; }
      try { pz = clampZ(parseFloat(localStorage.getItem("md-preview-zoom")) || 1); } catch (_) { pz = 1; }
      applyEditor(); applyPreview();
    };

    // 按钮事件
    const ezIn = $("ez-in"), ezOut = $("ez-out"), ezLvl = $("ez-lvl");
    const pzIn = $("pz-in"), pzOut = $("pz-out"), pzLvl = $("pz-lvl");
    if (ezIn) ezIn.onclick = () => { ez = clampZ(+(ez + STEP).toFixed(2)); applyEditor(); };
    if (ezOut) ezOut.onclick = () => { ez = clampZ(+(ez - STEP).toFixed(2)); applyEditor(); };
    if (ezLvl) ezLvl.onclick = () => { ez = 1; applyEditor(); };          // 点百分比标签 → 重置
    if (pzIn) pzIn.onclick = () => { pz = clampZ(+(pz + STEP).toFixed(2)); applyPreview(); };
    if (pzOut) pzOut.onclick = () => { pz = clampZ(+(pz - STEP).toFixed(2)); applyPreview(); };
    if (pzLvl) pzLvl.onclick = () => { pz = 1; applyPreview(); };
  })();
  return initFontZoom;
}
