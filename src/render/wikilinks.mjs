// SPDX-License-Identifier: Apache-2.0
//
// 文档内 Wikilink 的占位符还原（DOMPurify 之后）。
//
// 从 src/app.js 抽出（改造路线 reports/06 阶段 2：花括号扫描器退役）。纯字符串变换，不碰 DOM；
// 依赖（当前标签、工作区索引、i18n）显式列出并经 deps.x 惰性访问。tools/test-pure.mjs 直接 import 本模块单测。
import { escapeHtml } from "../core/html.mjs";
import { resolveWikiPage } from "../core/wikilink.mjs";

/** @typedef {import("../core/wikilink.mjs").WikiLink} WikiLink */
/**
 * @param {{
 *   activeTab: () => { path?: string } | null | undefined,
 *   ws: { root: string, index: { files: { path: string }[] } | null },
 *   t: (key: string) => string,
 * }} deps
 */
export function createWikilinkRenderer(deps) {
/* ---------- 文档内 Wikilink（Karpathy LLM Wiki 兼容，Phase 1a）----------
   语法：[[#标题]] / [[#标题|别名]]  → 可点击，跳转编辑器光标+预览滚动到该标题
         [[页面]] / [[页面|别名]]    → 置灰待解析（跨文件解析是 Phase 1b 工作区模式）
   排斥：![[嵌入]]、\[[、[[[、[[x]](url)（markdown 链接）原样透传，不当 wikilink。
   占位符 ​WIKI i​ 复用零宽字符模式（marked + DOMPurify 不动它，见 BUG-032）；
   还原走单次正则（见 BUG-011）；替换为行内变换（字符类排除 \n），
   raw 与 src 的 \n\n 切块数不变 → 大文档批切分/renderState.srcBlockOffsets 对齐不受影响（见 BUG-105）。
*/
const WIKI_RE = /​WIKI(\d+)​/g;
// 单次正则还原占位符（DOMPurify 之后）：
// heading 型 → <a class="wiki-link">（无 href——规避 WKWebView hash 导航挤视口，同 .cite 处理）
// page 型   → <span class="wiki-pending">（Phase 1b 前无跨文件解析，置灰不断链）
/** @param {string} html @param {WikiLink[]} wikiList @returns {string} */
function renderWikilinks(html, wikiList) {
  if (!wikiList || !wikiList.length) return html;
  // 工作区索引可用时预解析跨文件链接（page 型升 wiki-link），当前文档相对路径供同目录优先
  const at0 = deps.activeTab();
  let curRel = "";
  if (at0 && at0.path && deps.ws.root && at0.path.startsWith(deps.ws.root)) {
    curRel = at0.path.slice(deps.ws.root.length).replace(/^[\\/]+/, "");
  }
  const files = (deps.ws.index && deps.ws.index.files) ? deps.ws.index.files.map((f) => f.path) : null;
  html = html.replace(WIKI_RE, (_m, i) => {
    const w = wikiList[+i]; if (!w) return "";
    if (w.heading != null) {
      return '<a class="wiki-link" data-wiki-h="' + encodeURIComponent(w.heading) + '">' +
        escapeHtml(w.alias || w.heading) + "</a>";
    }
    // page 型：工作区能解析 → 可点链接；否则置灰待解析（Phase 1b 前的 1a 行为）。走到这里 w 已收窄为 page 型（w.page: string）
    const rel = files ? resolveWikiPage(files, w.page, curRel) : null;
    if (rel) {
      return '<a class="wiki-link wiki-page" data-wiki-p="' + encodeURIComponent(w.page) + '">' +
        escapeHtml(w.alias || w.page) + "</a>";
    }
    return '<span class="wiki-pending" title="' + escapeHtml(deps.t("wikiPending")) + '">' +
      escapeHtml(w.alias || w.page) + "</span>";
  });
  return html;
}
  return renderWikilinks;
}
