// SPDX-License-Identifier: Apache-2.0
//
// 大文档窗口化渲染（方案A）----------
// WKWebView(JavaScriptCore) 下 marked 对整篇大文本灾难性慢（lex 66s、parse 9.6s）且不可分块加速。
// 改为只渲染"编辑区中心附近一段源码窗口"：marked 在小窗口上几十毫秒、精确、自洽（偏移与 html 同源
// 于该窗口→左右对应天然准）。预览只显示该窗口，状态栏显示位置百分比。仅文本 >200KB 启用；
// force(导出) 走整篇（慢但全）。 */
//
// 从 src/app.js 抽出的模块（改造路线 reports/06 阶段 1.5）。整段声明搬进工厂函数，对外用到的函数由工厂 return。
// 依赖全部显式列出，并一律经 deps.x 惰性访问（不在创建时求值）：可变状态（srcBlockOffsets, winStart, winEnd, winRecenterRaf, winRenderActive，段内会写）不会在创建时被固化，
// 也不依赖各段的抽取顺序。
import { $ } from "../ui/dom.mjs";
import { swallow } from "../ui/swallow.mjs";
import { t } from "../i18n/index.mjs";
import { syncPolicy } from "../sync/policy.mjs";
import { scrollAnchoringOff } from "./anchoring.mjs";
import { escapeHtml } from "../core/html.mjs";
import { scanWikilinks } from "../core/wikilink.mjs";

