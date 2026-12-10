// SPDX-License-Identifier: Apache-2.0
//
// 另存为 LaTeX（Markdown → .tex，尽力转换）---------- */
// 从 src/app.js 抽出的模块（改造路线 reports/06 阶段 1.5）。整段声明【逐字不变】地搬进工厂函数，
// 对外用到的函数由工厂 return。依赖显式列出：稳定的是函数声明 / 初始化后不再变的绑定；
// 可变状态（mermaidReady, mermaidSeq）经 deps 的 getter / setter 访问，不会在创建时被固化。
import { $ } from "../ui/dom.mjs";
import { swallow } from "../ui/swallow.mjs";
import { toast } from "../ui/toast.mjs";
import { t } from "../i18n/index.mjs";
import { texInline, detectTexLangs } from "../core/latex.mjs";

export function createLatexExport(deps) {
  // 据检测结果拼导言区，首行用 % !TEX program 提示编译引擎（所有情况都标注）：
  //   CJK/阿拉伯/希伯来/印地/泰等 → XeLaTeX；其余 → pdfLaTeX。
  // hasColor 加 xcolor；CJK 加 ctex；西里尔/希腊用 babel；复杂脚本加 polyglossia。
  // mermaid 图由 saveAs 预渲染成 PNG 用 \includegraphics 嵌入(方案B)，只需 graphicx(已含)，无需 mermaid 包/mmdc。
  function texPreamble(langs, hasColor) {
    const needCJK = langs.has("cjk");
    const needComplex = langs.has("arabic") || langs.has("hebrew") || langs.has("devanagari") || langs.has("thai");
    const xe = needCJK || needComplex;
    let prog = xe ? "% !TEX program = xelatex\n" : "% !TEX program = pdflatex\n";
    let h = xe
      ? "\\documentclass{article}\n\\usepackage{fontspec}\n"
      : "\\documentclass{article}\n\\usepackage[utf8]{inputenc}\n\\usepackage[" + (langs.has("cyrillic") ? "T2A" : "T1") + "]{fontenc}\n";
    if (needCJK) h += "\\usepackage[UTF8]{ctex}\n";
    if (!xe) {
      if (langs.has("cyrillic")) h += "\\usepackage[russian,english]{babel}\n";
      else if (langs.has("greek")) h += "\\usepackage[greek,english]{babel}\n";
    } else if (needComplex) {
      h += "% 注意：阿拉伯/希伯来/印地/泰等复杂脚本需 polyglossia 并设相应字体\n\\usepackage{polyglossia}\n";
    }
    h += "\\usepackage{hyperref}\n\\usepackage{graphicx}\n\\usepackage[normalem]{ulem}\n\\usepackage{amsmath,amssymb}\n";
    if (hasColor) h += "\\usepackage[dvipsnames]{xcolor}\n";
    return prog + h;
  }
  // 管道表格行 → tabular。对齐行(:- l :-: c -: r - l)定列对齐；单元格经 texInline 处理公式/代码/链接。
  function mdTableToLatex(rows) {
    const cells = (r) => r.trim().replace(/^\||\|$/g, "").split("|").map((c) => c.trim());
    const aligns = cells(rows[1]).map((a) => {
      const l = /^:/.test(a), rr = /:$/.test(a);
      return (l && rr) ? "c" : rr ? "r" : "l";
    });
    const line = (arr) => arr.map((t) => texInline(t)).join(" & ") + " \\\\";
    let body = "\\hline\n" + line(cells(rows[0])) + "\n\\hline\n";
    for (let k = 2; k < rows.length; k++) {
      if (rows[k].trim() === "") continue;
      body += line(cells(rows[k])) + "\n\\hline\n";
    }
    return "\\begin{tabular}{|" + aligns.join("|") + "|}\n" + body + "\\end{tabular}";
  }
  function mdToLatex(src, mermaidImgs, bibSection) {
    const lines = src.split("\n");
    const out = [];
    let i = 0;
    let mi = 0; // mermaid 块序号(对应 mermaidImgs 数组)
    let listEnv = null;
    const closeList = () => { if (listEnv) { out.push("\\end{" + listEnv + "}"); listEnv = null; } };
    while (i < lines.length) {
      const line = lines[i];
      // 代码围栏：mermaid 围栏 → \includegraphics（saveAs 预渲染成 PNG 落盘，方案B：用户编译零依赖）；
      //   mermaidImgs[mi] 为对应图片文件名(无则回退 verbatim)。其余围栏 → verbatim。
      if (/^```/.test(line)) {
        closeList();
        const lang = (/^```(\w*)/.exec(line) || [])[1] || "";
        const buf = [];
        i++;
        while (i < lines.length && !/^```/.test(lines[i])) { buf.push(lines[i]); i++; }
        i++; // 跳过闭合围栏
        if (lang === "mermaid") {
          const img = mermaidImgs && mermaidImgs[mi++];
          out.push(img
            ? "\\begin{figure}[h]\\centering\\includegraphics[width=0.8\\linewidth,height=\\textheight,keepaspectratio]{" + img + "}\\end{figure}"
            : "\\begin{verbatim}\n" + buf.join("\n") + "\n\\end{verbatim}");
        } else if (lang === "bibtex") {
          // 跳过：bibtex 内容由 saveAs 落盘 <stem>.bib，文末用 \bibliography 引用（不进 body）
        } else {
          out.push("\\begin{verbatim}\n" + buf.join("\n") + "\n\\end{verbatim}");
        }
        continue;
      }
      // 行间公式块：$$ 独占行（常跨多行，见 BUG-037 修后的示例写法）。
      // 必须块级识别：逐行 texInline 的单行数学正则匹配不到跨行 $$…$$，会把独占的 $$ 当普通文本
      // 转义成 \$\$，且把公式体里的 \ _ ^ 转义成 \textbackslash{} \_ \textasciicircum{}（BUG-075）。
      if (/^\s*\$\$\s*$/.test(line)) {
        closeList();
        const mbuf = [];
        i++;
        while (i < lines.length && !/^\s*\$\$\s*$/.test(lines[i])) { mbuf.push(lines[i]); i++; }
        i++; // 跳过闭合 $$
        out.push("$$" + (mbuf.length ? "\n" + mbuf.join("\n") : "") + "\n$$");
        continue;
      }
      // 行间公式块：\[ … \] 各自独占行，同理原样输出。
      if (/^\s*\\\[\s*$/.test(line)) {
        closeList();
        const dbuf = [];
        i++;
        while (i < lines.length && !/^\s*\\\]\s*$/.test(lines[i])) { dbuf.push(lines[i]); i++; }
        i++; // 跳过闭合 \]
        out.push("\\[" + (dbuf.length ? "\n" + dbuf.join("\n") : "") + "\n\\]");
        continue;
      }
      // 引用块
      if (/^>\s?/.test(line)) {
        closeList();
        const buf = [];
        while (i < lines.length && /^>\s?/.test(lines[i])) { buf.push(lines[i].replace(/^>\s?/, "")); i++; }
        out.push("\\begin{quote}\n" + buf.map(texInline).join("\n") + "\n\\end{quote}");
        continue;
      }
      // 标题
      const hm = /^(#{1,6})\s+(.*)$/.exec(line);
      if (hm) {
        closeList();
        const cmds = ["section", "subsection", "subsubsection", "paragraph", "subparagraph", "textbf"];
        const cmd = cmds[hm[1].length - 1] || "textbf";
        out.push("\\" + cmd + "{" + texInline(hm[2]) + "}");
        i++; continue;
      }
      // 分割线
      if (/^(---|\*\*\*|___)\s*$/.test(line)) { closeList(); out.push("\\noindent\\rule{\\linewidth}{0.4pt}"); i++; continue; }
      // 任务列表项
      if (/^\s*[-*+]\s+\[[ xX]\]\s+/.test(line)) {
        if (listEnv !== "itemize") { closeList(); out.push("\\begin{itemize}"); listEnv = "itemize"; }
        const checked = /\[[xX]\]/.test(line);
        out.push("\\item " + (checked ? "$\\boxtimes$ " : "$\\square$ ") +
          texInline(line.replace(/^\s*[-*+]\s+\[[ xX]\]\s+/, "")));
        i++; continue;
      }
      // 无序列表
      if (/^\s*[-*+]\s+/.test(line)) {
        if (listEnv !== "itemize") { closeList(); out.push("\\begin{itemize}"); listEnv = "itemize"; }
        out.push("\\item " + texInline(line.replace(/^\s*[-*+]\s+/, "")));
        i++; continue;
      }
      // 有序列表
      if (/^\s*\d+\.\s+/.test(line)) {
        if (listEnv !== "enumerate") { closeList(); out.push("\\begin{enumerate}"); listEnv = "enumerate"; }
        out.push("\\item " + texInline(line.replace(/^\s*\d+\.\s+/, "")));
        i++; continue;
      }
      // 表格（管道表）：转 tabular 环境（表头+对齐行+数据行）
      if (/^\s*\|.*\|\s*$/.test(line) && i + 1 < lines.length && /^\s*\|[\s:|-]+\|\s*$/.test(lines[i + 1])) {
        closeList();
        const buf = [];
        while (i < lines.length && /^\s*\|.*\|\s*$/.test(lines[i])) { buf.push(lines[i]); i++; }
        out.push(mdTableToLatex(buf));
        continue;
      }
      // 空行
      if (/^\s*$/.test(line)) { closeList(); i++; continue; }
      // 普通段落
      closeList();
      out.push(texInline(line));
      i++;
    }
    closeList();
    const hasColor = /<span\s+[^>]*style\s*=\s*"[^"]*?\bcolor:/i.test(src);
    return texPreamble(detectTexLangs(src), hasColor) +
      "\\begin{document}\n\n" + out.join("\n\n") +
      (bibSection ? "\n\n" + bibSection + "\n" : "") +
      "\n\n\\end{document}\n";
  }
  // SVG 字符串 → PNG data URL(白底, scale 倍超采样保清晰)。失败返回 null。
  async function svgToPngDataUrl(svg, scale) {
    if (!window.html2canvas) return null;
    // 用 html2canvas 截 DOM 内渲染的 SVG: foreignObject 的 mermaid 图(flowchart/classDiagram/stateDiagram)
    // 作为 Image 加载会 onerror 失败; html2canvas 直接渲染 DOM, foreignObject 正常, 中英文也都 OK
    const div = document.createElement("div");
    div.style.cssText = "position:absolute;left:-9999px;top:0;display:inline-block;background:#ffffff;";
    div.innerHTML = String(svg);
    document.body.appendChild(div);
    try {
      const el = div.querySelector("svg");
      if (!el) return null;
      const vb = (el.getAttribute("viewBox") || "").trim().split(/\s+/).map(Number);
      const mw = (el.getAttribute("style") || "").match(/max-width:\s*([\d.]+)/);
      const wAttr = el.getAttribute("width") || "", hAttr = el.getAttribute("height") || "";
      let pw = /%$/.test(wAttr) ? NaN : parseFloat(wAttr), ph = /%$/.test(hAttr) ? NaN : parseFloat(hAttr);
      if (!pw || isNaN(pw)) pw = (mw && +mw[1]) || (vb.length === 4 ? vb[2] : 0) || 300; // 100% 等百分比当无效, 用 viewBox/max-width 真实像素
      if (!ph || isNaN(ph)) ph = (vb.length === 4 ? vb[3] : 0) || 150;
      el.setAttribute("width", String(pw)); el.setAttribute("height", String(ph));
      el.style.maxWidth = "none"; el.style.width = pw + "px"; el.style.height = ph + "px";
      let sc = Math.max(scale || 3, 3);
      if (Math.max(pw, ph) * sc < 1600) sc = Math.max(3, Math.ceil(1600 / Math.max(pw, ph))); // 较大边至少 ~1600px 清晰
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))); // 等两帧让 SVG 完成 DOM 渲染/布局
      const canvas = await window.html2canvas(div, { scale: sc, backgroundColor: "#ffffff", logging: false, useCORS: true });
      return canvas.toDataURL("image/png");
    } catch (_) { return null; }
    finally { if (div.parentNode) div.remove(); }
  }
  // 导出 LaTeX 方案B：把 src 里所有 mermaid 块渲染成【矢量 PDF】落盘到 <figsDir>, 返回文件名数组(顺序与 mdToLatex mermaid 块对齐)。
  // 渲染失败处为 null(mdToLatex 回退 verbatim)。用户编译 .tex 只需 graphicx, 无需 mermaid 包/mmdc。
  async function renderMermaidForLatex(src, figsDir, figsSub) {
    const blocks = [];
    const re = /```mermaid[ \t]*\n([\s\S]*?)```/g;
    let m;
    while ((m = re.exec(src))) blocks.push(m[1].replace(/\s+$/, ""));
    if (!blocks.length || !window.mermaid) return [];
    if (!deps.mermaidReady) deps.initMermaid();
    if (!deps.mermaidReady) return [];
    const names = [];
    const fails = [];
    for (let idx = 0; idx < blocks.length; idx++) {
      const id = "mmd-" + (deps.mermaidSeq++);
      let svg = null;
      const head = blocks[idx].split("\n")[0].slice(0, 18);
      try { const r = await mermaid.render(id, blocks[idx]); svg = r && r.svg; }
      catch (e) { fails.push("#" + (idx + 1) + " " + head + " [render]:" + (e && e.message ? e.message : e)); }
      finally { deps.cleanupMermaidTemp(id); }
      if (!svg) { names.push(null); continue; }
      // 统一 PNG 光栅化: 浏览器渲染 SVG(中英文/foreignObject 全部正常), 成功率最高、无字体问题
      const png = await svgToPngDataUrl(svg, 2);
      const data = (png && png.indexOf("data:image/png;base64,") === 0) ? png.slice(png.indexOf(",") + 1) : null;
      if (!data) { fails.push("#" + (idx + 1) + " " + head + " [png]"); names.push(null); continue; }
      const fname = "mermaid_" + (idx + 1) + ".png";
      try { await deps.invoke("write_bytes_at", { path: figsDir + "/" + fname, data }); names.push(figsSub + "/" + fname); }
      catch (e) { fails.push("#" + (idx + 1) + " " + head + " [write]:" + (e && e.message ? e.message : e)); names.push(null); }
    }
    if (fails.length) toast("mermaid→图 失败 " + fails.length + "/" + blocks.length + ": " + fails.join(" | "));
    return names;
  }
  // 导出 LaTeX 修订3：把 bibtex(内嵌 ```bibtex 块 + tab.bibText) 解析成 thebibliography 环境内嵌到 .tex 文末，
  // 不再另建 .bib 文件(用户无需跑 BibTeX)。entry 字段在 .fields(同 fmtEntry)。
  function buildTexBibliography(src, tab) {
    let bibContent = "";
    try { const { embedded } = deps.extractEmbeddedBib(src); bibContent = ((tab && tab.bibText) || "") + (embedded ? "\n" + embedded : ""); } catch (e) { swallow("buildTexBibliography#1", e); }
    bibContent = bibContent.trim();
    if (!bibContent || !window.BibTeXParser) return "";
    let entries = [];
    try { entries = (window.BibTeXParser.parse(bibContent, { sentenceCase: false }) || {}).entries || []; } catch (e) { swallow("buildTexBibliography#2", e); }
    if (!entries.length) return "";
    const clean = (s) => String(s || "").replace(/\s+/g, " ").trim(); // bibtex 字段值本身是 LaTeX 文本({}保护大小写等),原样保留不转义
    // author 可能是字符串(团体作者)或数组[{firstName,lastName}]; 全列、不缩写(f.author 非 string 时无 .split)
    const fmtAu = (au) => {
      if (!au) return "";
      if (typeof au === "string") return clean(au);
      if (!Array.isArray(au)) return clean(String(au));
      return au.map((a) => {
        if (typeof a === "string") return clean(a);
        const fn = clean(a.firstName), ln = clean(a.lastName);
        return fn && ln ? fn + " " + ln : (ln || fn);
      }).filter(Boolean).join(", ");
    };
    const items = entries.map((en) => {
      const f = (en && en.fields) || {};
      const au = fmtAu(f.author);
      const parts = [];
      if (au) parts.push(au);
      if (f.title) parts.push("\\textit{" + clean(f.title) + "}");
      const ven = [];
      if (f.journal) ven.push("\\textit{" + clean(f.journal) + "}");
      else if (f.booktitle) ven.push("In " + clean(f.booktitle));
      else if (f.publisher) ven.push(clean(f.publisher));
      if (f.volume) ven.push(String(f.volume));
      if (f.pages) ven.push("pp. " + String(f.pages).replace(/--?/g, "-"));
      if (ven.length) parts.push(ven.join(", "));
      if (f.year) parts.push(String(f.year));
      return "\\bibitem{" + (en.key || "") + "} " + parts.filter(Boolean).join(", ") + ".";
    }).filter((s) => s && s.trim());
    if (!items.length) return "";
    return "\\begin{thebibliography}{99}\n" + items.join("\n") + "\n\\end{thebibliography}";
  }

  return { mdToLatex, renderMermaidForLatex, buildTexBibliography };
}
