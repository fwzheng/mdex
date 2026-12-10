// SPDX-License-Identifier: Apache-2.0
//
// 文献引用（BibTeX，numeric / unsrt 风格）----------
// 语法：[@key] / [@k1; @k2] / [@key, p. 12]  或 LaTeX 兼容 \cite{key} / \citep{key}
// .bib 来源：① 文档内 ```bibtex 代码块（自包含）② 「文献」按钮加载的 .bib（tab.bibText）
// 渲染：正文 [n] 上标（按首次出现编号），文末追加「参考文献」有序列表。
// 占位符 ​CITE i​ 复用零宽字符模式，marked + DOMPurify 不动它；还原走单次正则（见 BUG-011）。
// */
//
// 从 src/app.js 抽出的模块（改造路线 reports/06 阶段 1.5）。整段声明搬进工厂函数，对外用到的函数由工厂 return。
// 依赖全部显式列出，并一律经 x 惰性访问（不在创建时求值）：可变状态不会在创建时被固化，
// 也不依赖各段的抽取顺序。
import { $ } from "../ui/dom.mjs";
import { t } from "../i18n/index.mjs";
import { escapeHtml } from "../core/html.mjs";
import { parseCiteInner } from "../core/latex.mjs";

export function createCitations(deps) {
  const CITE_RE = /​CITE(\d+)​/g;
  const _bibCache = new Map();
  // 解析 .bib 文本 → Map<key, entry>（entry = {type, key, fields:{title,author,...}}）
  // 库默认对标题做 sentence-case；此处关闭以保留原始大小写（LaTeX 不自动小写标题）。
  function parseBib(text) {
    if (!window.BibTeXParser || !text) return null;
    const cached = _bibCache.get(text);
    if (cached) return cached;
    let entries = [];
    try { entries = (window.BibTeXParser.parse(text, { sentenceCase: false }) || {}).entries || []; }
    catch (e) { return null; }
    const db = new Map();
    for (const e of entries) if (e && e.key) db.set(e.key, e);
    if (_bibCache.size > 8) _bibCache.clear();
    _bibCache.set(text, db);
    return db;
  }
  // 合并「加载的 .bib」与「内嵌 bibtex 块」两路来源
  function buildBibDB(tab, embedded) {
    const parts = [];
    if (tab && tab.bibText && tab.bibText.trim()) parts.push(tab.bibText);
    if (embedded && embedded.trim()) parts.push(embedded);
    if (!parts.length) return null;
    return parseBib(parts.join("\n\n"));
  }
  // 抽取文档内 ```bibtex / ~~~bibtex 代码块：内容累加进 embedded，块体用等长空白替换
  // （仅保留换行）以保持 srcBlockOffsets 与 editor.value 偏移对齐（点击定位用）。
  function extractEmbeddedBib(text) {
    let embedded = "";
    const re = /(^|\n)[ \t]*(`{3}|~{3})\s*bibtex\s*\n([\s\S]*?)\n[ \t]*\2/g;
    const t = text.replace(re, (m, lead, _fence, body) => {
      embedded += (embedded ? "\n\n" : "") + body.trim();
      // 等长空白替换：保留换行符，其余字符变空格
      return lead + m.slice(lead.length).replace(/[^\n]/g, " ");
    });
    return { text: t, embedded };
  }
  // 在 src（已保护代码/公式为占位符）中把引用替换为 ​CITE i​ 占位符，收集 citeList
  // 单遍联合正则：[@...] 与 \cite...{...} 按文本位置依次处理，保证编号按出现顺序
  function scanCitations(src) {
    const citeList = [];
    const PH = (i) => "​CITE" + i + "​";
    const re = /\[\s*@([^\]]*)\]|\\cite[a-zA-Z]*\s*\{([^}]*)\}/g;
    src = src.replace(re, (m, atInner, citeInner) => {
      let keys, locator = "";
      if (atInner != null) {
        ({ keys, locator } = parseCiteInner(atInner));
        if (!keys.length) return m;
      } else {
        keys = citeInner.split(",").map((s) => s.trim().replace(/^@/, "")).filter(Boolean);
        if (!keys.length) return m;
      }
      const i = citeList.length; citeList.push({ keys, locator });
      return PH(i);
    });
    return { src, citeList };
  }
  // 格式化作者列表：1 人 "J. Smith"｜2 人 "J. Smith and B. Jones"｜≥3 人 "J. Smith et al."
  function fmtAuthors(au) {
    if (!au) return "";
    if (typeof au === "string") return au; // 团体作者 / 字面量
    if (!Array.isArray(au) || !au.length) return "";
    const ini = (fn) => (fn || "").split(/[ .\-]+/).filter(Boolean)
      .map((p) => p[0] ? p[0].toUpperCase() + "." : "").join(" ");
    const one = (a) => (ini(a.firstName) + " " + (a.lastName || "")).trim();
    let s;
    if (au.length === 1) s = one(au[0]);
    else if (au.length === 2) s = one(au[0]) + " and " + one(au[1]);
    else s = one(au[0]) + " et al.";
    return s;
  }
  // 格式化单条文献（unsrt 风格）。字段已由库做 LaTeX→unicode 解码（-- → en-dash、重音等）。
  function fmtEntry(e) {
    const f = e && e.fields ? e.fields : {};
    const parts = [];
    const au = fmtAuthors(f.author);
    if (au) parts.push(au);
    if (f.title) parts.push('<span class="bib-title">' + escapeHtml(f.title) + "</span>");
    const venue = [];
    if (f.journal) venue.push("<em>" + escapeHtml(f.journal) + "</em>");
    else if (f.booktitle) venue.push("<em>" + escapeHtml(f.booktitle) + "</em>");
    else if (f.publisher) venue.push(escapeHtml(f.publisher));
    const volnum = [];
    if (f.volume) volnum.push(escapeHtml(String(f.volume)));
    if (f.number) volnum.push("(" + escapeHtml(String(f.number)) + ")");
    if (volnum.length) venue.push(volnum.join(""));
    if (f.pages) venue.push(escapeHtml(String(f.pages)));
    if (venue.length) parts.push(venue.join(", "));
    if (f.year) parts.push(escapeHtml(String(f.year)));
    let s = parts.map((p) => p.trim()).filter(Boolean).join(". ");
    s = s.replace(/\.{2,}/g, "."); // 合并多余句点（如 "et al.." → "et al."）
    if (s && !/[.!?]$/.test(s)) s += "."; // 条目以句点收尾
    return s;
  }
  // 还原 ​CITE i​ 占位为上标链接，并按首次出现给已知 key 编号、追加参考文献表
  let lastBibOrder = []; // lastBibOrder[n-1] = 编号为 n 的 key（供文献表回链跳转用）
  function renderCitations(html, citeList, bibDB) {
    if (!citeList || !citeList.length) { lastBibOrder = []; return html; }
    const num = new Map(); let next = 1; const order = [];
    citeList.forEach((c) => c.keys.forEach((k) => {
      if (bibDB && bibDB.has(k) && !num.has(k)) { num.set(k, next++); order.push(k); }
    }));
    lastBibOrder = order.slice();
    // 单次正则还原（避免 O(文本长 × 引用数) 的 split/join 循环，见 BUG-011）
    html = html.replace(CITE_RE, (_m, i) => {
      const c = citeList[+i]; if (!c) return "";
      const parts = c.keys.map((k) => {
        const n = num.get(k);
        if (n == null) return "?";
        return '<a href="#ref-' + n + '">' + n + "</a>";
      });
      let body = parts.join(", ");
      if (c.locator) body += ", " + escapeHtml(c.locator);
      return '<sup class="cite">[' + body + "]</sup>";
    });
    if (!order.length) return html; // 无已知条目则不输出文献表
    let bib = '<section class="bibliography" id="refs"><h2>' + escapeHtml(t("references")) +
      '</h2><ol class="biblist">';
    order.forEach((k) => {
      const n = num.get(k);
      bib += '<li class="bibitem" id="ref-' + n + '"><a class="bib-back" data-ref="' + n +
        '" title="' + escapeHtml(t("citeJumpTip")) + '">[' + n + ']</a> ' + fmtEntry(bibDB.get(k)) + "</li>";
    });
    bib += "</ol></section>";
    return html + bib;
  }

  return { buildBibDB, extractEmbeddedBib, scanCitations, get lastBibOrder() { return lastBibOrder; }, set lastBibOrder(v) { lastBibOrder = v; }, renderCitations };
}
