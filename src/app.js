// @ts-check
"use strict";
// 纯逻辑模块（阶段 1.2 抽出）：这些名字在下面的 IIFE 里照常使用，来源从『同作用域里的函数』变为『模块导入』。
import { dirOf, baseName, relPath } from "./core/paths.mjs";
import { escapeHtml } from "./core/html.mjs";
import { TEX_ESC_MAP, texEsc, parseCiteInner, texColor, texEscText, texInline, detectTexLangs } from "./core/latex.mjs";
import { scanWikilinks, findHeadingOffset, resolveWikiPage } from "./core/wikilink.mjs";
import { UNDO_BYTE_BUDGET, trimUndoBytes } from "./core/undo-budget.mjs";
import { imgRefAfterSave } from "./core/img-ref.mjs";
import { I18N, RTL_LANGS, t, getLang, setCurLang } from "./i18n/index.mjs";
import { toast } from "./ui/toast.mjs";
import { $, $input, $textarea, $select, $button } from "./ui/dom.mjs";
import { swallow, swallowedReport } from "./ui/swallow.mjs";
import { createAiModule } from "./ai/index.mjs";
import { createMenuDispatcher } from "./menu/index.mjs";
import { createHelp } from "./ui/help.mjs";
import { createCodeMirrorEditor } from "./editor/cm-setup.mjs";
import { createWorkspace } from "./workspace/index.mjs";
import { createRenderPostprocess } from "./render/postprocess.mjs";
import { createRenderState } from "./render/state.mjs";
import { createTabModule } from "./tabs/index.mjs";
import { createWindowSkeleton } from "./render/skeleton.mjs";
import { createWindowedRender } from "./render/windowed.mjs";
import { createRenderPipeline } from "./render/index.mjs";
import { createPreviewVirtualization } from "./render/virtualization.mjs";
import { createImageInput } from "./editor/image-input.mjs";
import { createClickSync } from "./sync/click.mjs";
import { createSearchReplace } from "./editor/search.mjs";
import { createScrollSync } from "./sync/index.mjs";
import { createDraftStore } from "./session/drafts.mjs";
import { createPdfExport } from "./export/pdf.mjs";
import { createHtmlMdConvert } from "./export/html-md.mjs";
import { createNavHistory } from "./editor/nav-history.mjs";
import { createEditHelpers } from "./editor/edit-helpers.mjs";
import { createStats } from "./ui/stats.mjs";
import { createCitations } from "./render/citations.mjs";
import { createWikilinkRenderer } from "./render/wikilinks.mjs";
import { createLatexExport } from "./export/latex.mjs";
import { createImageViewer } from "./ui/image-viewer.mjs";
import { createFontZoom } from "./ui/font-zoom.mjs";
(function () {
  // 取元素工具在 src/ui/dom.mjs（$ / $input / $textarea / $select / $button）。
  // 被"有意吞掉"的异常统一走 src/ui/swallow.mjs 的 swallow()（按调用点计数，行为不变）；AI 模块也用它。
  // 编辑器后端：CodeMirror 6 是唯一后端（textarea 路径已于 Phase 4 移除）。
  // cm = EditorView；editor = 以 cm.scrollDOM 为基元素的适配器（模拟 textarea 子集，下游调用无需感知，见 cmAdapter）。
  // 像素↔偏移映射直接走 cm.posAtCoords / coordsAtPos（不存在旧的 yprobe 镜像层）。
  const editorInputListeners = new Set();
  /** @type {import("@codemirror/view").EditorView | null} */
  let cm = null;
  // CM 搜索高亮（Phase 3.2）：StateEffect 触发 + StateField 持有匹配区间 → Decoration.mark，画在 CM
  // 内容里（替代 #editor-hl 覆盖层）。覆盖层是独立 div、与 CM 的 .cm-content 折行/坐标有细微差，
  // 导致高亮块"差一两格"；CM 原生 Decoration 与文本像素对齐，根治。
  // 注：JS 文件里 `define<T>(…)` 会被解析成比较运算，写不了泛型实参；改用 JSDoc 标注 spec / 返回值类型。
  const setSearchMarks = window.CM && CM.StateEffect ? /** @type {SetSearchMarksEffect} */ (CM.StateEffect.define()) : null;
  const searchMarkField = window.CM && CM.StateField ? CM.StateField.define(/** @type {SearchMarkSpec} */ ({
    create: () => [],
    update: (val, tr) => { for (const e of tr.effects) if (e.is(setSearchMarks)) return e.value; return val; },
    provide: (f) => CM.EditorView.decorations.from(f, (marks) => {
      if (!marks || !marks.length) return CM.Decoration.set([]);
      return CM.Decoration.set(marks.map((m) => CM.Decoration.mark({ class: "search-mark" + (m.current ? " current" : "") }).range(m.start, m.end)), true);
    }),
  })) : null;
  // AI 选区/光标可视化（CM 原生 Decoration，替代 #editor-hl 覆盖层）：有选区→mark 高亮；
  // 无选区（插入模式）→widget 画零宽闪烁竖线（.ai-sel:empty）。画在 .cm-content 里、随内容滚动、像素对齐，
  // 不受 #editor-hl(textarea 几何) 与 CM 不一致影响（CM 迁移后 #editor-hl 已不对齐 CM，旧法失效）。
  const setAiSel = window.CM && CM.StateEffect ? /** @type {SetAiSelEffect} */ (CM.StateEffect.define()) : null;
  const AiCaretWidget = window.CM && CM.WidgetType ? class extends CM.WidgetType {
    toDOM() { const s = document.createElement("span"); s.className = "ai-sel"; return s; }
    ignoreEvent() { return true; }
  } : null;
  const aiSelField = window.CM && CM.StateField ? CM.StateField.define(/** @type {AiSelSpec} */ ({
    create: () => null,
    update: (val, tr) => { for (const e of tr.effects) if (e.is(setAiSel)) return e.value; return val; },
    provide: (f) => CM.EditorView.decorations.from(f, (sel) => {
      if (!sel) return CM.Decoration.set([]);
      if (sel.start !== sel.end) return CM.Decoration.set([CM.Decoration.mark({ class: "ai-sel" }).range(sel.start, sel.end)]);
      return CM.Decoration.set([CM.Decoration.widget({ widget: new AiCaretWidget(), side: -1 }).range(sel.start)]);
    }),
  })) : null;
  if (typeof window !== "undefined") window.__aiSelTest = (s, e) => { if (cm && setAiSel) cm.dispatch({ effects: setAiSel.of(s == null ? null : { start: s | 0, end: (e == null ? s : e) | 0 }) }); }; // 调试/测试：画/清 AI 光标选区可视化
  /** @type {EditorAdapter} */
  let editor;
  // ---------- CodeMirror 编辑器装配：见 src/editor/cm-setup.mjs ----------
  const { createCMEditor, cmAdapter } = createCodeMirrorEditor({ get editorInputListeners() { return editorInputListeners; }, get searchMarkField() { return searchMarkField; }, get aiSelField() { return aiSelField; }, get renderState() { return renderState; } });
  // 启动保护：CM 核心（vendor/codemirror.js → window.CM）必须先于 app.js 加载。
  // 若构建漏了 codemirror.js（如打包增量遗漏 / vendor 未同步），此处给出明确报错，
  // 而非让 createCMEditor 内部抛 "CM is not defined" 静默中断 IIFE → 工具栏绑定全不执行
  // → 表现为"工具栏点击全无反应"且控制台无任何提示，极难定位。
  if (!window.CM) {
    const box = document.getElementById("startup-fatal") || (() => {
      const d = document.createElement("div");
      d.id = "startup-fatal";
      d.style.cssText = "position:fixed;inset:0;display:flex;align-items:center;justify-content:center;padding:32px;background:#fff5f5;color:#9b1c1c;font:15px/1.7 -apple-system,'Segoe UI',sans-serif;text-align:center;z-index:2147483647;";
      document.body.appendChild(d);
      return d;
    })();
    box.innerHTML = "<b>MDeX 编辑器核心加载失败</b><br><br>CodeMirror (<code>vendor/codemirror.js</code>) 未加载 —— 安装包不完整（app.js 与 vendor/codemirror.js 版本不匹配）。<br>请重新下载安装包，或将此截图反馈给开发者。";
    return; // 中止 IIFE：阻止后续工具栏绑定（此时绑定也必失败），但已给用户明确反馈
  }
  cm = createCMEditor($("editor")); editor = cmAdapter(cm);
  const preview = $("preview");
  const main = $("main");
  /** @type {HTMLInputElement} */
  const fileInput = /** @type {HTMLInputElement} */ ($("file-input"));

  // Tauri 桥（构建后存在；浏览器中为 null，走降级）
  const T = window.__TAURI__;
  const invoke = (cmd, args) => (T && T.core && T.core.invoke ? T.core.invoke(cmd, args) : Promise.resolve(null));

  // CodeMirror 编辑器的创建 / 列选择 / textarea 适配器：见 src/editor/cm-setup.mjs（接线在上方编辑器创建语句之前）
  const isTauri = !!(T && T.core && T.core.invoke);

  // 当前窗口 label（"main" / "file-N" / "mermaid-N"）。用于草稿图片目录按窗口隔离（D3），
  // 避免两个窗口的 tabId=1 草稿写到同一 <cache>/mdex_draft_images/1/ 互相覆盖/删除。
  // 字符已做白名单清洗（label 本身仅含字母数字与连字符，清洗仅为防御性，防拼进文件路径）。
  let winLabel = "main";
  if (isTauri && T) {
    try {
      const m = T.window || (T.webviewWindow || {});
      const w = m.getCurrentWindow ? m.getCurrentWindow()
        : (m.getCurrentWebviewWindow ? m.getCurrentWebviewWindow() : null);
      if (w && w.label) winLabel = String(w.label).replace(/[^A-Za-z0-9_-]/g, "_") || "main";
    } catch (e) { swallow("toplevel#8", e); }
  }

  /**
   * 标签对象契约（E3：把散落各处的字段集中为单一类型定义，编辑器/重构时 catch 字段拼写/类型错误）。
   * @typedef {Object} Tab
   * @property {number} id
   * @property {string} name
   * @property {string} path        绝对路径，草稿为空串
   * @property {string} dir         文件所在目录，草稿为空串
   * @property {string} content     编辑器文本
   * @property {("md"|"html")} type
   * @property {boolean} dirty
   * @property {number} scrollTop
   * @property {number} selStart
   * @property {number} selEnd
   * @property {string} bibText
   * @property {{kind: string, ver: number}|null} sample
   * @property {string|null} imgDir
   * @property {string|null} imgSub
   * @property {number|null} [mtime] 磁盘 mtime 基线（D8 外部修改检测）
   */
  /** @type {Tab[]} */
  let tabs = [];
  let activeId = null;           // 当前激活标签 id
  let nextId = 1;
  // 本地图片绝对路径 -> data URL(Promise) 的 LRU 缓存（避免每次渲染重新读取；C5 限容量防长会话膨胀）。
  const IMG_CACHE_CAP = 200;
  const imgCache = new Map();     // Map 保留插入序：访问时 delete+set 提到末尾=MRU，淘汰取 keys().next()=最旧
  function imgCacheSet(key, val) {
    if (imgCache.has(key)) imgCache.delete(key);
    imgCache.set(key, val);
    while (imgCache.size > IMG_CACHE_CAP) {
      const oldest = imgCache.keys().next().value;
      if (oldest === undefined) break;
      imgCache.delete(oldest);
    }
  }
  function imgCacheGet(key) {
    if (!imgCache.has(key)) return undefined;
    const v = imgCache.get(key);
    imgCache.delete(key); imgCache.set(key, v); // 访问即提到末尾=MRU
    return v;
  }
  let syncScroll = true;
  let renderTimer = null;
  /** @returns {Tab|null} */
  const activeTab = () => tabs.find((x) => x.id === activeId) || null;
  let isFileWindow = false; // 本窗口是否为 OS 双击文件而开的独立窗口（是→不持久化会话、不恢复）
  let isViewerWindow = false; // 本窗口是否为 mermaid 查看器（是→绝不拦截关闭、不恢复会话）
  let appVersion = ""; // 应用版本号（init 时从后端 app_version 取，编译期来自 Cargo.toml；帮助文档动态显示）

  /* ---------- Markdown 配置 ---------- */
  if (window.marked) marked.setOptions({ gfm: true, breaks: false });


  /* ---------- 渲染 ---------- */
  // 关键：在交给 marked 之前先把公式抽出来。否则 marked 的反斜杠转义会吃掉
  // \( \) \[ \] \, \; \! 等符号，导致 LaTeX 被破坏、KaTeX 无法识别。
  // 占位符用零宽字符包裹的唯一 token，marked 与 DOMPurify 都不会改动它。
  /* ---------- 国际化（界面语言切换）---------- */
  // 文案数据、当前语言状态与 t() 都在 src/i18n/index.mjs（模块导入，见文件顶部）；这里只剩"切换语言后刷新界面"的编排。
  function setLang(lang) {
    lang = setCurLang(lang);   // 不存在的语言回落 zh
    try { localStorage.setItem("md-lang", lang); } catch (e) { swallow("setLang#1", e); }
    applyLang();
    if (isTauri) invoke("change_language", { lang }).catch((e) => swallow("setLang#2", e));
    scheduleRender();
  }
  function applyLang() {
    document.documentElement.lang = getLang();
    // RTL：阿拉伯语、乌尔都语等从右向左语言设 <html dir="rtl">，正文/标题/列表自动右起排版、项目符号落最右；
    // 代码块/行内代码/LaTeX 公式等内嵌 LTR 内容由样式表局部强制 direction:ltr（双向孤岛），不被整体镜像。
    // 中文/英文/日韩等其余语言保持 dir="ltr"。逻辑边距一律用 inline-start/inline-end（见样式表）。
    document.documentElement.dir = RTL_LANGS.has(getLang()) ? "rtl" : "ltr";
    document.querySelectorAll("[data-i18n]").forEach((el) => { el.textContent = t(el.getAttribute("data-i18n")); });
    document.querySelectorAll("[data-i18n-title]").forEach((el) => { /** @type {HTMLElement} */(el).title = t(el.getAttribute("data-i18n-title")); });
    document.querySelectorAll("[data-i18n-ph]").forEach((el) => { /** @type {HTMLInputElement} */(el).placeholder = t(el.getAttribute("data-i18n-ph")); });
    refreshDynamicLabels();
    setFileName(activeTab() ? activeTab().name : t("untitled"));
    updateStats();
  }
  function refreshDynamicLabels() {
    $("theme-btn").textContent = document.documentElement.classList.contains("dark") ? t("themeLight") : t("themeDark");
    const cb = $("color-btn"); if (cb) cb.title = colorI18n().color;
    const ni = navI18n();
    const nb = $("nav-back"), nf = $("nav-fwd");
    if (nb) nb.title = ni.back; if (nf) nf.title = ni.fwd;
    // 图查看器按钮多语言标题（全屏态切换为 exitFullscreen；mv-* 元素在主窗口/查看器窗口都存在）
    const mv = mermaidI18n();
    const mvIn = $("mv-in"), mvOut = $("mv-out"), mvReset = $("mv-reset"), mvCenter = $("mv-center"), mvFs = $("mv-fullscreen"), mvClose = $("mv-close"), mvTitle = $("mv-title"), mvHint = $("mv-hint");
    if (mvIn) mvIn.title = mv.zoomIn; if (mvOut) mvOut.title = mv.zoomOut; if (mvReset) mvReset.title = mv.reset;
    if (mvCenter) mvCenter.title = mv.center;
    if (mvClose) mvClose.title = mv.close; if (mvHint) mvHint.textContent = mv.hint; // title 由内容类型设（svg/img）
    const mvMask = $("mermaid-viewer");
    if (mvFs) mvFs.title = (mvMask && mvMask.classList.contains("mv-fs")) ? mv.exitFullscreen : mv.fullscreen;
    // 编辑区/预览区字体缩放按钮多语言标题（百分比标签点击重置）
    const zi = zoomI18n();
    const ezIn = $("ez-in"), ezOut = $("ez-out"), ezLvl = $("ez-lvl"), pzIn = $("pz-in"), pzOut = $("pz-out"), pzLvl = $("pz-lvl");
    if (ezIn) ezIn.title = zi.zoomIn; if (ezOut) ezOut.title = zi.zoomOut; if (ezLvl) ezLvl.title = zi.reset;
    if (pzIn) pzIn.title = zi.zoomIn; if (pzOut) pzOut.title = zi.zoomOut; if (pzLvl) pzLvl.title = zi.reset;
    refreshViewLabel();
  }

  function extractMath(src) {
    const store = [];
    const PH = (i) => "\u200bMATH" + i + "\u200b";
    // 1) 块级：$$...$$ 与 \[...\]（可跨行）
    src = src.replace(/\$\$([\s\S]+?)\$\$|\\\[([\s\S]+?)\\\]/g, (m, a, b) => {
      store.push({ display: true, tex: (a != null ? a : b).replace(/^\s+|\s+$/g, "") });
      return PH(store.length - 1);
    });
    // 2) 行内：$...$ 与 \(...\)（不跨行；$ 内首尾不得为空格，避免货币误伤）
    src = src.replace(/\$([^\n$]+?)\$|\\\(([\s\S]+?)\\\)/g, (m, a, b) => {
      if (a != null && /^\s|\s$/.test(a)) return m;
      store.push({ display: false, tex: (a != null ? a : b).replace(/^\s+|\s+$/g, "") });
      return PH(store.length - 1);
    });
    return { src, store, PH };
  }

  // ---------- 文献引用（BibTeX，numeric / unsrt 风格）----------：见 src/render/mjs ----------
  const citations = createCitations({  });
  const { buildBibDB, extractEmbeddedBib, scanCitations, renderCitations } = citations;   // 函数；可变状态（lastBibOrder）经 xxx 读取
  // ---------- 工作区（Phase 1b）：文件夹侧栏 + 跨文件 wikilink + 反向链接：见 src/workspace/index.mjs ----------
  const { ws, openWorkspace, closeWorkspace, toggleWorkspace, menuOpenFolder, restoreWorkspace, refreshSbActive, renderSbLinks, refreshWikiIndex, jumpToWikiPage, initWorkspaceUi } = createWorkspace({ get invoke() { return invoke; }, get isTauri() { return isTauri; }, get activeTab() { return activeTab; }, get scheduleRender() { return scheduleRender; }, get openPath() { return openPath; }, get dir() { return dir; } });
  // ---------- 渲染后处理：KaTeX 长公式折行 + 代码块懒高亮：见 src/render/postprocess.mjs ----------
  const renderPostprocess = createRenderPostprocess({ get preview() { return preview; } });
  const { wrapDisplayMath, highlightCodeLazy } = renderPostprocess;   // 函数；可变状态（hljsObserver）经 renderPostprocess.xxx 访问
  /* ---------- 大文档渲染共享状态：见 src/render/state.mjs ---------- */
  // 窗口化渲染 / 全文骨架 / 同步滚动 / 预览虚拟化共用的可变状态，合并成一个对象；各模块经 deps 的 getter / setter 访问。
  const renderState = createRenderState();

  // ---------- 文档内 Wikilink 占位符还原：见 src/render/wikilinks.mjs ----------
  const renderWikilinks = createWikilinkRenderer({ get activeTab() { return activeTab; }, get ws() { return ws; }, get t() { return t; } });
  // ---------- mermaid（流程图/时序图等）----------：见 src/render/index.mjs ----------
  const renderPipeline = createRenderPipeline({ get editor() { return editor; }, get activeTab() { return activeTab; }, get extractMath() { return extractMath; }, get buildBibDB() { return buildBibDB; }, get extractEmbeddedBib() { return extractEmbeddedBib; }, get scanCitations() { return scanCitations; }, get renderCitations() { return renderCitations; }, get renderWikilinks() { return renderWikilinks; }, get previewDirty() { return renderState.previewDirty; }, set previewDirty(v) { renderState.previewDirty = v; }, get srcBlockOffsets() { return renderState.srcBlockOffsets; }, set srcBlockOffsets(v) { renderState.srcBlockOffsets = v; }, get winStart() { return renderState.winStart; }, set winStart(v) { renderState.winStart = v; }, get winEnd() { return renderState.winEnd; }, set winEnd(v) { renderState.winEnd = v; }, get winSkel() { return renderState.winSkel; }, set winSkel(v) { renderState.winSkel = v; }, get winPrefix() { return renderState.winPrefix; }, set winPrefix(v) { renderState.winPrefix = v; }, get renderWindow() { return renderWindow; }, get renderIntoPreview() { return renderIntoPreview; }, get updateStats() { return updateStats; }, get curViewMode() { return curViewMode; }, get computeEditorMap() { return computeEditorMap; } });
  const { initMermaid, cleanupMermaidTemp, renderMermaidInHtml, render } = renderPipeline;   // 函数；可变状态（renderGen, mermaidReady, mermaidSeq）经 renderPipeline.xxx 访问
  // ---------- 大文档窗口化渲染（方案A）----------：见 src/render/windowed.mjs ----------
  const { expandToBlockBounds, lineOfOffset, runWindowPipeline, mountSliceBlocks, renderWindow, updateWindowPos, scheduleWindowRecenter, renderMathAuto, renderIntoPreview } = createWindowedRender({ get cm() { return cm; }, get editor() { return editor; }, get preview() { return preview; }, get isTauri() { return isTauri; }, get activeTab() { return activeTab; }, get extractMath() { return extractMath; }, get buildBibDB() { return buildBibDB; }, get extractEmbeddedBib() { return extractEmbeddedBib; }, get scanCitations() { return scanCitations; }, get renderCitations() { return renderCitations; }, get renderWikilinks() { return renderWikilinks; }, get wrapDisplayMath() { return wrapDisplayMath; }, get highlightCodeLazy() { return highlightCodeLazy; }, get srcBlockOffsets() { return renderState.srcBlockOffsets; }, set srcBlockOffsets(v) { renderState.srcBlockOffsets = v; }, get winStart() { return renderState.winStart; }, set winStart(v) { renderState.winStart = v; }, get winEnd() { return renderState.winEnd; }, set winEnd(v) { renderState.winEnd = v; }, get winRecenterRaf() { return renderState.winRecenterRaf; }, set winRecenterRaf(v) { renderState.winRecenterRaf = v; }, get winRenderActive() { return renderState.winRenderActive; }, set winRenderActive(v) { renderState.winRenderActive = v; }, get cmGestureActive() { return renderState.cmGestureActive; }, get winSkel() { return renderState.winSkel; }, get renderPipeline() { return renderPipeline; }, get renderMermaidInHtml() { return renderMermaidInHtml; }, get previewVirtualization() { return previewVirtualization; }, get VIRT_THRESHOLD() { return VIRT_THRESHOLD; }, get vSetup() { return vSetup; }, get vClear() { return vClear; }, get buildWinSkelByLines() { return buildWinSkelByLines; }, get winSetup() { return winSetup; }, get winMeasuresFill() { return winMeasuresFill; }, get updateWindowSpacers() { return updateWindowSpacers; }, get renderVisible() { return renderVisible; }, get resolveImages() { return resolveImages; }, get updateStats() { return updateStats; }, get scrollSync() { return scrollSync; }, get buildPreviewBlockY() { return buildPreviewBlockY; }, get previewOffsetToY() { return previewOffsetToY; }, get editorYToOff() { return editorYToOff; }, get markPvProg() { return markPvProg; }, get setPvScroll() { return setPvScroll; }, get searchBar() { return searchBar; }, get highlightPreview() { return highlightPreview; }, get syncViewerWindows() { return syncViewerWindows; } });
  // ---------- 预览虚拟化（大文档）---------- */：见 src/render/virtualization.mjs ----------
  const previewVirtualization = createPreviewVirtualization({ get preview() { return preview; }, get hljsObserver() { return renderPostprocess.hljsObserver; } });
  const { VIRT_THRESHOLD, vRecomputePrefix, vSetup, vClear } = previewVirtualization;   // 函数；可变状态（lastFullHtml, vblocks, vheights, vprefix, vRangeStart, vRangeEnd, vScrollRaf, vSpacerTop, vContent, vSpacerBottom）经 previewVirtualization.xxx 访问
  // ---------- 窗口化全文 spacer 骨架（大文档预览连续滚到文末，Phase1 MVP）----------：见 src/render/skeleton.mjs ----------
  const { buildWinSkelByLines, winPrefixOf, winYToOff, winOffToY, winSetup, winMeasuresFill, updateWindowSpacers, scheduleWindowLazyParse, renderWindowLazyAtEditor, scheduleEditorLazyParse, renderVisible, scheduleRenderVisible, resolveImages, scheduleRender } = createWindowSkeleton({ get editor() { return editor; }, get preview() { return preview; }, get invoke() { return invoke; }, get isTauri() { return isTauri; }, get imgCache() { return imgCache; }, get imgCacheSet() { return imgCacheSet; }, get imgCacheGet() { return imgCacheGet; }, get renderTimer() { return renderTimer; }, set renderTimer(v) { renderTimer = v; }, get activeTab() { return activeTab; }, get wrapDisplayMath() { return wrapDisplayMath; }, get srcBlockOffsets() { return renderState.srcBlockOffsets; }, set srcBlockOffsets(v) { renderState.srcBlockOffsets = v; }, get winStart() { return renderState.winStart; }, set winStart(v) { renderState.winStart = v; }, get winEnd() { return renderState.winEnd; }, set winEnd(v) { renderState.winEnd = v; }, get winRenderActive() { return renderState.winRenderActive; }, set winRenderActive(v) { renderState.winRenderActive = v; }, get winSkel() { return renderState.winSkel; }, set winSkel(v) { renderState.winSkel = v; }, get winPrefix() { return renderState.winPrefix; }, set winPrefix(v) { renderState.winPrefix = v; }, get winSkelDocLen() { return renderState.winSkelDocLen; }, set winSkelDocLen(v) { renderState.winSkelDocLen = v; }, get winLazyRaf() { return renderState.winLazyRaf; }, set winLazyRaf(v) { renderState.winLazyRaf = v; }, get renderPipeline() { return renderPipeline; }, get render() { return render; }, get expandToBlockBounds() { return expandToBlockBounds; }, get lineOfOffset() { return lineOfOffset; }, get runWindowPipeline() { return runWindowPipeline; }, get mountSliceBlocks() { return mountSliceBlocks; }, get updateWindowPos() { return updateWindowPos; }, get renderMathAuto() { return renderMathAuto; }, get previewVirtualization() { return previewVirtualization; }, get vRecomputePrefix() { return vRecomputePrefix; }, get markDirty() { return markDirty; }, get saveDraft() { return saveDraft; }, get scrollSync() { return scrollSync; }, get buildPreviewBlockY() { return buildPreviewBlockY; }, get previewOffsetToY() { return previewOffsetToY; }, get previewYToOffDom() { return previewYToOffDom; }, get editorYToOff() { return editorYToOff; }, get tr() { return tr; }, get setPvScroll() { return setPvScroll; }, get searchBar() { return searchBar; }, get highlightPreview() { return highlightPreview; }, get syncViewerWindows() { return syncViewerWindows; } });
  // ---------- 统计：见 src/ui/stats.mjs ----------
  const { updateStats, updateCursor } = createStats({ get editor() { return editor; }, get activeTab() { return activeTab; } });
  // ---------- 编辑辅助：见 src/editor/edit-helpers.mjs ----------
  const { wrapSelection, MD } = createEditHelpers({ get editor() { return editor; }, get scheduleRender() { return scheduleRender; }, get commitUndo() { return commitUndo; }, get pickImage() { return pickImage; } });
  // ---------- 前进/返回：统一导航历史（文档/标签跳转 + 文件内光标位置）----------：见 src/editor/nav-history.mjs ----------
  const { navPush, navPrune, commitUndo, resetUndo, replaceRange } = createNavHistory({ get editor() { return editor; }, get isTauri() { return isTauri; }, get tabs() { return tabs; }, get activeId() { return activeId; }, get activeTab() { return activeTab; }, get toggleWorkspace() { return toggleWorkspace; }, get scheduleRender() { return scheduleRender; }, get switchTab() { return switchTab; }, get markEdProg() { return markEdProg; } });
  /* ---------- 文件名 / 视图 ---------- */
  function setFileName(name) {
    const tab = activeTab();
    const n = name || t("untitled");
    if (tab) tab.name = n;
    document.title = n + " — MDeX";
    renderTabs();
  }
  // 视图模式轮换按钮：分屏 → 仅编辑 → 仅预览 → 分屏
  const VIEW_MODES = ["split", "editor", "preview"];
  let curViewMode = "split";
  function refreshViewLabel() {
    const vm = $("view-mode");
    if (!vm) return;
    vm.textContent = curViewMode === "split" ? t("split")
      : curViewMode === "editor" ? t("editorOnly") : t("previewOnly");
  }
  function setViewMode(mode) {
    clearTimeout(renderTimer); // C10: 切视图模式时取消待渲染（下方按需直接 render()）
    const wasEditor = curViewMode === "editor";
    curViewMode = mode;
    main.classList.remove("view-split", "view-editor", "view-preview");
    main.classList.add("view-" + mode);
    refreshViewLabel();
    // 从「仅编辑」切回含预览的视图，且预览曾被跳过时，补一次渲染
    if (wasEditor && mode !== "editor" && renderState.previewDirty) render();
  }
  $("view-mode").addEventListener("click", () => {
    const idx = VIEW_MODES.indexOf(curViewMode);
    setViewMode(VIEW_MODES[(idx + 1) % VIEW_MODES.length]);
  });

  /* ---------- AI 改写：见 src/ai/index.mjs ----------
   * 模块在创建时需要的外层依赖在这里【显式列出】。可变状态用 getter 惰性读取；其余是函数声明或初始化后不再变的绑定。 */
  createAiModule({
    cm,
    get setAiSel() { return setAiSel; },
    get editor() { return editor; },
    get preview() { return preview; },
    get invoke() { return invoke; },
    get renderMermaidInHtml() { return renderMermaidInHtml; },
    get render() { return render; },
    get renderMathAuto() { return renderMathAuto; },
    get scheduleRender() { return scheduleRender; },
    get replaceRange() { return replaceRange; },
    get renderEditorHighlight() { return renderEditorHighlight; },
    t,
    get toast() { return toast; },
    get winLabel() { return winLabel; },
    get curViewMode() { return curViewMode; },
  });

  function toggleTheme() {
    const dark = !document.documentElement.classList.contains("dark");
    document.documentElement.classList.toggle("dark", dark);
    try { localStorage.setItem("md-theme", dark ? "dark" : "light"); } catch (e) { swallow("toggleTheme#1", e); }
    refreshDynamicLabels();
    // mermaid 主题跟随：重新初始化并重渲（SVG 配色是渲染时烘焙的，需重渲才更新）
    initMermaid();
    scheduleRender();
  }
  $("theme-btn").addEventListener("click", toggleTheme);
  // 同步滚动开关（工具栏按钮已移除，由菜单「同步滚动」调用）
  function toggleSync() {
    syncScroll = !syncScroll;
    refreshDynamicLabels();
  }

  /* ---------- 文件操作 ---------- */

  // ---------- 多标签页：见 src/tabs/index.mjs ----------
  const { withoutDirty, SAMPLE_VER, createTab, fileTypeOf, renderTabs, switchTab, markDirty, newFile, confirmCloseDialog, recordMtime, closeFile, openFile, readBrowser, loadBib, unloadBib, openCiteExample, openMermaidExample, openWikiExample, openMdexExample, saveFile, saveAs, exportAs } = createTabModule({ get editor() { return editor; }, get fileInput() { return fileInput; }, get invoke() { return invoke; }, get isTauri() { return isTauri; }, get tabs() { return tabs; }, get activeId() { return activeId; }, set activeId(v) { activeId = v; }, get nextId() { return nextId; }, set nextId(v) { nextId = v; }, get renderTimer() { return renderTimer; }, get activeTab() { return activeTab; }, get buildBibDB() { return buildBibDB; }, get extractEmbeddedBib() { return extractEmbeddedBib; }, get scanCitations() { return scanCitations; }, get renderCitations() { return renderCitations; }, get renderWikilinks() { return renderWikilinks; }, get ws() { return ws; }, get openWorkspace() { return openWorkspace; }, get refreshSbActive() { return refreshSbActive; }, get renderSbLinks() { return renderSbLinks; }, get refreshWikiIndex() { return refreshWikiIndex; }, get render() { return render; }, get scheduleRender() { return scheduleRender; }, get updateStats() { return updateStats; }, get updateCursor() { return updateCursor; }, get navPush() { return navPush; }, get navPrune() { return navPrune; }, get resetUndo() { return resetUndo; }, get htmlToMd() { return htmlToMd; }, get buildStandaloneHtml() { return buildStandaloneHtml; }, get openPath() { return openPath; }, get exportPdfVector() { return exportPdfVector; }, get mdToLatex() { return mdToLatex; }, get renderMermaidForLatex() { return renderMermaidForLatex; }, get buildTexBibliography() { return buildTexBibliography; }, get saveDraft() { return saveDraft; }, get markEdProg() { return markEdProg; }, get clickSync() { return clickSync; }, get imgI18n() { return imgI18n; }, get appIconPath() { return appIconPath; }, get getSampleDoc() { return getSampleDoc; } });
  // ---------- HTML ↔ Markdown 转换（档位二）---------- */：见 src/export/html-md.mjs ----------
  const { htmlToMd, buildStandaloneHtml, convertToMd, convertToHtml } = createHtmlMdConvert({ get editor() { return editor; }, get activeTab() { return activeTab; }, get render() { return render; }, get renderTabs() { return renderTabs; } });
  // ---------- 图片：选择 / 粘贴 / 拖拽：见 src/editor/image-input.mjs ----------
  const { pickImage, insertImages } = createImageInput({ get editor() { return editor; }, get fileInput() { return fileInput; }, get scheduleRender() { return scheduleRender; } , get isTauri() { return isTauri; }, get invoke() { return invoke; }, get winLabel() { return winLabel; }, get activeTab() { return activeTab; } });
  /* ---------- 拖拽（.md 打开 / 图片插入）---------- */
  let dragCnt = 0;
  window.addEventListener("dragenter", (e) => { e.preventDefault(); dragCnt++; document.body.classList.add("dragging"); });
  window.addEventListener("dragover", (e) => e.preventDefault());
  window.addEventListener("dragleave", () => { if (--dragCnt <= 0) { dragCnt = 0; document.body.classList.remove("dragging"); } });
  window.addEventListener("drop", (e) => {
    e.preventDefault(); dragCnt = 0; document.body.classList.remove("dragging");
    if (isTauri) return; // Tauri 由原生 DragDropEvent → "file-drop" 事件处理（HTML5 拿不到文件路径）
    const files = Array.from(e.dataTransfer && e.dataTransfer.files || []);
    const md = files.find((f) => /\.(md|markdown|txt|html?|xhtml)$/i.test(f.name));
    if (md) { readBrowser(md); return; }
    const imgs = files.filter((f) => /^image\//.test(f.type));
    if (imgs.length) insertImages(imgs);
  });

  /* ---------- Tauri 原生文件拖入（WKWebView HTML5 drop 拿不到路径，走原生事件）----------
     文档（.md/.txt/.html…）→ 新标签打开；图片 → 插入对该图片的【引用】（相对路径优先，无目录时用绝对路径），
     不再 base64 内嵌，预览由 resolveImages 按文档目录解析渲染。 */
  const DROP_DOC_EXT = /\.(md|markdown|txt|html?|xhtml)$/i;
  const DROP_IMG_EXT = /\.(png|jpe?g|gif|webp|svg|bmp|ico|avif|tiff?)$/i;
  async function openPath(path) {
    try {
      // D4：已被别的窗口占用 → 那个窗口已被 claim_file 置顶并切标签，本窗口不重复打开
      // （防同一文件在两窗口并发存盘互相覆盖）。本窗口已持有或未占用时 claim_file 返回 false。
      if (isTauri && await invoke("claim_file", { path }).catch((e) => swallow("openPath#2", e, false))) return;
      const content = await invoke("read_file_at", { path });
      const dup = tabs.find((x) => x.path === path);
      if (dup) {
        switchTab(dup.id);
      } else {
        const name = baseName(path);
        const tab = createTab({ name, path, dir: dirOf(path), content, type: fileTypeOf(name) });
        switchTab(tab.id);
        toast(t("opened") + tab.name);
        recordMtime(tab); // D8: 记录打开时的磁盘 mtime 作为外部修改检测基线
      }
      // 登记到后端注册表：本窗口持有该文件（之后双击同一文件会置顶本窗口而非开新窗口）
      if (isTauri) invoke("register_file", { path }).catch((e) => swallow("openPath#1", e));
    } catch (e) { toast(t("openFail") + e); }
  }
  // 渲染区点链接 → 解析为本地文件路径并在【新标签页】打开（不替换当前文档）。
  // 目录(./)、失效链接、外链(http 由 opener 处理)、mailto/锚点 不在此处理。
  async function openLinkInNewTab(href) {
    if (!isTauri) return;                 // 浏览器降级：无文件访问能力
    const at = activeTab();
    const baseDir = at ? (at.dir || "") : "";
    let path = null;
    try { path = await invoke("resolve_doc_link", { baseDir, href }); } catch (_) { path = null; }
    if (!path) return;                    // 解析不到已存在文件 → 忽略（不导航、不报错）
    await openPath(path);                 // openPath 内置去重(同 path 切到已有标签) + 新标签 + 导航记录
  }
  function insertImageRef(path) {
    const tab = activeTab();
    const alt = baseName(path).replace(/\.[^.]+$/, "");
    const ref = (tab && tab.dir) ? relPath(tab.dir, path) : path;
    const md = `![${alt}](${ref})\n\n`;
    const s = editor.selectionStart;
    editor.value = editor.value.slice(0, s) + md + editor.value.slice(s);
    editor.setSelectionRange(s + md.length, s + md.length);
  }
  async function handleDropPaths(paths) {
    document.body.classList.remove("dragging"); dragCnt = 0;
    // 拖入文件夹 → 开工作区（Phase 1b）。单一路径且无扩展名按目录探测，交给后端判定
    const dirs = paths.filter((p) => !/\.[a-z0-9]{1,8}$/i.test(p.replace(/[\\/]$/, "")));
    if (dirs.length && isTauri) {
      for (const d of dirs) {
        try { if (await invoke("path_exists", { path: d })) { await openWorkspace(d); continue; } } catch (e) { swallow("handleDropPaths#1", e); }
        await openPath(d).catch((e) => swallow("handleDropPaths#2", e));   // 不是目录 → 当文档打开（原行为）
      }
      paths = paths.filter((p) => !dirs.includes(p));
      if (!paths.length) return;
    }
    const docs = paths.filter((p) => DROP_DOC_EXT.test(p));
    const imgs = paths.filter((p) => DROP_IMG_EXT.test(p));
    for (const p of docs) await openPath(p);   // 先打开文档
    if (imgs.length) { imgs.forEach(insertImageRef); scheduleRender(); toast(t("insImgPre") + imgs.length + t("insImgSuf")); }
  }

  // ---------- 另存为 PDF（离线：预览 DOM → html2canvas-pro → jsPDF 多页）---------- */：见 src/export/pdf.mjs ----------
  const { exportPdfVector } = createPdfExport({ get preview() { return preview; }, get invoke() { return invoke; }, get imgCache() { return imgCache; }, get imgCacheSet() { return imgCacheSet; }, get imgCacheGet() { return imgCacheGet; }, get activeTab() { return activeTab; }, get wrapDisplayMath() { return wrapDisplayMath; }, get render() { return render; }, get lastFullHtml() { return previewVirtualization.lastFullHtml; }, get vClear() { return vClear; } });
  // ---------- 另存为 LaTeX（Markdown → .tex，尽力转换）---------- */：见 src/export/latex.mjs ----------
  const { mdToLatex, renderMermaidForLatex, buildTexBibliography } = createLatexExport({ get invoke() { return invoke; }, get extractEmbeddedBib() { return extractEmbeddedBib; }, get mermaidReady() { return renderPipeline.mermaidReady; }, set mermaidReady(v) { renderPipeline.mermaidReady = v; }, get mermaidSeq() { return renderPipeline.mermaidSeq; }, set mermaidSeq(v) { renderPipeline.mermaidSeq = v; }, get initMermaid() { return initMermaid; }, get cleanupMermaidTemp() { return cleanupMermaidTemp; } });
  // ---------- 草稿自动保存（IndexedDB 混合 + localStorage 回退）----------：见 src/session/drafts.mjs ----------
  const { IDB_KEY, idbGet, writeDraftNow, saveDraft } = createDraftStore({ get editor() { return editor; }, get winLabel() { return winLabel; }, get tabs() { return tabs; }, get activeId() { return activeId; }, get activeTab() { return activeTab; }, get isFileWindow() { return isFileWindow; }, get dir() { return dir; } });
  /* ---------- 分栏拖拽 ---------- */
  let dragging = false;
  $("gutter").addEventListener("mousedown", () => {
    dragging = true; $("gutter").classList.add("dragging");
    document.body.style.cursor = "col-resize"; document.body.style.userSelect = "none";
  });
  window.addEventListener("mousemove", (e) => {
    if (!dragging) return;
    const rect = main.getBoundingClientRect();
    const pct = Math.min(85, Math.max(15, ((e.clientX - rect.left) / rect.width) * 100));
    main.style.gridTemplateColumns = pct + "% 5px " + (100 - pct) + "%";
  });
  window.addEventListener("mouseup", () => {
    if (dragging) { dragging = false; $("gutter").classList.remove("dragging");
      document.body.style.cursor = ""; document.body.style.userSelect = ""; }
  });

  // ---------- 同步滚动：见 src/sync/index.mjs ----------
  const scrollSync = createScrollSync({ get cm() { return cm; }, get editor() { return editor; }, get preview() { return preview; }, get syncScroll() { return syncScroll; }, get srcBlockOffsets() { return renderState.srcBlockOffsets; }, get winStart() { return renderState.winStart; }, get winEnd() { return renderState.winEnd; }, get winRenderActive() { return renderState.winRenderActive; }, get winSkel() { return renderState.winSkel; }, get vblocks() { return previewVirtualization.vblocks; }, get vprefix() { return previewVirtualization.vprefix; }, get vContent() { return previewVirtualization.vContent; }, get winPrefixOf() { return winPrefixOf; }, get winYToOff() { return winYToOff; }, get winMeasuresFill() { return winMeasuresFill; }, get updateWindowSpacers() { return updateWindowSpacers; }, get scheduleWindowLazyParse() { return scheduleWindowLazyParse; }, get renderWindowLazyAtEditor() { return renderWindowLazyAtEditor; }, get scheduleRenderVisible() { return scheduleRenderVisible; }, get markEdProg() { return markEdProg; } });
  const { measureEditorFont, computeEditorMap, buildPreviewBlockY, previewOffsetToY, previewYToOffDom, editorYToOff, offToEditorY, tr, dir, syncAnchors, scheduleSync, markPvProg, setPvScroll } = scrollSync;   // 函数；可变状态（scrollSrc, scrollReset, pvAnchorUntil, editorLineStarts, editorLH, lastPreviewUser, syncDragPaused / pauseSide）经 xxx 访问——同步滚动的策略状态本身在 src/sync/policy.mjs（syncPolicy）
  // ---------- 搜索替换：见 src/editor/search.mjs ----------
  const searchReplace = createSearchReplace({ get cm() { return cm; }, get setSearchMarks() { return setSearchMarks; }, get editor() { return editor; }, get preview() { return preview; }, get winStart() { return renderState.winStart; }, get winEnd() { return renderState.winEnd; }, get scheduleWindowRecenter() { return scheduleWindowRecenter; }, get scheduleEditorLazyParse() { return scheduleEditorLazyParse; }, get scheduleRender() { return scheduleRender; }, get scrollSync() { return scrollSync; }, get editorYToOff() { return editorYToOff; }, get offToEditorY() { return offToEditorY; }, get tr() { return tr; }, get syncAnchors() { return syncAnchors; }, get scheduleSync() { return scheduleSync; } , get replaceRange() { return replaceRange; } });
  const { searchBar, editorHl, renderEditorHighlight, highlightPreview, openSearch, markEdProg } = searchReplace;   // 函数；可变状态（lastEditorUser）经 xxx 访问
  // ---------- 点击同步：编辑器↔预览（源码偏移量映射，确定性方案）---------- */：见 src/sync/click.mjs ----------
  const clickSync = createClickSync({ get cm() { return cm; }, get editor() { return editor; }, get preview() { return preview; }, get invoke() { return invoke; }, get isTauri() { return isTauri; }, get citations() { return citations; }, get jumpToWikiPage() { return jumpToWikiPage; }, get srcBlockOffsets() { return renderState.srcBlockOffsets; }, get winStart() { return renderState.winStart; }, get winEnd() { return renderState.winEnd; }, get winSkel() { return renderState.winSkel; }, get vblocks() { return previewVirtualization.vblocks; }, get vprefix() { return previewVirtualization.vprefix; }, get vContent() { return previewVirtualization.vContent; }, get winOffToY() { return winOffToY; }, get scheduleWindowLazyParse() { return scheduleWindowLazyParse; }, get renderWindowLazyAtEditor() { return renderWindowLazyAtEditor; }, get updateCursor() { return updateCursor; }, get navPush() { return navPush; }, get openLinkInNewTab() { return openLinkInNewTab; }, get scrollSync() { return scrollSync; }, get previewOffsetToY() { return previewOffsetToY; }, get previewYToOffDom() { return previewYToOffDom; }, get syncAnchors() { return syncAnchors; }, get setPvScroll() { return setPvScroll; }, get searchReplace() { return searchReplace; }, get markEdProg() { return markEdProg; }, get openViewer() { return openViewer; } });
  const { closeCiteJump, syncViewerWindows } = clickSync;   // 函数；可变状态（liveViewers）经 xxx 访问
  /* ---------- 编辑器事件 ---------- */
  editor.addEventListener("input", scheduleRender);
  editor.addEventListener("keyup", updateCursor);
  editor.addEventListener("keydown", (e) => {
    const mod = e.metaKey || e.ctrlKey;
    // 浏览器降级快捷键；Tauri 中由原生菜单（加速键）触发，避免重复
    if (!isTauri && mod) {
      const k = e.key.toLowerCase();
      if (k === "s") { e.preventDefault(); saveFile(); return; }
      if (k === "o") { e.preventDefault(); openFile(); return; }
      if (k === "n") { e.preventDefault(); newFile(); return; }
      if (k === "b") { e.preventDefault(); MD.bold(); return; }
      if (k === "i") { e.preventDefault(); MD.italic(); return; }
      if (k === "k") { e.preventDefault(); MD.link(); return; }
      if (k === "e") { e.preventDefault(); MD.code(); return; }
      if (k === "f") { e.preventDefault(); openSearch(false); return; }
      if (k === "h") { e.preventDefault(); openSearch(true); return; }
    }
    if (e.key === "Tab") {
      e.preventDefault();
      const s = editor.selectionStart, en = editor.selectionEnd;
      replaceRange(s, en, "  "); // Tab 缩进：选区替换为两空格，光标落尾部（replaceRange 语义）
      scheduleRender();
    }
  });

  // ---------- /*：见 src/menu/index.mjs ----------
  const { handleMenu } = createMenuDispatcher({ get T() { return T; }, get invoke() { return invoke; }, get winLabel() { return winLabel; }, get exportAs() { return exportAs; }, get tabs() { return tabs; }, get activeId() { return activeId; }, get isViewerWindow() { return isViewerWindow; }, get setLang() { return setLang; }, get applyLang() { return applyLang; }, get closeWorkspace() { return closeWorkspace; }, get toggleWorkspace() { return toggleWorkspace; }, get menuOpenFolder() { return menuOpenFolder; }, get initMermaid() { return initMermaid; }, get scheduleRender() { return scheduleRender; }, get MD() { return MD; }, get setViewMode() { return setViewMode; }, get toggleTheme() { return toggleTheme; }, get toggleSync() { return toggleSync; }, get switchTab() { return switchTab; }, get newFile() { return newFile; }, get confirmCloseDialog() { return confirmCloseDialog; }, get closeFile() { return closeFile; }, get openFile() { return openFile; }, get loadBib() { return loadBib; }, get unloadBib() { return unloadBib; }, get openCiteExample() { return openCiteExample; }, get openMermaidExample() { return openMermaidExample; }, get openWikiExample() { return openWikiExample; }, get openMdexExample() { return openMdexExample; }, get saveFile() { return saveFile; }, get saveAs() { return saveAs; }, get convertToMd() { return convertToMd; }, get convertToHtml() { return convertToHtml; }, get handleDropPaths() { return handleDropPaths; }, get writeDraftNow() { return writeDraftNow; }, get openSearch() { return openSearch; }, get openHelp() { return openHelp; } });
  /* ---------- 键盘快捷键（每窗独立）----------
     多窗口下：菜单加速键经应用级 on_menu_event 派发，目标窗口判定不可靠（会作用到错误/全部窗口）。
     改为在前端监听 keydown——每个 webview 各自独立，按键只在本窗口触发，天然窗口隔离、绝不串窗。
     菜单栏的加速键已全部移除（改 None），故按键直达 webview 而不被菜单拦截；菜单项本身仍可鼠标点击。
  */
  const SHORTCUT_TO_MENU = {
    n: "new", o: "open", w: "close-file", s: "save",
    b: "bold", i: "italic", e: "code", k: "link", f: "find", h: "replace",
  };
  document.addEventListener("keydown", (e) => {
    if (!isTauri) return; // 浏览器模式由 editor 内的 !isTauri 降级快捷键负责，避免重复触发
    const mod = e.metaKey || e.ctrlKey;
    if (!mod) return;
    const k = (e.key || "").toLowerCase();
    // 带 Shift 的组合：关闭窗口 / 另存为
    if (e.shiftKey && k === "w") { e.preventDefault(); handleMenu("close"); return; }
    if (e.shiftKey && k === "s") { e.preventDefault(); handleMenu("save-as"); return; }
    if (SHORTCUT_TO_MENU[k]) { e.preventDefault(); handleMenu(SHORTCUT_TO_MENU[k]); }
  });

  /* ---------- 字体 / 图片缩放快捷键（每窗独立，Tauri 与浏览器均生效）----------
     Cmd/Ctrl + =/-/0（及小键盘 +-/0）。缩放【最后点击的窗格】：点编辑器→编辑器字体、点预览→预览字体；
     查看器打开时缩放图。按"最后点击窗格"而非 Shift 区分——因 "+" 在多数键盘是 Shift+=，
     用 Shift 区分会与"放大当前窗格"的直觉冲突。用 e.code（物理键，不随 Shift 变字符）。 */
  let zoomTarget = "editor"; // "editor" | "preview"：最后点击的窗格（mousedown 更新）
  // 用 mousedown 而非 focus 追踪：点击预览会触发 click-to-locate -> editor.focus()，
  // 若用 focus 监听会把 zoomTarget 改回 editor；mousedown 是用户直接点击意图，程序化 focus 不触发。
  editor.addEventListener("mousedown", () => { zoomTarget = "editor"; });
  preview.addEventListener("mousedown", () => { zoomTarget = "preview"; });
  document.addEventListener("keydown", (e) => {
    const mod = e.metaKey || e.ctrlKey;
    if (!mod) return;
    const code = e.code || "";
    const isIn = code === "Equal" || code === "NumpadAdd";
    const isOut = code === "Minus" || code === "NumpadSubtract";
    const isReset = code === "Digit0" || code === "Numpad0";
    if (!isIn && !isOut && !isReset) return;
    const mvMask = $("mermaid-viewer");
    const viewerOpen = mvMask && !mvMask.hidden;
    e.preventDefault();
    const click = (id) => { const b = $(id); if (b) b.click(); };
    if (viewerOpen) {                                   // 查看器（独立窗口/页内弹窗）打开 → 缩放图
      if (isIn) click("mv-in"); else if (isOut) click("mv-out"); else click("mv-reset");
    } else if (zoomTarget === "preview") {              // 最后点击预览区 → 预览区字体
      if (isIn) click("pz-in"); else if (isOut) click("pz-out"); else click("pz-lvl");
    } else {                                            // 最后点击编辑器（默认）→ 编辑器字体
      if (isIn) click("ez-in"); else if (isOut) click("ez-out"); else click("ez-lvl");
    }
  });

  /* ---------- 顶栏按钮 ---------- */
  /** querySelector 的非空 HTMLElement 版（顶栏按钮均确定存在）。 */
  const $q = (sel) => /** @type {HTMLElement} */ (document.querySelector(sel));
  $q('[data-act="new"]').onclick = newFile;
  $q('[data-act="open"]').onclick = openFile;
  $q('[data-act="close-file"]').onclick = closeFile;
  // 不把 saveFile 直接挂成 onclick：那样第一个实参是 MouseEvent（BUG-192，函数内部也做了防御）
  $q('[data-act="save"]').onclick = () => saveFile();
  $q('[data-act="save-as"]').onclick = saveAs;
  $q('[data-act="export"]').onclick = exportAs;
  // 📚 文献库按钮（与卸载共用）：未加载→直接加载；已加载→弹浮层（更换/卸载）
  function bibLoaded() {
    const tab = activeTab();
    return !!(tab && tab.bibText && tab.bibText.trim());
  }
  function closeBibPop() { const p = $("bib-pop"); if (p) p.hidden = true; }
  function toggleBibPop() {
    const p = $("bib-pop"); if (!p) return;
    p.hidden = !p.hidden;
  }
  $("bib-btn").onclick = (e) => {
    e.stopPropagation();
    if (bibLoaded()) toggleBibPop(); else { closeBibPop(); loadBib(); }
  };
  $("bib-replace").onclick = () => { closeBibPop(); loadBib(); };
  $("bib-unload").onclick = () => { closeBibPop(); unloadBib(); };
  document.addEventListener("click", (e) => {
    const p = $("bib-pop"); if (!p || p.hidden) return;
    const et = /** @type {Element} */ (e.target);
    if (!p.contains(et) && et.id !== "bib-btn") closeBibPop();
  });
  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    closeBibPop();
    closeColorPop();
    closeCiteJump();
  });
  /* ---------- 文字颜色：下拉色板，用 <span style="color:..."> 包裹选区 ---------- */
  const COLORS = ["#e03131","#f08c00","#e8a317","#2f9e44","#0c8599","#1971c2","#9c36b5","#d6336c","#a0522d","#868e96","#1098ad","#1a1a1a"];
  (function initColorPop() {
    const pop = $("color-pop"); if (!pop) return;
    pop.innerHTML = COLORS.map((c) =>
      '<button type="button" class="color-sw" data-color="' + c + '" style="background:' + c + '" title="' + c + '" aria-label="' + c + '"></button>'
    ).join("");
  })();
  function closeColorPop() { const p = $("color-pop"); if (p) p.hidden = true; }
  function applyColor(c) {
    // c 仅来自硬编码色板（hex），非用户输入；仍做格式校验防注入
    if (!/^#[0-9a-fA-F]{3,8}$/.test(c)) return;
    wrapSelection('<span style="color: ' + c + ';">', "</span>", colorI18n().coloredText);
  }
  $("color-btn").onclick = (e) => {
    e.stopPropagation();
    const p = $("color-pop");
    if (p) { p.hidden = !p.hidden; closeBibPop(); }
  };
  $("color-pop").addEventListener("click", (e) => {
    const sw = /** @type {Element} */ (e.target).closest(".color-sw"); if (!sw) return;
    applyColor(/** @type {HTMLElement} */ (sw).dataset.color);
    closeColorPop();
  });
  document.addEventListener("click", (e) => {
    const p = $("color-pop"); if (!p || p.hidden) return;
    const et = /** @type {Element} */ (e.target);
    if (!p.contains(et) && et.id !== "color-btn") closeColorPop();
  });
  // 引用回跳选择器：点遮罩 / 取消 关闭
  $("cite-jump-mask").addEventListener("click", (e) => { if (e.target === $("cite-jump-mask")) closeCiteJump(); });
  $("cite-jump-cancel").onclick = closeCiteJump;

  /* ---------- Toast：见 src/ui/toast.mjs（import 进来，调用处不变）---------- */

  // ---------- /*：见 src/ui/help.mjs ----------
  const { colorI18n, mermaidI18n, zoomI18n, imgI18n, navI18n, openHelp } = createHelp({ get appVersion() { return appVersion; } });
  // ---------- 图查看器（mermaid 矢量图：见 src/ui/image-viewer.mjs ----------
  let openViewer = createImageViewer({ refreshDynamicLabels, mermaidI18n, sanitizeViewerContent, get dragging() { return dragging; } }); // preview click 委托调用（点击发生在初始化之后）

  // ---------- 编辑区/预览区字体缩放：见 src/ui/font-zoom.mjs ----------
  let initFontZoom = createFontZoom({ editor, preview, editorHl, scheduleRenderVisible, measureEditorFont, computeEditorMap, buildPreviewBlockY, get vblocks() { return previewVirtualization.vblocks; } }); // init() 里在首帧 render 之前调用
  // Tauri webview 不会自动用系统浏览器打开外部 http(s) 链接（且 CSP 禁止 webview 内导航）。
  // 拦截 http(s) 链接点击 → 走 opener 插件交给系统浏览器（应用本体仍离线）。mailto 由 webview 原生处理。
  document.addEventListener("click", (e) => {
    const et = /** @type {Element} */ (e.target);
    const a = et && et.closest ? et.closest("a[href]") : null;
    if (!a) return;
    const href = a.getAttribute("href") || "";
    if (isTauri && /^https?:\/\//i.test(href)) { e.preventDefault(); invoke("plugin:opener|open_url", { url: href }).catch((e) => swallow("toplevel#23", e)); }
  });

  /* ---------- 默认文档（按当前语言取示例模板，回退 zh）---------- */
  let appIconPath = ""; // MDeX 示例图片引用占位 @ICON@ 的解析目标(应用图标绝对路径, init 时由后端 app_icon_path 落盘)
  function getSampleDoc(kind) {
    const lang = I18N[getLang()] ? getLang() : "zh";
    const el = document.getElementById(kind + "-example-tpl-" + lang)
            || document.getElementById(kind + "-example-tpl-zh");
    let s = el ? el.textContent.trim() : "";
    // MDeX 示例图片段占位 @ICON@ → 相对文件名 mdex_icon.png；图标目录由 openMdexExample/init 设到 tab.dir,
    // resolveImages 按 tab.dir 解析相对路径渲染(草稿无目录则不渲染, 故必须设 dir)；保存时 placeImagesOnSave 拷贝改相对
    if (kind === "mdex" && s) s = s.replace(/@ICON@/g, "mdex_icon.png");
    return s;
  }
  /* ---------- 初始化 ---------- */
  // 图查看器独立窗口模式：隐藏编辑器 UI，取后端暂存内容（svg/img）渲染查看器（铺满整个窗口）
  // 查看器内容净化（S1）：mermaid <svg> 或用户 <img> 的 outerHTML 经 DOMPurify 过一道，
  // 剥除 <script>/on*= 事件处理器/javascript: URI 等，防御未来 DOMPurify/marked 等 CVE 导致
  // 的脚本注入在查看器窗口（CSP 之外的纵深防御）。保留 mermaid 所需 <style> 与 <foreignObject>
  // （含内嵌 HTML，流程图/类图/状态图标签）——svg+html 双 profile 显式放行 foreignObject，
  // 实测不破坏渲染、不破坏 <img> data URL。DOMPurify 作全局 vendor 内联；极端未加载时原样返回。
  function sanitizeViewerContent(html) {
    if (!window.DOMPurify) return String(html);
    return window.DOMPurify.sanitize(String(html), {
      USE_PROFILES: { svg: true, html: true },
      ADD_TAGS: ["foreignObject"],
    });
  }
  function initViewerWindow(contentHtml) {
    isViewerWindow = true; // 标记为查看器窗口：关窗拦截据此放行（不依赖 winLabel 检测）
    document.documentElement.classList.add("mv-win");
    const mv = mermaidI18n();
    const setT = (id, v) => { const el = $(id); if (el) el.title = v; };
    setT("mv-in", mv.zoomIn); setT("mv-out", mv.zoomOut); setT("mv-reset", mv.reset);
    setT("mv-center", mv.center); setT("mv-fullscreen", mv.fullscreen); setT("mv-close", mv.close);
    const h = $("mv-hint"); if (h) h.textContent = mv.hint;
    const tpl = document.createElement("template");
    tpl.innerHTML = sanitizeViewerContent(String(contentHtml).trim());
    const el = tpl.content.firstElementChild;   // svg 或 img
    if (el && openViewer) openViewer(el);
  }

  async function init() {
    let theme = "light";
    try { theme = localStorage.getItem("md-theme") || (window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light"); } catch (e) { swallow("init#1", e); }
    if (theme === "dark") document.documentElement.classList.add("dark");

    // 界面语言（持久化）
    try { setCurLang(localStorage.getItem("md-lang") || "zh"); } catch (e) { swallow("init#2", e); }
    try { appIconPath = await invoke("app_icon_path"); } catch (e) { swallow("init#3", e); } // 落盘应用图标, 供 MDeX 示例图片引用 @ICON@ 解析

    // 多窗口：询问后端本窗口是否为某个 OS 双击文件而开。是→只开这一个文件（不恢复会话/欢迎文档）。
    if (isTauri) invoke("app_version").then((v) => { if (v) appVersion = String(v); }).catch((e) => swallow("init#7", e));
    // 多窗口：本窗口是否为图查看器窗口（后端 open_viewer_window 已存内容）→ 是则只渲染查看器
    const vc = isTauri ? await invoke("take_viewer_content").catch((e) => swallow("init#10", e, null)) : null;
    if (vc) { initViewerWindow(vc); return; }
    // viewer 窗口（mermaid-*）即便 vc 异常取空，也绝不恢复主窗口会话——否则恢复出的 dirty 标签会阻塞其关闭
    if (winLabel.startsWith("mermaid-")) { isViewerWindow = true; return; }
    // AI 独立窗口（ai-panel-*）：不恢复会话/不开文件；浮层初始化由 AiModule 自行处理（取 take_ai_panel_content）
    // 补调 applyLang()：init 在此处短路 return 会跳过后面的 applyLang()，导致 #ai-input 的 data-i18n-ph
    // placeholder（及文案）没被设置 → 输入框无浅色提示。此处 curLang 已于上方从 localStorage 读出。
    if (winLabel.startsWith("ai-panel-")) { try { applyLang(); } catch (e) { swallow("init#4", e); } return; }
    const wf = isTauri ? await invoke("take_window_file").catch((e) => swallow("init#11", e, null)) : null;
    if (wf) {
      isFileWindow = true;
      await openPath(wf);
    } else {
      // 恢复上次会话（多标签），否则首次启动载入欢迎文档
      let restored = null;
      // 取 IDB / localStorage 中较新者（IDB 容量大；localStorage 保 pagehide 同步刷的新鲜度）。
      let idbVal = null;
      try { idbVal = await idbGet(IDB_KEY); } catch (e) { swallow("init#5", e); }
      const a = typeof idbVal === "string" && idbVal ? idbVal : null;
      const b = localStorage.getItem("md-session");
      const pick = (a && b)
        ? (((() => { try { return JSON.parse(a).ts || 0; } catch (_) { return 0; } })()
            >= (() => { try { return JSON.parse(b).ts || 0; } catch (_) { return 0; } })()) ? a : b)
        : (a || b || null);
      try { restored = pick ? JSON.parse(pick) : null; }
      catch (_) { restored = null; toast(t("sessionLost")); } // D13：会话损坏不再静默丢弃，提示用户
      if (restored && Array.isArray(restored.tabs) && restored.tabs.length === 0) {
        // 用户上次关闭了所有标签 → 保持空状态（显示「请打开或创建…」），不自动载入欢迎文档。
        // tabs 已为 []、activeId 已为 null，由 renderTabs→updateEmptyState 接管显示。
      } else if (restored && Array.isArray(restored.tabs) && restored.tabs.length) {
        tabs = restored.tabs.map((x) => {
          const sample = (x.sample && x.sample.kind) ? { kind: x.sample.kind, ver: x.sample.ver || 0 } : null;
          // 版本门控：示例模板更新后（SAMPLE_VER 升），自动刷新过期且【未另存为文件】的示例标签内容
          let content = x.content || "";
          if (sample && !x.path && !x.dirty && sample.ver < SAMPLE_VER) {
            const fresh = getSampleDoc(sample.kind);
            if (fresh) { content = fresh; sample.ver = SAMPLE_VER; }
          }
          return {
            id: x.id || nextId++, name: x.name || t("untitled"), path: x.path || "",
            dir: x.dir || "", content, type: x.type || fileTypeOf(x.name) || "md",
            bibText: x.bibText || "",
            sample,
            imgDir: x.imgDir || null, imgSub: x.imgSub || null,
            dirty: false,
            scrollTop: x.scrollTop || 0, selStart: x.selStart || 0, selEnd: x.selEnd || 0,
          };
        });
        nextId = tabs.reduce((m, x) => Math.max(m, x.id), 0) + 1;
        activeId = (restored.activeId != null && tabs.some((x) => x.id === restored.activeId))
          ? restored.activeId : tabs[0].id;
        // 会话恢复后向后端重新登记已打开文件（D5）：否则重启后双击同一文件时，
        // 后端 open 映射为空 → 走 route_file 开新窗口 → 同文件两窗口并发存盘互相覆盖（D4）。
        if (isTauri) {
          for (const t of tabs) {
            if (t.path) {
              invoke("register_file", { path: t.path }).catch((e) => swallow("init#8", e));
              recordMtime(t); // D8: 恢复的标签以当前磁盘 mtime 为基线
            }
          }
        }
      } else {
        // 迁移旧版单文档草稿
        let oldDraft = null;
        try { oldDraft = localStorage.getItem("md-draft"); } catch (e) { swallow("init#6", e); }
        if (oldDraft && oldDraft.trim()) {
          // 旧版用户草稿：视为自有内容，不打 sample 标记
          const tab = createTab({ content: oldDraft });
          activeId = tab.id;
        } else {
          // 首次启动：载入欢迎文档（标记为示例，模板更新后可自动刷新）
          const tab = createTab({ content: getSampleDoc("mdex"), sample: { kind: "mdex", ver: SAMPLE_VER }, dir: appIconPath ? appIconPath.replace(/[\/\\][^\/\\]*$/, "") : "" });
          activeId = tab.id;
        }
      }
    }

    const cur = activeTab();
    if (cur) {
      withoutDirty(() => { editor.value = cur.content; });   // 首屏载入不是用户编辑，不标脏（BUG-182）
      if (cur.selStart || cur.selEnd) editor.setSelectionRange(cur.selStart, cur.selEnd);
      resetUndo(); // 首屏载入文档后重置撤销基线=当前内容；否则 undoLast 为初始空值，首次撤销会把文档清空
    }
    applyLang();            // 应用界面语言（含工具栏/状态栏/占位符/主题按钮文字）
    if (initFontZoom) initFontZoom(); // 应用编辑区/预览区字体缩放（须在首帧 render 前，否则首测字号错）
    initMermaid();          // 初始化 mermaid（主题跟随当前深浅）
    initWorkspaceUi();      // 工作区侧栏（Phase 1b）UI 绑定
    restoreWorkspace();     // 恢复上次工作区（vault 仍存在才恢复；索引异步建，不阻塞首屏）
    if (cur && cur.scrollTop) markEdProg(() => { editor.scrollTop = cur.scrollTop; });
    renderTabs();
    if (isTauri && getLang() !== "zh") invoke("change_language", { lang: getLang() }).catch((e) => swallow("init#9", e));
    requestAnimationFrame(() => render()); // 延后一帧，先绘编辑器再渲预览（大文件启动更顺畅）
    updateCursor();
    setTimeout(() => { if (window.katex) render(); }, 400);
  }

  // 日志落盘 + 未捕获错误提示（src/log.js，先于本文件加载）。在这里注册而不是文件顶部：提示要用到 t()/toast()，
  // 而它们依赖的状态到文件后段才初始化；在此之前发生的错误已经进了环形缓冲，setSink 会触发一次补交。
  MDEX_LOG.setSink((lines) => (lines.length ? invoke("write_log", { lines }) : Promise.resolve()));
  MDEX_LOG.setOnErrorToast((msg) => toast(t("internalError") + " · " + msg));
  // 被吞异常的按调用点计数（降序）：排查"没报错但不工作"时先看这里——某个调用点在正常操作里持续增长就是嫌疑。
  window.__mdex.swallowed = swallowedReport;
  // 测试钩子：界面语言只能从原生菜单切换，浏览器里没有入口——e2e 经此驱动，验证语言状态 / t() / RTL / 提示文案联动。
  window.__mdex.test = { setLang, mdToLatex };
  MDEX_LOG.tag("app").info("boot", () => ({ win: winLabel, tauri: isTauri, ver: appVersion || "" }));
  init();
})();
