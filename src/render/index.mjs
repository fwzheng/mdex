// SPDX-License-Identifier: Apache-2.0
//
// mermaid（流程图/时序图等）----------
// ```mermaid 代码块在 render() 里预渲染为 SVG，写回 html 字符串——这样实时预览、
// PDF 矢量/位图（均取 lastFullHtml）、HTML 导出三路都能拿到 SVG。
// mermaid.render 异步，故 render() 整体异步；renderGen 代际守卫防连击竞态。
// */
//
// 从 src/app.js 抽出的模块（改造路线 reports/06 阶段 1.5）。整段声明搬进工厂函数，对外用到的函数由工厂 return。
// 依赖全部显式列出，并一律经 deps.x 惰性访问（不在创建时求值）：可变状态（previewDirty, srcBlockOffsets, winStart, winEnd, winSkel, winPrefix，段内会写）不会在创建时被固化，
// 也不依赖各段的抽取顺序。
import { $ } from "../ui/dom.mjs";
import { t } from "../i18n/index.mjs";
import { escapeHtml } from "../core/html.mjs";
import { scanWikilinks } from "../core/wikilink.mjs";

export function createRenderPipeline(deps) {
  let renderGen = 0;        // 渲染代际：每次 render 自增，await 后若已过期则丢弃结果
  let mermaidReady = false;
  let mermaidSeq = 0;
  function initMermaid() {
    if (!window.mermaid) { mermaidReady = false; return; }
    const dark = document.documentElement.classList.contains("dark");
    try {
      mermaid.initialize({
        startOnLoad: false,
        theme: dark ? "dark" : "default",
        securityLevel: "strict",
        suppressErrorRendering: true, // 错误由本程序 .catch 自绘 .mermaid-err，不让 mermaid 自渲染错误图
        flowchart: { htmlLabels: true, curve: "basis" },
      });
      mermaidReady = true;
    } catch (e) { mermaidReady = false; }
  }
  // 清除 mermaid.render 在 <body> 留下的临时错误元素 <div id="d<renderId>">（含"Syntax error…mermaid version"）。
  // 它在 #preview 之外，重渲预览/换标签都清不掉、每次出错累加、仅重启消失（bug_history BUG-068）。每次 render 后主动删。
  function cleanupMermaidTemp(id) {
    const el = document.getElementById("d" + id);
    if (el && el.parentNode) el.parentNode.removeChild(el);
  }
  // 还原 marked 对代码内容的 HTML 转义，得到 mermaid 源码
  function decodeEntities(s) {
    return s.replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">")
      .replace(/&quot;/g, '"').replace(/&#39;/g, "'");
  }
  // 把 html 中所有 <pre><code class="language-mermaid">…</code></pre> 预渲染为 SVG
  async function renderMermaidInHtml(html) {
    if (!window.mermaid || html.indexOf("language-mermaid") === -1) return html;
    if (!mermaidReady) initMermaid();
    if (!mermaidReady) return html;
    const blocks = [];
    html = html.replace(/<pre><code class="language-mermaid">([\s\S]*?)<\/code><\/pre>/g, (m, code) => {
      const i = blocks.length;
      blocks.push(decodeEntities(code));
      return "​MERMAID" + i + "​";
    });
    if (!blocks.length) return html;
    // 顺序渲染（C12）：mermaid.render 共享内部状态（字体测量、body 上 d<id> 错误残留），
    // 并发 Promise.all 在多块/含语法错误时偶发缺图或残留。改为 for-await 串行。
    const svgs = [];
    for (const src of blocks) {
      const id = "mmd-" + (mermaidSeq++);
      try {
        const r = await mermaid.render(id, src);
        svgs.push('<div class="mermaid-wrap">' + (r && r.svg ? r.svg : "") + "</div>");
      } catch (e) {
        const msg = String((e && e.message) || e);
        svgs.push('<div class="mermaid-wrap"><pre class="mermaid-err">' +
          escapeHtml(src) + "\n\n⚠ " + escapeHtml(msg) + "</pre></div>");
      } finally {
        cleanupMermaidTemp(id); // 清除 mermaid 在 body 留下的 d<id> 错误残留（BUG-068）
      }
    }
    html = html.replace(/​MERMAID(\d+)​/g, (_m, i) => svgs[+i] || "");
    return html;
  }

  async function render(force) {
    // 空状态（所有标签已关闭）：不渲染预览，编辑区由空状态提示接管。
    if (!deps.activeTab()) return;
    // 预览窗格隐藏（仅编辑模式）时，跳过整段昂贵的解析与 DOM 构建，只更新统计。
    // 大文件在仅编辑模式下打开/编辑可因此快很多；切回分屏/仅预览时由 setViewMode 触发重渲。
    // force=true 时强制构建（矢量 PDF 导出需要完整 HTML，即使在仅编辑模式下）。
    if (!force && deps.curViewMode === "editor") {
      deps.previewDirty = true;
      deps.updateStats();
      return;
    }
    deps.previewDirty = false;
    // 进入新渲染：清窗口化状态（防大→小文档 / MD↔HTML 切换残留 winStart≥0 误走窗口化分支；
    // 大文档 787 renderWindow reset 会立即 buildWinSkelByLines 重建，渐进 renderWindow(false) 由 scroll
    // 监听直接调、不经 render，winStart 不受影响）
    deps.winStart = -1; deps.winEnd = -1; deps.winSkel = []; deps.winPrefix = [0];
    const at0 = deps.activeTab();
    if (at0 && at0.type === "html") {
      // HTML 模式：直接净化渲染，跳过 marked/extractMath（避免 $ 被误判为公式、Markdown 语法误伤）
      let html = deps.editor.value;
      if (window.DOMPurify) {
        html = DOMPurify.sanitize(html, {
          ADD_ATTR: ["target", "colspan", "rowspan", "align", "loading", "aria-hidden", "encoding"],
        });
      }
      { const g = ++renderGen; html = await renderMermaidInHtml(html); if (g !== renderGen) return; deps.renderIntoPreview(html); return; }
    }
    // Markdown 模式：先把代码块 / 行内代码用占位符保护起来，避免公式正则误伤代码里的 $ 与反斜杠。
    let text = deps.editor.value;
    deps.computeEditorMap(); // 源码行起始偏移 + 折行视觉行映射（编辑↔预览滚动同步/定位用）
    // 抽取内嵌 ```bibtex 块（等长空白替换，保持偏移对齐）→ 合并 tab.bibText 建文献库
    const { text: textNoBib, embedded } = deps.extractEmbeddedBib(text);
    text = textNoBib;
    const bibDB = deps.buildBibDB(at0, embedded);
    // 大文档窗口化渲染（浏览时只渲染编辑区中心一段窗口；force=导出时仍走整篇，见下方）
    if (text.length > 200000 && !force) { await deps.renderWindow(true); return; }
    // srcBlockOffsets（每源码块在原文起始偏移，滚动同步/点击定位/左右对应用）+ marked→html 一起在
    // 下方变换后计算，让偏移与渲染块同源 → srcBlockOffsets[i] 与预览第 i 块严格一一对应。
    // rawText = post-bibtex 原文（偏移基准；bibtex 等长空白替换，offset 仍映射源码）。
    deps.srcBlockOffsets = [];
    const rawText = text;
    const bigDoc = text.length > 200000;
    const codeStore = [];
    const CPH = (i) => "\u200bCODE" + i + "\u200b";
    text = text.replace(/```[\s\S]*?```|^[ \t]{0,3}~~~[^\S\n]*\n[\s\S]*?^[ \t]{0,3}~~~/gm, (m) => { codeStore.push(m); return CPH(codeStore.length - 1); }); // BUG-166z：~~~ 围栏须行首（marked 规范）——LaTeX 的 ~（不断行空格，OCR 连续 ~~~）在行中，旧正则把公式当代码围栏吞掉跨段内容（含 $$ 与正文→"内容消失"）
    text = text.replace(/`[^`\n]+`/g, (m) => { codeStore.push(m); return CPH(codeStore.length - 1); });

    let { src, store, PH } = deps.extractMath(text);
    // 抽引用为占位符（代码/公式已是占位符，引用不会被误伤；\cite{} 也在此步移除）
    let citeList;
    ({ src, citeList } = deps.scanCitations(src));
    // 抽 wikilink 为占位符（同层：代码/公式/引用已占位，不会误伤；行内变换保 \n\n 切块数）
    let wikiList;
    ({ src, wikiList } = scanWikilinks(src));
    // 还原代码（让 marked 正常渲染为 <code>/<pre>），公式占位符保留给后面替换
    // 单次正则替换，避免 O(文本长 × 代码块数) 的 split/join 循环（大文档会明显卡顿）
    src = src.replace(/​CODE(\d+)​/g, (_m, i) => codeStore[+i] || "");
    // 大文件：转义散文里的 < >（书里的 bra-ket <ψ|>、OCR 尖括号会被 marked 当 HTML 标签去匹配，
    // 在 JavaScriptCore 上正则回溯极慢）。代码块已还原、由 marked 自行转义；公式/代码占位符无 <>。
    if (text.length > 200000) src = src.replace(/</g, "&lt;").replace(/>/g, "&gt;");

    let html;
    try {
      // 大文件：JavaScriptCore 下 marked.lexer/marked.parse 对整篇大文本正则灾难性慢且超线性（实测
      // 整篇 lex 66s、parse 9.6s）。按 \n\n 把 rawText 与 src 同步切、累积成 ~20KB 批，逐批
      // lex(raw批)取每块偏移 + parse(src批)取 html——批内保留 \n\n 结构（松散列表等仍算一块），
      // 故【偏移】与【html 顶层块】同源、严格一一对应（左右对应准）；小块让 JSC 超线性坍塌（→秒级）；
      // 批间 yield 保 UI 响应。raw 与 src 的 \n\n 序列一致（代码/公式/引用/转义均为行内变换），
      // 若遇 display 数学/代码内含空行导致切块数不一致，退回整篇 lex（慢但准，罕见）。
      const rawParts = rawText.split(/(\n\n+)/);
      const srcParts = src.split(/(\n\n+)/);
      if (bigDoc && !force && rawParts.length === srcParts.length) {
        const g = ++renderGen;
        html = ""; let rawBatch = "", srcBatch = "", rawPos = 0, batchStart = 0;
        for (let i = 0; i < rawParts.length; i++) {
          if (!rawBatch) batchStart = rawPos;
          rawBatch += rawParts[i]; srcBatch += srcParts[i]; rawPos += rawParts[i].length;
          if (rawBatch.length >= 20000 || i === rawParts.length - 1) {
            if (rawBatch.trim()) {
              if (window.marked && marked.lexer) {
                let s = 0;
                for (const tk of marked.lexer(rawBatch).filter(t => t.type !== "space")) {
                  if (!tk.raw) continue;
                  const probe = tk.raw.replace(/\n+$/, "");
                  let idx = probe ? rawBatch.indexOf(probe, s) : s;
                  if (idx < 0) idx = s;
                  deps.srcBlockOffsets.push(batchStart + idx);
                  s = idx + tk.raw.length;
                }
              } else deps.srcBlockOffsets.push(batchStart);
              html += marked.parse(srcBatch, { gfm: false });
            }
            rawBatch = ""; srcBatch = "";
            if (g !== renderGen) return;            // 新渲染到达→丢弃本次
            await new Promise(r => setTimeout(r, 0)); // 让出主线程，UI 可响应
            if (g !== renderGen) return;
          }
        }
      } else {
        // 小文件 / 兜底：整篇 lex 取偏移 + 整篇 parse
        if (window.marked && marked.lexer) {
          let search = 0;
          for (const tk of marked.lexer(rawText).filter(t => t.type !== "space")) {
            if (!tk.raw) continue;
            const probe = tk.raw.replace(/\n+$/, "");
            let idx = probe ? rawText.indexOf(probe, search) : search;
            if (idx < 0) idx = search;
            deps.srcBlockOffsets.push(idx);
            search = idx + tk.raw.length;
          }
        } else {
          let pos = 0;
          for (const part of rawText.split(/(\n\n+)/)) { if (part.trim()) deps.srcBlockOffsets.push(pos); pos += part.length; }
        }
        html = marked.parse(src);
      }
    }
    catch (e) { html = '<p style="color:red">渲染错误: ' + escapeHtml(String(e)) + '</p>'; }

    if (window.DOMPurify) {
      html = DOMPurify.sanitize(html, {
        ADD_ATTR: ["target", "colspan", "rowspan", "align", "loading", "aria-hidden", "encoding"],
      });
    }

    // 把占位符替换成 KaTeX 渲染结果（在 DOMPurify 之后，KaTeX 输出不再被过滤）
    // 单次正则替换，避免 O(html 长 × 公式数) 的 split/join 循环（公式多的大文档会明显卡顿）
    // display 公式外层包 .mdmath 并存原始 tex，供 wrapDisplayMath 超长时按运算符折行重渲。
    if (window.katex && store.length) {
      const rendered = store.map((s) => {
        let out;
        try {
          // S2：KaTeX 输出在 DOMPurify 之后注入 innerHTML；对其单独消毒（html+mathMl profile，
          // 保留 span 与 MathML），失败/被清空则回退原输出（绝不致公式空白）。
          out = katex.renderToString(s.tex, { displayMode: s.display, throwOnError: false, trust: false, strict: false }); // strict:false 关闭 OCR 数学（零宽字符等）的 warning 洪水
        } catch (e) {
          out = '<span style="color:#d33" title="' + escapeHtml(String(e)) + '">' +
            escapeHtml(s.tex) + "</span>";
        }
        if (s.display) {
          // data-tex 存原始 LaTeX（encodeURIComponent 防属性注入），便于折行重渲。
          // BUG-166y：渲染失败(out 含 katex-error)→ defunct 块：按源码行数给最小高度——
          // 编辑器里该公式源码占 ~30 行(~720px)，预览红字仅 ~220px：同 off 时编辑器视口
          // 被公式占住、预览"看穿"到后文 = 用户感"预览超前约 1/3 页"。给失败块占住与
          // 编辑器源码行相当的纵向空间，两侧视觉步调一致（封顶 1600px 防极端长公式）。
          const dead = out.indexOf("katex-error") >= 0;
          const srcLines = s.tex.split("\n").length + Math.floor(s.tex.length / 90); // 显式行+长行折行粗估
          const mh = dead ? Math.min(1600, 96 + srcLines * 24) : 0;
          out = '<span class="mdmath' + (dead ? " defunct" : "") + '"' + (dead ? ' style="min-height:' + mh + 'px"' : "") +
            ' data-tex="' + encodeURIComponent(s.tex) + '">' + out + "</span>";
        }
        return out;
      });
      html = html.replace(/​MATH(\d+)​/g, (_m, i) => rendered[+i] || "");
    }

    // 还原引用占位为 [n] 上标，并追加「参考文献」表（单次正则，见 BUG-011）
    html = deps.renderCitations(html, citeList, bibDB);
    // 还原 wikilink 占位为链接/置灰 span（DOMPurify 之后，单次正则）
    html = deps.renderWikilinks(html, wikiList);

    // mermaid 预渲染（异步）：把 ```mermaid 代码块替换为 SVG，写入 html 字符串。
    // 代际守卫：await 后若已有更新的 render 启动，丢弃本次结果，避免覆盖新内容。
    const myGen = ++renderGen;
    html = await renderMermaidInHtml(html);
    if (myGen !== renderGen) return;
    deps.renderIntoPreview(html);
  }

  return { get renderGen() { return renderGen; }, set renderGen(v) { renderGen = v; }, get mermaidReady() { return mermaidReady; }, set mermaidReady(v) { mermaidReady = v; }, get mermaidSeq() { return mermaidSeq; }, set mermaidSeq(v) { mermaidSeq = v; }, initMermaid, cleanupMermaidTemp, renderMermaidInHtml, render };
}
