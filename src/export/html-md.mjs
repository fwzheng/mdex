// SPDX-License-Identifier: Apache-2.0
//
// HTML ↔ Markdown 转换（档位二）
//
// 从 src/app.js 抽出的模块（改造路线 reports/06 阶段 1.5）。整段声明搬进工厂函数，对外用到的函数由工厂 return。
// 依赖全部显式列出，并一律经 x 惰性访问（不在创建时求值）：可变状态不会在创建时被固化，
// 也不依赖各段的抽取顺序。
import { $ } from "../ui/dom.mjs";
import { swallow } from "../ui/swallow.mjs";
import { toast } from "../ui/toast.mjs";
import { t, getLang, RTL_LANGS } from "../i18n/index.mjs";
import { escapeHtml } from "../core/html.mjs";

export function createHtmlMdConvert(deps) {
  // HTML → Markdown：turndown + GFM 插件。turndown 默认会转义 \ 和 _ 等，
  // 会破坏 LaTeX 公式（\frac→\\frac、下标 _0→\_0）；故对公式段($$…$$/$…$)内
  // 反转义这些字符，保证数学语法原样。
  function htmlToMd(html) {
    if (!window.TurndownService) return html;
    const ts = new TurndownService({
      headingStyle: "atx", codeBlockStyle: "fenced", bulletListMarker: "-",
      emDelimiter: "*", strongDelimiter: "**", linkStyle: "inlined",
    });
    if (window.turndownPluginGfm && turndownPluginGfm.gfm) ts.use(turndownPluginGfm.gfm);
    let md = ts.turndown(html);
    // 公式段内还原被 turndown 转义的 \ _ * ` [ ]
    md = md.replace(/\$\$[\s\S]+?\$\$|\$[^\n$]+\$/g, (m) =>
      m.replace(/\\([\\_*`[\]])/g, "$1"));
    return md;
  }
  // 构建独立 HTML 文档：渲染后的内容 + 内联 CSS（预览排版/KaTeX/hljs），外部打开即有格式。
  // 构建独立 HTML：body 用含 $...$ 字面量的 HTML（非 KaTeX 渲染后的 span 堆，源码干净），
  // 数学公式由 KaTeX auto-render（CDN）在打开时渲染。CSS 内联排版/代码高亮，字体走 CDN。
  function buildStandaloneHtml(title, srcHtml) {
    let html = srcHtml || "";
    if (window.DOMPurify) {
      html = DOMPurify.sanitize(html, {
        ADD_ATTR: ["target", "colspan", "rowspan", "align", "loading", "aria-hidden", "encoding"],
      });
    }
    const tpl = document.createElement("template");
    tpl.innerHTML = html;
    if (window.hljs) {
      // mermaid 块跳过 hljs（保留原始源码供 mermaid 渲染，避免高亮 span 干扰）
      tpl.content.querySelectorAll("pre code:not([data-hl]):not(.language-mermaid)").forEach((el) => {
        try { hljs.highlightElement(el); } catch (e) { swallow("buildStandaloneHtml#1", e); }
      });
    }
    const body = tpl.innerHTML;
    const sels = [":root", "#preview", ".katex", ".hljs", ".cite", ".bibliography", ".bibitem", ".biblist", ".bib-title", ".mermaid-wrap", ".mermaid-err", ".wiki-link", ".wiki-pending"];
    let css = "";
    for (const sheet of document.styleSheets) {
      try {
        for (const rule of sheet.cssRules) {
          const t = rule.cssText;
          if (t.includes("@font-face") || t.includes("data:")) continue;
          if (sels.some((s) => t.includes(s))) css += t + "\n";
        }
      } catch (e) { swallow("buildStandaloneHtml#2", e); }
    }
    const KATEX_CDN = "https://cdn.jsdelivr.net/npm/katex@0.16.11/dist";
    // 内联 KaTeX JS + auto-render（离线也能渲染）；字体走 CDN link（在线完美、离线回退）
    const katexSrc = (document.getElementById("katex-src") || {}).textContent || "";
    const arSrc = (document.getElementById("katex-autorender-src") || {}).textContent || "";
    // 内联 mermaid（离线渲染 ```mermaid 代码块）
    const mermaidSrc = (document.getElementById("mermaid-src") || {}).textContent || "";
    const mermaidBoot = mermaidSrc ?
      '<script>mermaid.initialize({startOnLoad:false,securityLevel:"strict",theme:(window.matchMedia&&matchMedia("(prefers-color-scheme: dark)").matches?"dark":"default")});<\/script>\n' +
      '<script>Array.from(document.querySelectorAll("pre code.language-mermaid")).forEach(function(el){var pre=el.parentElement,src=el.textContent;mermaid.render("mmd-"+Math.random().toString(36).slice(2),src).then(function(r){var d=document.createElement("div");d.className="mermaid-wrap";d.innerHTML=r.svg;pre.replaceWith(d);}).catch(function(e){var d=document.createElement("pre");d.className="mermaid-err";d.textContent=src+"\\n\\n"+(e&&e.message||e);pre.replaceWith(d);});});<\/script>\n' : "";
    return '<!DOCTYPE html>\n<html lang="' + (getLang() || "zh") + '" dir="' + (RTL_LANGS.has(getLang()) ? "rtl" : "ltr") + '">\n<head>\n<meta charset="UTF-8">\n' +
      '<meta name="viewport" content="width=device-width,initial-scale=1">\n<title>' +
      escapeHtml(title || "MDeX") + '</title>\n' +
      '<link rel="stylesheet" href="' + KATEX_CDN + '/katex.min.css" crossorigin>\n' +
      '<style>\n' + css + '</style>\n</head>\n' +
      '<body style="background:var(--bg);color:var(--fg);font-family:var(--sans);margin:0;">\n' +
      '<article id="preview" style="max-width:820px;margin:40px auto;padding:0 24px;line-height:1.7;font-size:16px;">' +
      body + '</article>\n' +
      '<script>' + katexSrc + '<\/script>\n' +
      '<script>' + arSrc + '<\/script>\n' +
      '<script>renderMathInElement(document.getElementById("preview"),{delimiters:[{left:"$$",right:"$$",display:true},{left:"$",right:"$",display:false}],throwOnError:false,trust:false,strict:false});<\/script>\n' +
      mermaidBoot +
      '</body>\n</html>\n';
  }
  // 当前标签 HTML→Markdown，切换为 md 模式
  function convertToMd() {
    const tab = deps.activeTab();
    if (!tab) return;
    const md = htmlToMd(deps.editor.value);
    deps.editor.value = md;
    tab.type = "md";
    tab.dirty = true;
    deps.renderTabs();
    deps.render();
    toast(t("convertedMd"));
  }
  // 当前标签 Markdown→HTML（marked 生成标准 HTML，$...$ 作为文本保留），切换为 html 模式
  function convertToHtml() {
    const tab = deps.activeTab();
    if (!tab) return;
    let html;
    try { html = marked.parse(deps.editor.value); } catch (e) { html = deps.editor.value; }
    deps.editor.value = html;
    tab.type = "html";
    tab.dirty = true;
    deps.renderTabs();
    deps.render();
    toast(t("convertedHtml"));
  }

  return { htmlToMd, buildStandaloneHtml, convertToMd, convertToHtml };
}
