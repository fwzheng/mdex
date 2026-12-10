// SPDX-License-Identifier: Apache-2.0
//
// 工作区（Phase 1b）：文件夹侧栏 + 跨文件 wikilink + 反向链接 ----------
// 状态是窗口级的（多窗口各开各的 vault，不跨窗口共享索引，避免同步坑）。
// [[页面]] 解析规则（窄起步）：同目录同名 → vault 全局 basename 唯一 → 多个匹配取路径最短。
// 断链保守处理：点击 toast 提示，不建页。 */
//
// 从 src/app.js 抽出的模块（改造路线 reports/06 阶段 1.5）。整段声明搬进工厂函数，对外用到的函数由工厂 return。
// 依赖全部显式列出，并一律经 deps.x 惰性访问（不在创建时求值）：可变状态不会在创建时被固化，
// 也不依赖各段的抽取顺序。
import { $ } from "../ui/dom.mjs";
import { swallow } from "../ui/swallow.mjs";
import { toast } from "../ui/toast.mjs";
import { t } from "../i18n/index.mjs";
import { escapeHtml } from "../core/html.mjs";
import { baseName } from "../core/paths.mjs";
import { resolveWikiPage } from "../core/wikilink.mjs";

export function createWorkspace(deps) {
  const ws = {
    root: "",              // 工作区根绝对路径（""=未开）
    show: false,           // 侧栏可见性（记住跨会话）
    tab: "tree",           // "tree" | "links"
    expanded: new Set(),   // 展开的目录路径（树懒加载状态）
    index: null,           // {files:[{path,mtime}], links:[{src,target,alias}]}（scan_wiki_index 结果）
    indexAt: 0,            // 索引构建时间戳（防并发重扫）
  };
  // 打开/切换工作区（root="" 表示关闭）。异步：建索引 → 渲树。
  async function openWorkspace(root) {
    if (!root) { closeWorkspace(); return; }
    ws.root = root;
    ws.expanded = new Set([root]);
    ws.show = true;
    $("sidebar").hidden = false;
    $("sb-title").textContent = "📁 " + baseName(root);
    $("sb-title").title = root;
    renderSbTree();            // 先渲染根（懒加载，子级点开才枚举）
    refreshWikiIndex();        // 异步建索引（反链 + 跨文件解析用）
    try { localStorage.setItem("md-ws", JSON.stringify({ root, show: true })); } catch (e) { swallow("openWorkspace#1", e); }
  }
  function closeWorkspace() {
    ws.root = ""; ws.index = null; ws.expanded = new Set();
    $("sidebar").hidden = true;
    try { localStorage.setItem("md-ws", JSON.stringify({ root: "", show: ws.show })); } catch (e) { swallow("closeWorkspace#1", e); }
    deps.scheduleRender();          // wiki-pending → 可能升级 wiki-link
  }
  function toggleWorkspace() {
    if (!ws.root) { menuOpenFolder(); return; }   // 无工作区 → 走选择流程
    ws.show = !ws.show;
    $("sidebar").hidden = !ws.show;
    try { localStorage.setItem("md-ws", JSON.stringify({ root: ws.root, show: ws.show })); } catch (e) { swallow("toggleWorkspace#1", e); }
  }
  // 菜单「打开文件夹」/ 拖入文件夹 共同入口
  async function menuOpenFolder() {
    if (!deps.isTauri) return;
    try {
      const root = await deps.invoke("pick_folder");
      if (root) await openWorkspace(root);
    } catch (e) { toast(t("openFail") + e); }
  }
  // 会话恢复：启动时读 md-ws（vault 仍存在才恢复，移走/删除则清掉——BUG-038 家族防御）
  async function restoreWorkspace() {
    let saved = null;
    try { saved = JSON.parse(localStorage.getItem("md-ws") || "null"); } catch (e) { swallow("restoreWorkspace#1", e); }
    if (!saved || !saved.root) return;
    try {
      if (await deps.invoke("path_exists", { path: saved.root })) {
        await openWorkspace(saved.root);
        if (saved.show === false) { ws.show = false; $("sidebar").hidden = true; }
      } else {
        localStorage.removeItem("md-ws");
      }
    } catch (_) { /* path_exists 不可用（浏览器）→ 忽略 */ }
  }
  // 文件树渲染（懒加载：只画一层，目录点击才枚举子级）
  async function renderSbTree() {
    const host = $("sb-tree");
    if (!ws.root) { host.innerHTML = ""; return; }
    host.innerHTML = '<div class="sb-empty">' + escapeHtml(t("sbLoading")) + "</div>";
    const items = await deps.invoke("list_dir", { dir: ws.root }).catch((e) => swallow("renderSbTree#1", e, null));
    host.innerHTML = "";
    if (!items) { host.innerHTML = '<div class="sb-empty">' + escapeHtml(t("sbEmpty")) + "</div>"; return; }
    const frag = document.createDocumentFragment();
    for (const it of items) frag.appendChild(sbNode(it, 0));
    host.appendChild(frag);
  }
  // 单个树节点（目录可展开；.md/.html 点击开标签）
  function sbNode(it, depth) {
    const el = document.createElement("button");
    el.className = "sb-item";
    el.style.paddingInlineStart = (8 + depth * 14) + "px";
    if (it.isDir) {
      const open = ws.expanded.has(it.path);
      const caret = document.createElement("span");
      caret.className = "sb-caret";
      caret.textContent = open ? "▾" : "▸";
      el.appendChild(caret);
      const ico = document.createElement("span"); ico.className = "sb-ico"; ico.textContent = "📁";
      el.appendChild(ico);
      const nm = document.createElement("span"); nm.textContent = it.name;
      nm.style.overflow = "hidden"; nm.style.textOverflow = "ellipsis";
      el.appendChild(nm);
      el.onclick = () => toggleSbDir(el, it, depth);
    } else {
      const caret = document.createElement("span"); caret.className = "sb-caret";
      el.appendChild(caret);
      const ico = document.createElement("span"); ico.className = "sb-ico"; ico.textContent = "📄";
      el.appendChild(ico);
      const nm = document.createElement("span"); nm.textContent = it.name;
      nm.style.overflow = "hidden"; nm.style.textOverflow = "ellipsis";
      el.appendChild(nm);
      markActiveSbItem(el, it.path);
      el.onclick = () => { deps.openPath(it.path); };
    }
    return el;
  }
  // 目录展开/收起：展开→子级插到本节点后（懒加载 list_dir）；收起→移除子节点
  async function toggleSbDir(el, it, depth) {
    const path = it.path;
    if (ws.expanded.has(path)) {
      ws.expanded.delete(path);
      const c = el.querySelector(".sb-caret"); if (c) c.textContent = "▸";
      let n = el.nextElementSibling;
      while (n && (parseInt(n.getAttribute("data-depth") || "0", 10) > depth || n.getAttribute("data-dir") === path)) {
        const nx = n.nextElementSibling; n.remove(); n = nx;
      }
      return;
    }
    ws.expanded.add(path);
    const c = el.querySelector(".sb-caret"); if (c) c.textContent = "▾";
    const kids = await deps.invoke("list_dir", { dir: path }).catch((e) => swallow("toggleSbDir#1", e, null));
    if (!kids || !kids.length) return;
    const frag = document.createDocumentFragment();
    for (const k of kids) {
      const node = sbNode(k, depth + 1);
      node.setAttribute("data-depth", String(depth + 1));
      node.setAttribute("data-dir", path);
      frag.appendChild(node);
    }
    el.after(frag);
  }
  // 当前打开文件在树里高亮（切标签时刷新）
  function markActiveSbItem(el, path) {
    const at = deps.activeTab();
    if (at && at.path === path) el.classList.add("active");
  }
  function refreshSbActive() {
    const at = deps.activeTab();
    $("sb-tree").querySelectorAll(".sb-item").forEach((el) => {
      el.classList.toggle("active", !!(at && el.getAttribute("data-path") === at.path));
    });
  }
  // 反向链接面板：当前文档被哪些文件链接（按索引 links 过滤 target 匹配本文件 basename）
  function renderSbLinks() {
    const host = $("sb-links");
    if (!ws.index || !ws.index.links) { host.innerHTML = '<div class="sb-empty">' + escapeHtml(t("sbEmpty")) + "</div>"; return; }
    const at = deps.activeTab();
    if (!at || !at.path || !ws.root) { host.innerHTML = '<div class="sb-empty">' + escapeHtml(t("sbLinksHint")) + "</div>"; return; }
    let rel = "";
    try { rel = at.path.slice(ws.root.length).replace(/^[\\/]+/, ""); } catch (_) { rel = ""; }
    const myBase = rel.replace(/\.(md|markdown)$/i, "").toLowerCase();
    const backlinks = ws.index.links.filter((l) => {
      const t = String(l.target || "").replace(/\.md$/i, "").toLowerCase();
      return t === myBase || t === rel.toLowerCase();
    });
    if (!backlinks.length) { host.innerHTML = '<div class="sb-empty">' + escapeHtml(t("sbNoBacklinks")) + "</div>"; return; }
    const frag = document.createDocumentFragment();
    for (const bl of backlinks) {
      const b = document.createElement("button");
      b.className = "sb-bl-item";
      const srcName = String(bl.src).slice(String(bl.src).lastIndexOf("/") + 1);
      b.innerHTML = '<span class="sb-bl-src"></span><span class="sb-bl-ctx"></span>';
      b.querySelector(".sb-bl-src").textContent = srcName;
      b.querySelector(".sb-bl-ctx").textContent = "[[" + bl.target + (bl.alias ? "|" + bl.alias : "") + "]]";
      const abs = ws.root + "/" + String(bl.src);
      b.title = abs;
      b.onclick = () => { deps.openPath(abs); };
      frag.appendChild(b);
    }
    host.appendChild(frag);
  }
  // 建索引 / 增量重扫（文件保存后调；mtime 变化文件少时只重读变化文件——1b-4 再做，先全量）
  async function refreshWikiIndex() {
    if (!ws.root || !deps.isTauri) return;
    const stamp = ++ws.indexAt;
    try {
      const idx = await deps.invoke("scan_wiki_index", { root: ws.root });
      if (stamp !== ws.indexAt) return;   // 已有更新的扫描 → 丢弃本次
      ws.index = idx;
      if (ws.tab === "links") renderSbLinks();
      deps.scheduleRender();                    // wiki-pending ↔ wiki-link 状态可能变化
    } catch (_) { /* 索引失败静默：树仍可用，仅跨文件解析/反链缺失 */ }
  }
  // [[页面]] 点击：解析 → openPath；断链保守 toast
  async function jumpToWikiPage(page) {
    if (!ws.root || !ws.index) { toast(t("wikiNoWorkspace")); return; }
    const at = deps.activeTab();
    let curRel = "";
    if (at && at.path && at.path.startsWith(ws.root)) {
      curRel = at.path.slice(ws.root.length).replace(/^[\\/]+/, "");
    }
    const rel = resolveWikiPage((ws.index.files || []).map((f) => f.path), page, curRel);
    if (!rel) { toast(t("wikiPageNotFound").replace("{p}", page)); return; }
    await deps.openPath(ws.root + "/" + rel);
  }
  // 侧栏 UI 绑定
  function initWorkspaceUi() {
    $("sb-close").onclick = () => toggleWorkspace();
    $("sb-tab-tree").onclick = () => {
      ws.tab = "tree";
      $("sb-tab-tree").classList.add("active"); $("sb-tab-links").classList.remove("active");
      $("sb-tree").hidden = false; $("sb-links").hidden = true;
    };
    $("sb-tab-links").onclick = () => {
      ws.tab = "links";
      $("sb-tab-links").classList.add("active"); $("sb-tab-tree").classList.remove("active");
      $("sb-links").hidden = false; $("sb-tree").hidden = true;
      renderSbLinks();
    };
  }

  return { ws, openWorkspace, closeWorkspace, toggleWorkspace, menuOpenFolder, restoreWorkspace, refreshSbActive, renderSbLinks, refreshWikiIndex, jumpToWikiPage, initWorkspaceUi };
}