export function createWindowedRender(deps) {
  function expandToBlockBounds(text, a, b) { // 把 [a,b) 向外扩到相邻 \n\n 段落边界（不切碎块）
    a = Math.max(0, Math.min(text.length, a));
    b = Math.max(a, Math.min(text.length, b));
    let s = text.lastIndexOf("\n\n", a); s = s < 0 ? 0 : s + 2;
    let e = text.indexOf("\n\n", b); e = e < 0 ? text.length : e;
    // BUG-166z：边界不得落在 $ 公式内部——\n\n 段边界可能在公式块前后，但起点/终点仍可能
    // 落在公式体内（切片首尾各半个 $）：extractMath 的贪婪配对从半个 $ 吞到下个 $，
    // 中间正文（如 "and similarly"）被吞进公式体 → 渲染失败红字 → 正文"消失"+偏移全错位。
    // 判定：边界前出现奇数个 $ → 边界在公式内 → 继续向外扩到公式外。
    const inMath = (idx) => {
      let n = 0;
      for (let i = idx - 2; i >= 0; i = text.indexOf("$", i + 2)) { const j = text.indexOf("$", i); if (j < 0 || j >= idx) break; n++; i = j; if (n > 10000) break; }
      return (n % 2) === 1;
    };
    let guard = 0;
    while (s > 0 && inMath(s) && guard++ < 200) { const p = text.lastIndexOf("\n\n", s - 2); s = p < 0 ? 0 : p + 2; }
    guard = 0;
    while (e < text.length && inMath(e) && guard++ < 200) { const q = text.indexOf("\n\n", e + 2); e = q < 0 ? text.length : q; }
    return { start: s, end: e };
  }
  function lineOfOffset(off) { let l = 0; for (let i = 0; i < deps.scrollSync.editorLineStarts.length; i++) { if (deps.scrollSync.editorLineStarts[i] <= off) l = i; else break; } return l; }
  // 窗口管线：对 ev.slice(start,end) 跑完整 markdown→html，返回 { html, offsets(绝对偏移) }
  async function runWindowPipeline(ev, start, end) {
    const sliceRaw = ev.slice(start, end);
    const at = deps.activeTab();
    const { text: textNoBib, embedded } = deps.extractEmbeddedBib(sliceRaw);
    const bibDB = deps.buildBibDB(at, embedded);
    const rawWin = textNoBib; // post-bibtex（等长替换→偏移映射回 sliceRaw/ev）
    let text = textNoBib;
    const codeStore = [];
    const CPH = (i) => "​CODE" + i + "​";
    text = text.replace(/```[\s\S]*?```|^[ \t]{0,3}~~~[^\S\n]*\n[\s\S]*?^[ \t]{0,3}~~~/gm, (m) => { codeStore.push(m); return CPH(codeStore.length - 1); }); // BUG-166z：~~~ 围栏须行首（marked 规范）——LaTeX 的 ~（不断行空格，OCR 连续 ~~~）在行中，旧正则把公式当代码围栏吞掉跨段内容（含 $$ 与正文→"内容消失"）
    text = text.replace(/`[^`\n]+`/g, (m) => { codeStore.push(m); return CPH(codeStore.length - 1); });
    const { src, store } = deps.extractMath(text);
    const { src: src2, citeList } = deps.scanCitations(src);
    const { src: s2, wikiList } = scanWikilinks(src2);
    const s = s2.replace(/​CODE(\d+)​/g, (_m, i) => codeStore[+i] || "");
    // 偏移（绝对 = start + 块内偏移）：lex 窗口原文取每块起点；html：parse 窗口 src。同源→严格对齐。
    const offsets = [];
    if (window.marked && marked.lexer) {
      let search = 0;
      for (const tk of marked.lexer(rawWin).filter(t => t.type !== "space")) {
        if (!tk.raw) continue;
        const probe = tk.raw.replace(/\n+$/, "");
        let idx = probe ? rawWin.indexOf(probe, search) : search;
        if (idx < 0) idx = search;
        offsets.push(start + idx);
        search = idx + tk.raw.length;
      }
    } else {
      let pos = 0; for (const part of rawWin.split(/(\n\n+)/)) { if (part.trim()) offsets.push(start + pos); pos += part.length; }
    }
    let html;
    try { html = marked.parse(s); } catch (e) { html = '<p style="color:red">渲染错误: ' + escapeHtml(String(e)) + '</p>'; }
    if (window.DOMPurify) html = DOMPurify.sanitize(html, { ADD_ATTR: ["target", "colspan", "rowspan", "align", "loading", "aria-hidden", "encoding"] });
    if (window.katex && store.length) {
      const rendered = store.map((x) => {
        let out;
        try { out = katex.renderToString(x.tex, { displayMode: x.display, throwOnError: false, trust: false, strict: false }); }
        catch (e) { out = '<span class="katex-error" title="render failed">' + escapeHtml(x.tex) + '</span>'; }
        if (x.display) {
          // BUG-166y：同主渲染管线——失败公式 defunct 块 + 按源码行数 min-height（视觉对齐）
          const dead2 = out.indexOf("katex-error") >= 0;
          const sl2 = x.tex.split("\n").length + Math.floor(x.tex.length / 90);
          const mh2 = dead2 ? Math.min(1600, 96 + sl2 * 24) : 0;
          out = '<span class="mdmath' + (dead2 ? " defunct" : "") + '"' + (dead2 ? ' style="min-height:' + mh2 + 'px"' : "") +
            ' data-tex="' + encodeURIComponent(x.tex) + '">' + out + '</span>';
        }
        return out;
      });
      html = html.replace(/​MATH(\d+)​/g, (_m, i) => rendered[+i] || "");
    }
    html = deps.renderCitations(html, citeList, bibDB);
    html = deps.renderWikilinks(html, wikiList);
    html = await deps.renderMermaidInHtml(html);
    return { html, offsets };
  }
  // 滑动式窗口：把一个切片的 html 挂进预览（append 末尾 / prepend 开头），不打散已有块。
  // offsets=切片内各块起点（绝对偏移）；endOff=切片末尾（最后一块的 end）。块打 data-src-offset/end 标签。
  function mountSliceBlocks(html, offsets, mode, endOff) {
    if (html.indexOf("<table") !== -1)
      html = html.replace(/<table(\s[^>]*)?>[\s\S]*?<\/table>/g, (m) => '<div class="table-wrap">' + m + "</div>");
    const tpl = document.createElement("template"); tpl.innerHTML = html;
    const kids = Array.from(tpl.content.children);
    for (let i = 0; i < kids.length && i < offsets.length; i++) {
      const so = offsets[i], eo = i + 1 < offsets.length ? offsets[i + 1] : endOff;
      kids[i].setAttribute("data-src-offset", so);
      kids[i].setAttribute("data-src-end", eo);
      tagFineInBlock(kids[i], so, eo);
    }
    // 窗口化（winStart≥0 且已建 spacer 骨架）挂进 vContent；否则（小文档全量）挂 preview。
    const host = (deps.winStart >= 0 && deps.winSkel.length && deps.previewVirtualization.vContent) ? deps.previewVirtualization.vContent : deps.preview;
    if (mode === "prepend") { const f = host.firstChild; for (const k of kids) host.insertBefore(k, f); }
    else { for (const k of kids) host.appendChild(k); }
    deps.highlightCodeLazy(); deps.wrapDisplayMath(host);
    const at = deps.activeTab();
    if (at && at.type === "html") renderMathAuto(host);
    if (deps.isTauri && at) deps.resolveImages(host, at.dir || "");
    if (deps.searchBar && !deps.searchBar.hidden) deps.highlightPreview();
    if (host === deps.previewVirtualization.vContent) { deps.winMeasuresFill(); deps.updateWindowSpacers(); } // 扩窗后实测回填 + 同步 spacer 高度
  }
  // 滑动式窗口：裁掉远离 cLine 的整块（保 cLine 两侧 ~2×halfWin 行），避免窗口无限增长。
  function trimWindowFar(cLine, halfWin) {
    const ls = deps.scrollSync.editorLineStarts, ev = deps.editor.value, buf = halfWin * 2;
    const trimLineTop = cLine - buf, trimLineBot = cLine + buf;
    const host = deps.previewVirtualization.vContent || deps.preview; // 窗口化块挂在 vContent 里（spacer 三段结构）
    if (trimLineTop > 0) {
      const trimOff = ls[trimLineTop] || 0;
      if (trimOff > deps.winStart) {
        const kids = Array.from(host.children);
        for (const k of kids) if ((parseInt(k.getAttribute("data-src-offset")) || 0) < trimOff) host.removeChild(k);
        deps.srcBlockOffsets = deps.srcBlockOffsets.filter((o) => o >= trimOff);
        if (deps.srcBlockOffsets.length) deps.winStart = deps.srcBlockOffsets[0];
      }
    }
    if (trimLineBot < ls.length) {
      const trimOff = ls[trimLineBot] || ev.length;
      if (trimOff < deps.winEnd) {
        const kids = Array.from(host.children);
        let firstRemoved = null;
        for (const k of kids) { const o = parseInt(k.getAttribute("data-src-offset")) || 0; if (o >= trimOff) { if (firstRemoved === null) firstRemoved = o; host.removeChild(k); } }
        deps.srcBlockOffsets = deps.srcBlockOffsets.filter((o) => o < trimOff);
        if (firstRemoved !== null) deps.winEnd = firstRemoved;
      }
    }
    deps.updateWindowSpacers(); // 裁剪后窗口起止变 → 重设 spacer 高度
  }
  // 浏览：渲染编辑区中心窗口
  async function renderWindow(alwaysRender) {
    if (!deps.scrollSync.editorLineStarts.length) return;
    const ev = deps.editor.value, ls = deps.scrollSync.editorLineStarts;
    const center = deps.editor.scrollTop + deps.editor.clientHeight / 2;
    const centerOff = deps.editorYToOff(center);
    const cLine = lineOfOffset(centerOff);
    if (centerOff < 0) return; // editorYToOff 失败（posAtCoords null）-> 不重渲，避免误判大跳转重置到文档开头
    // posAtCoords 异常校验：cm.lineBlockAtHeight 算视口真实行偏移范围 [topOff,botOff]——基于 CM 行块树(高度→行块，
    // 不依赖 DOM hit-test)，比 posAtCoords/coordsAtPos 稳定(后两者 WKWebView 下都走 hit-test/measure，深处可能同时
    // 异常使 coordsAtPos 守卫失效)。centerOff 出范围(±1 视口余量)→posAtCoords 把中段错映射到偏前/开头 off→不 reset 到开头。
    // lineBlockAtHeight 含折行高度精确，折行文档不误判（旧 cLine×editorLh 靠逻辑行估高，折行低估→误判不扩窗→预览卡/跳）。
    if (deps.cm && deps.cm.lineBlockAtHeight) {
      const topOff = deps.cm.lineBlockAtHeight(deps.editor.scrollTop).from;
      const botOff = deps.cm.lineBlockAtHeight(deps.editor.scrollTop + deps.editor.clientHeight).from;
      if (centerOff < topOff - deps.editor.clientHeight || centerOff > botOff + deps.editor.clientHeight) return;
    }
    const visibleLines = Math.max(20, Math.round((deps.editor.clientHeight || 600) / deps.scrollSync.editorLH));
    const halfWin = Math.min(400, Math.round(visibleLines * 3)); // 窗口 ~6 视口
    // 大跳转/首渲/强制：重置（重新居中、替换）--中心远离当前窗口（>3 窗口距）
    const farJump = halfWin * deps.scrollSync.editorLH * 3;
    if (alwaysRender || deps.winStart < 0 || centerOff < deps.winStart - farJump || centerOff > deps.winEnd + farJump) {
      const a0 = ls[Math.max(0, cLine - halfWin)] || 0;
      const b0 = (cLine + halfWin + 1 < ls.length) ? ls[cLine + halfWin + 1] : ev.length;
      const wb = expandToBlockBounds(ev, a0, b0);
      deps.winStart = wb.start; deps.winEnd = wb.end;
      deps.buildWinSkelByLines(); // 构建全文骨架（reset/大跳转时一次；渐进扩窗不重建）
      deps.winRenderActive++;
      try { const g = ++deps.renderPipeline.renderGen; const { html, offsets } = await runWindowPipeline(ev, deps.winStart, deps.winEnd);
        if (g !== deps.renderPipeline.renderGen) return; deps.srcBlockOffsets = offsets;
        // 重置 = 换窗：关掉浏览器的滚动锚定，视口位置由 positionWindow 决定（见 anchoring.mjs）
        scrollAnchoringOff(deps.preview, () => { renderIntoPreview(html); positionWindow(centerOff); }); updateWindowPos(cLine);
      } catch (e) { console.log("renderWindow", e); } finally { deps.winRenderActive--; }
      return;
    }
    // 渐进：中心在窗口安全区 -> 不重渲（syncAnchors 跟随）；接近边沿 -> 扩展窗口（保留对侧）
    const innerMargin = (deps.winEnd - deps.winStart) * 0.25;
    if (centerOff >= deps.winStart + innerMargin && centerOff <= deps.winEnd - innerMargin) { updateWindowPos(cLine); return; }
    deps.winRenderActive++;
    try {
      const g = ++deps.renderPipeline.renderGen;
      if (centerOff > deps.winEnd - innerMargin) {
        // 往下：扩展 winEnd（保留 winStart），append 新块。eOff 上方不动 -> Y 不变 -> 不跳。
        const wantB = (cLine + halfWin + 1 < ls.length) ? ls[cLine + halfWin + 1] : ev.length;
        const wb = expandToBlockBounds(ev, deps.winEnd, wantB);
        if (wb.end > deps.winEnd) {
          const { html, offsets } = await runWindowPipeline(ev, deps.winEnd, wb.end);
          if (g !== deps.renderPipeline.renderGen) return;
          mountSliceBlocks(html, offsets, "append", wb.end);
          deps.srcBlockOffsets = deps.srcBlockOffsets.concat(offsets);
          deps.winEnd = wb.end;
        }
      } else {
        // 往上：扩展 winStart（保留 winEnd），prepend 新块。
        const wantA = ls[Math.max(0, cLine - halfWin)] || 0;
        const wb = expandToBlockBounds(ev, wantA, deps.winStart);
        if (wb.start < deps.winStart) {
          const { html, offsets } = await runWindowPipeline(ev, wb.start, deps.winStart);
          if (g !== deps.renderPipeline.renderGen) return;
          mountSliceBlocks(html, offsets, "prepend", deps.winStart);
          deps.srcBlockOffsets = offsets.concat(deps.srcBlockOffsets);
          deps.winStart = wb.start;
        }
      }
      // 扩窗 / 裁剪改 spacer 高度 = 换窗：关掉浏览器的滚动锚定（见 anchoring.mjs）
      scrollAnchoringOff(deps.preview, () => { trimWindowFar(cLine, halfWin); deps.buildPreviewBlockY(); positionWindow(centerOff); }); // eOff 钉预览中央（扩展/裁剪后统一重设，画面稳定不跳）
      updateWindowPos(cLine);
    } catch (e) { console.log("renderWindow", e); } finally { deps.winRenderActive--; }
  }
  function positionWindow(forceOff) { // 把编辑区中心对应的预览块居中
    // BUG-166i：预览用户滚动活跃期（含 scrollSrc 已被 scrollend 重置的间隙）不写预览位置——
    // 快拖中 renderWindow 扩窗/裁剪后的"钉中央"会与用户滚动交错成回摆（测试 91-92% 段实测）。
    // 活跃期唯一写入者是 syncAnchors rAF 跟随；静置后 settle 统一对齐。
    if (deps.scrollSync.scrollSrc === "preview" || performance.now() - deps.scrollSync.lastPreviewUser < 250) return;
    deps.scrollSync.scrollSrc = "editor"; // 防预览滚动回环
    const centerOff = forceOff != null ? forceOff : deps.editorYToOff(deps.editor.scrollTop + deps.editor.clientHeight / 2);
    if (centerOff < 0) return;
    const y = deps.previewOffsetToY(centerOff); // vContent 覆盖时实测；不覆盖时 offToPreviewY 钳窗口内(vContent 末,实测,不空白)，renderWindow 完成后 positionWindow(centerOff) 精确对齐
    if (y != null && isFinite(y)) deps.setPvScroll(y - (deps.preview.clientHeight || 600) / 2);
  }
  function updateWindowPos(centerLine) { // 状态栏位置指示（窗口模式）
    const el = $("s-winpos"); if (!el) return;
    if (deps.winStart < 0) { el.textContent = ""; return; }
    const total = deps.scrollSync.editorLineStarts.length || 1;
    el.textContent = (centerLine + 1) + " / " + total + " · " + Math.round(((centerLine + 1) / total) * 100) + "%";
  }
  // 滚动触发：编辑区中心移出当前窗口内圈 → 防抖重渲新窗口（不依赖 scrollSrc，故预览驱动编辑器越过窗口边也触发）
  function scheduleWindowRecenter() {
    if (deps.winStart < 0 || !deps.scrollSync.editorLineStarts.length) return;
    if (deps.cmGestureActive) return; // BUG-165：编辑器按住手势期间冻结 recenter（程序挪用户视口=敌对）
    if (deps.winRecenterRaf) return;
    deps.winRecenterRaf = requestAnimationFrame(() => { deps.winRecenterRaf = 0; renderWindow(false); });
  }

  // HTML 模式：用 KaTeX auto-render 渲染 $...$ / $$...$$（HTML 里公式是字面量，不像 MD 模式已预渲染）
  function renderMathAuto(root) {
    if (window.renderMathInElement) {
      try {
        renderMathInElement(root, {
          delimiters: [{ left: "$$", right: "$$", display: true }, { left: "$", right: "$", display: false }],
          throwOnError: false,
          trust: false, // 显式禁用 \href/\url/\includegraphics 等（默认即 false；显式标注防未来误开，S2）
          strict: false, // 同上：关闭 warning 洪水（OCR 数学里大量零宽字符等）
        });
      } catch (e) { swallow("renderMathAuto#1", e); }
    }
  }
  // 把已构建好的完整 HTML 挂进预览：大文档虚拟化、小文档全量；含代码高亮/公式折行/图片解析。
  // Markdown 与 HTML 两种模式最终都走这里。
  // 细粒度点击定位：返回"列表项 / 表格行"在源码区间 [s,e) 内的起始偏移数组（含 s）。空=该块无细粒度（退回块级）。
  // 确定性扫描源码（不依赖 marked 内部），与 srcBlockOffsets 同思路；bibtex 等长空白替换不影响列表/表格扫描。
  function fineUnitOffsets(s, e) {
    const block = deps.editor.value.slice(s, e);
    const lines = []; let rel = 0;
    for (const ln of block.split("\n")) { lines.push([rel, ln]); rel += ln.length + 1; }
    const isItem = (t) => /^[ \t]*([-*+]|\d+\.)[ \t]/.test(t);
    const isSep = (t) => /^[ \t|:-]+$/.test(t) && /-/.test(t);
    if (lines.some(([, t]) => isItem(t)))
      return lines.filter(([, t]) => isItem(t)).map(([r]) => s + r);            // 列表项（含嵌套，深度优先≈源码序）
    if (lines.some(([, t]) => isSep(t)))
      return lines.filter(([, t]) => /\|/.test(t) && !isSep(t)).map(([r]) => s + r); // 表格行（跳过分隔行）
    return [];
  }
  // 给列表/表格块的 <li>/<tr> 打 data-src-offset/end；点击时 closest("[data-src-offset]") 自动落到更细的项/行。
  function tagFineInBlock(el, s, e) {
    if (!el || e <= s) return;
    const tag = el.tagName;
    if (tag !== "UL" && tag !== "OL" && tag !== "TABLE") return;
    const offs = fineUnitOffsets(s, e); if (!offs.length) return;
    const units = el.querySelectorAll(tag === "TABLE" ? "tr" : "li");
    for (let i = 0; i < units.length && i < offs.length; i++) {
      const st = offs[i], en = (i + 1 < offs.length ? offs[i + 1] : e);
      units[i].setAttribute("data-src-offset", st);
      units[i].setAttribute("data-src-end", en);
    }
  }
  function renderIntoPreview(html) {
    // 表格统一包一层 .table-wrap：窄表居中、宽表横向滚动（CSS 见 #preview .table-wrap）。
    // marked 不输出嵌套 <table>，非贪婪匹配即安全；bibliography 用 <ol>，不会误伤。
    if (html.indexOf("<table") !== -1)
      html = html.replace(/<table(\s[^>]*)?>[\s\S]*?<\/table>/g,
        (m) => '<div class="table-wrap">' + m + "</div>");
    deps.previewVirtualization.lastFullHtml = html; // 供 PDF 导出取用完整 HTML，不依赖预览 DOM（虚拟化时预览只挂可见块）
    // 大文档虚拟化：只挂可见块；小文档全量渲染。用一次 template 解析同时完成块计数与切分。
    const tpl = document.createElement("template");
    tpl.innerHTML = html;
    // 给每个顶层块打上 data-src-offset（源码偏移量），供点击定位用
    const children = Array.from(tpl.content.children);
    for (let i = 0; i < children.length && i < deps.srcBlockOffsets.length; i++) {
      const so = deps.srcBlockOffsets[i];
      const eo = i + 1 < deps.srcBlockOffsets.length ? deps.srcBlockOffsets[i + 1] : (deps.winStart >= 0 ? deps.winEnd : deps.editor.value.length); // 窗口化最后块 end=winEnd（实际窗口末），非文末——否则该块 off..文末 跨整篇，previewOffsetToY 命中时插值分母=百万→y≈块顶，预览死钉该块顶不动（目录/大段后尤其明显）
      children[i].setAttribute("data-src-offset", so);
      children[i].setAttribute("data-src-end", eo);
      tagFineInBlock(children[i], so, eo); // 列表/表格：给 li/tr 打细粒度偏移
    }
    const blockCount = children.length;
    if (blockCount > deps.VIRT_THRESHOLD) {
      const keepScroll = deps.preview.scrollTop;
      deps.vClear();
      deps.vSetup(tpl);          // 复用已解析的 template，不再二次解析
      deps.markPvProg(() => { deps.preview.scrollTop = Math.min(keepScroll, deps.previewVirtualization.vprefix[deps.previewVirtualization.vblocks.length] - (deps.preview.clientHeight || 0)); });
      deps.renderVisible();
    } else {
      deps.vClear();
      // 复用上方已解析并标记好 data-src-offset/end（含 tagFineInBlock 的 li/tr 细粒度偏移）的
      // template：cloneNode(true) 保留属性，appendChild 直接挂载，避免对同一 html 二次 innerHTML
      // 解析（原"二次解析 + 二次标注"循环随之删除）。
      if (deps.winStart >= 0 && deps.winSkel.length) {
        // 窗口化：建 spacer 三段，块挂 vContent（vClear 已清 preview 并把 vSpacerTop/Content/Bottom 置 null）
        deps.winSetup();
        deps.previewVirtualization.vContent.appendChild(tpl.content.cloneNode(true));
        deps.highlightCodeLazy(); deps.wrapDisplayMath(deps.previewVirtualization.vContent);
        const at = deps.activeTab();
        if (at && at.type === "html") renderMathAuto(deps.previewVirtualization.vContent);
        if (deps.isTauri && at) deps.resolveImages(deps.previewVirtualization.vContent, at.dir || "");
        deps.winMeasuresFill(); deps.updateWindowSpacers();
      } else {
        deps.preview.appendChild(tpl.content.cloneNode(true));
        syncPolicy.swap(performance.now()); // 整体重渲换了预览内容：随后的滚动锚定位移算 swap，不进入暂停（BUG-178）
        // 代码高亮：懒加载——只高亮进入视口的代码块（IntersectionObserver）。
        deps.highlightCodeLazy();
        deps.wrapDisplayMath(deps.preview);
        // HTML 模式：渲染 $...$ 数学公式（MD 模式已在 html 字符串里预渲染，不需要）
        const at = deps.activeTab();
        if (at && at.type === "html") renderMathAuto(deps.preview);
        if (deps.isTauri && at) deps.resolveImages(deps.preview, at.dir || "");
      }
    }
    deps.updateStats();
    deps.buildPreviewBlockY(); // 测预览块顶 Y（非虚拟化每次渲染测一次缓存；虚拟化用 vprefix，此处空操作）
    if (deps.searchBar && !deps.searchBar.hidden) deps.highlightPreview();
    deps.syncViewerWindows();   // mermaid 查看器 live update：推送对应块的新 SVG
  }

  return { expandToBlockBounds, lineOfOffset, runWindowPipeline, mountSliceBlocks, renderWindow, updateWindowPos, scheduleWindowRecenter, renderMathAuto, renderIntoPreview };
}
