// SPDX-License-Identifier: Apache-2.0
//
// 搜索替换
//
// 从 src/app.js 抽出的模块（改造路线 reports/06 阶段 1.5）。整段声明搬进工厂函数，对外用到的函数由工厂 return。
// 依赖全部显式列出，并一律经 x 惰性访问（不在创建时求值）：可变状态不会在创建时被固化，
// 也不依赖各段的抽取顺序。
import { $ } from "../ui/dom.mjs";
import { swallow } from "../ui/swallow.mjs";
import { toast } from "../ui/toast.mjs";
import { SYNC_TIMING as T } from "../sync/timing.mjs";
import { syncPolicy as P } from "../sync/policy.mjs";
import { t } from "../i18n/index.mjs";

export function createSearchReplace(deps) {
  let searchMatches = [];
  let searchIdx = -1;
  const searchBar = $("search-bar");
  /** @type {HTMLInputElement} */
  const searchInput = /** @type {HTMLInputElement} */ ($("search-input"));
  /** @type {HTMLInputElement} */
  const replaceInput = /** @type {HTMLInputElement} */ ($("replace-input"));
  const editorHl = $("editor-hl");
  // CM 模式：把搜索匹配作为 Decoration 推给 CM（画在内容里，替代 #editor-hl 覆盖层，根治"差一两格"）
  function pushSearchMarks() {
    if (!deps.cm || !deps.setSearchMarks) return;
    let marks;
    if (searchBar.hidden || !searchInput.value || !searchMatches.length) marks = [];
    else { const q = searchInput.value; marks = searchMatches.map((pos, i) => ({ start: pos, end: pos + q.length, current: i === searchIdx })); }
    deps.cm.dispatch({ effects: deps.setSearchMarks.of(marks) });
  }
  // 编辑器搜索高亮：CM 模式把匹配作为 Decoration 推给 CM（画在 .cm-content 里，Phase 3.2）。
  function renderEditorHighlight() { pushSearchMarks(); }
  // 预览：把可见文本节点里的查询串包进 <mark>，第 searchIdx 个加 current（闪一闪）。每次渲染后重跑。
  function highlightPreview() {
    deps.preview.querySelectorAll("mark.search-mark").forEach((m) => {
      const p = m.parentNode; if (!p) return;
      p.replaceChild(document.createTextNode(m.textContent), m); p.normalize();
    });
    if (searchBar.hidden || !searchInput.value) return;
    const q = searchInput.value; if (!q) return;
    const tw = document.createTreeWalker(deps.preview, NodeFilter.SHOW_TEXT, {
      acceptNode(n) {
        const pn = n.parentNode; if (!pn) return NodeFilter.FILTER_REJECT;
        const tag = pn.nodeName;
        if (tag === "SCRIPT" || tag === "STYLE" || tag === "MARK") return NodeFilter.FILTER_REJECT;
        return n.nodeValue.indexOf(q) !== -1 ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT;
      }
    });
    const nodes = []; while (tw.nextNode()) nodes.push(tw.currentNode);
    let idx = 0;
    for (const node of nodes) {
      const parts = node.nodeValue.split(q);
      if (parts.length <= 1) continue;
      const frag = document.createDocumentFragment();
      for (let i = 0; i < parts.length; i++) {
        if (parts[i]) frag.appendChild(document.createTextNode(parts[i]));
        if (i < parts.length - 1) {
          const mk = document.createElement("mark");
          mk.className = "search-mark" + (idx === searchIdx ? " current" : "");
          mk.textContent = q;
          frag.appendChild(mk); idx++;
        }
      }
      node.parentNode.replaceChild(frag, node);
    }
  }
  function openSearch(showReplace) {
    searchBar.hidden = false;
    $("replace-row").hidden = !showReplace;
    searchInput.focus();
    searchInput.select();
    doSearch(1);
  }
  function closeSearch() {
    searchBar.hidden = true;
    renderEditorHighlight(); // 清空编辑器高亮覆盖层
    highlightPreview();      // 清空预览高亮
    deps.editor.focus();
  }
  function updateSearchMatches() {
    const q = searchInput.value;
    searchMatches = [];
    if (q) {
      let pos = 0;
      while ((pos = deps.editor.value.indexOf(q, pos)) !== -1) {
        searchMatches.push(pos);
        pos += q.length;
      }
    }
    searchIdx = searchMatches.length ? 0 : -1;
    $("search-count").textContent = searchMatches.length
      ? (searchIdx + 1) + "/" + searchMatches.length : "0/0";
  }
  function doSearch(dir) {
    updateSearchMatches();
    if (!searchMatches.length) { $("search-count").textContent = "0/0"; return; }
    // 找离当前选区最近的匹配：向后(下)从选区【末尾】找，向前(上)从选区【开头】找。
    // 用 selectionEnd 才能跳过当前已选中的那条匹配（旧代码用 >= selectionStart 会反复命中同一条，下箭头无反应）。
    const cur = deps.editor.selectionStart;
    const curEnd = deps.editor.selectionEnd;
    if (dir > 0) {
      searchIdx = searchMatches.findIndex((p) => p >= curEnd);
      if (searchIdx < 0) searchIdx = 0;
    } else {
      searchIdx = -1;
      for (let i = searchMatches.length - 1; i >= 0; i--) {
        if (searchMatches[i] < cur) { searchIdx = i; break; }
      }
      if (searchIdx < 0) searchIdx = searchMatches.length - 1;
    }
    selectMatch();
  }
  function selectMatch() {
    if (searchIdx < 0 || !searchMatches.length) return;
    const pos = searchMatches[searchIdx];
    const len = searchInput.value.length;
    // 不抢焦点：setSelectionRange 在 textarea 未聚焦时仍能设置选区并滚动到可见，
    // 保留焦点在搜索框，否则每输入一个字符就把后续按键灌进正文（旧 bug）。
    deps.editor.setSelectionRange(pos, pos + len);
    // 滚动到可见：用 offToEditorY（编辑器 offset→像素 Y，经 #editor-yprobe 实测视觉行位置，已计入
    // 软折行与当前字号）。原实现用「逻辑行号 × 硬编码 14×1.7」——长段落的软折行与用户字号缩放
    // 均会让该值偏离真实像素位置，匹配越靠后（上方折行段落越多）偏差越大：首条能居中、后续大多
    // 落到视口下方甚至不可见。搜索时 textarea 未聚焦（避免按键灌入正文），浏览器原生「滚动选区
    // 到可见」不触发，故必须用实测 Y 手动滚到位（与编辑↔预览滚动同步同源，BUG-060/104）。
    { const _y = deps.offToEditorY(pos); if (_y >= 0) markEdProg(() => { deps.editor.scrollTop = _y - deps.editor.clientHeight / 2; }); }
    $("search-count").textContent = (searchIdx + 1) + "/" + searchMatches.length;
    renderEditorHighlight(); // 刷新高亮：当前条 current 闪一闪
    highlightPreview();
  }
  function doReplace() {
    if (searchIdx < 0 || !searchMatches.length) return;
    const q = searchInput.value;
    const r = replaceInput.value;
    const pos = searchMatches[searchIdx];
    deps.replaceRange(pos, pos + q.length, r); // 搜索替换原本未入撤销栈，replaceRange 顺带补上（修复而非行为变化）
    deps.scheduleRender();
    updateSearchMatches();
    if (searchMatches.length) selectMatch();
  }
  function doReplaceAll() {
    const q = searchInput.value;
    const r = replaceInput.value;
    if (!q) return;
    deps.editor.value = deps.editor.value.split(q).join(r);
    deps.scheduleRender();
    searchMatches = [];
    searchIdx = -1;
    $("search-count").textContent = "0/0";
    toast(t("replaceAll") + " ✓");
  }
  // 搜索输入 debounce（#性能2）：原每次按键都 doSearch→renderEditorHighlight 全量重建
  // editor.value 转义 innerHTML，连输 "hello" 触发 5 次。80ms trailing 合并：停顿才搜、连击只算一次。
  // 回车/上一条/下一条按钮仍即时响应（它们直接调 doSearch，不经此 debounce）。
  let searchInputTimer = 0;
  searchInput.addEventListener("input", () => {
    clearTimeout(searchInputTimer);
    searchInputTimer = setTimeout(() => doSearch(1), 80);
  });
  searchInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter") { e.preventDefault(); doSearch(e.shiftKey ? -1 : 1); }
    else if (e.key === "Escape") { e.preventDefault(); closeSearch(); }
  });
  replaceInput.addEventListener("keydown", (e) => {
    if (e.key === "Escape") { e.preventDefault(); closeSearch(); }
  });
  $("search-next").onclick = () => doSearch(1);
  $("search-prev").onclick = () => doSearch(-1);
  $("search-close").onclick = closeSearch;
  // 编辑器滚动：同步高亮覆盖层滚动；编辑器正文被改：重算匹配并刷新覆盖层（预览由 render 钩子刷新）。
  // 用户直接操作 editor(wheel/触控/拖滚动条/键盘)的最近时间戳：区分"用户驱动 editor"vs"程序推 editor 的余波 scroll"。
  // WKWebView 下 syncAnchors(preview→editor) 推 editor 产生的 scroll 事件【异步延迟】到达，可能落在 wheel 间隙触发的
  // scrollend→scrollSrc=null 之后→裸 scrollSrc!=="preview" 误判为用户驱动→editor→preview 把 preview 反拉回 editor 滞后位
  // (深度预览滚动 line547+ 复现回跳)。scrollSrc 时序不可靠，故镜像 preview 侧(lastPreviewUser)用用户交互时间戳兜底。
  // lastEditorUser / edProgAt 两个时间戳在状态机里（P.userAt.ed / P.program）。下面几段注释是它们存在的理由，逐条保留。
  // 用户直接操作 editor(wheel/触控/拖滚动条/键盘)的最近时间戳：区分"用户驱动 editor"vs"程序推 editor 的余波 scroll"。
  // WKWebView 下 syncAnchors(preview→editor) 推 editor 产生的 scroll 事件【异步延迟】到达，可能落在 wheel 间隙触发的
  // scrollend→scrollSrc=null 之后→裸 scrollSrc!=="preview" 误判为用户驱动→editor→preview 把 preview 反拉回 editor 滞后位
  // (深度预览滚动 line547+ 复现回跳)。scrollSrc 时序不可靠，故镜像 preview 侧(lastPreviewUser)用用户交互时间戳兜底。
  // BUG-166：macOS/Windows 原生滚动条拖动不产生任何 web 事件（wheel/pointerdown 都没有，只有 scroll）
  // → lastEditorUser 不更新 → userEditor=false → 同步/recenter 全不跟：预览欠账停在原位，
  // 松手后点击编辑区 click handler 一步把 preview 拉几十万 px → renderWindowLazy 异步 parse 新段
  // 再反拉 = 用户见"很大跳动"（快速长拖尤其剧烈）。修：scroll 序列本身也是用户信号——大步滚动进入暂停契约；
  // 程序推 editor（syncAnchors / offToEditorY 等）设 scrollTop 前记时间戳，其后窗口内的 scroll 都算程序回声
  //（WKWebView 下程序设置的 scroll 事件异步延迟到达，setTimeout(0) 标记窗太窄，事件落在窗外被当用户 → editor→preview
  // 反拉 = 跳回，webkit test-preview 实测回归）。这两条现在都在状态机里：只有 user / foreign 的大步才暂停，
  // 回声由 markEdProg 的时间戳 + 目标位置识别（BUG-180）。
  const markEdProg = (fn, top) => { P.program("ed", performance.now(), top); try { fn(); } catch (e) { swallow("toplevel#10", e); } }; // top = 写入目标（已知时传），其 scroll 回声据此识别
  deps.editor.addEventListener("wheel", () => { P.native("ed", performance.now()); }, { passive: true });
  deps.editor.addEventListener("touchstart", () => { P.native("ed", performance.now()); }, { passive: true });
  deps.editor.addEventListener("pointerdown", () => { P.native("ed", performance.now()); });
  deps.editor.addEventListener("keydown", () => { P.native("ed", performance.now()); }, { passive: true }); // CM 键盘滚屏
  let edSettleT = 0; // 编辑器侧静置收尾的定时器（对称于 src/sync/index.mjs 的 pvSettleT）
  deps.editor.addEventListener("scroll", () => {
    if (editorHl) { editorHl.scrollTop = deps.editor.scrollTop; editorHl.scrollLeft = deps.editor.scrollLeft; }
    // 来源分类、暂停契约、是否驱动 / recenter——都由状态机判定（src/sync/policy.mjs）。
    // BUG-178 / BUG-180：旧实现只看"单步 >800px"就暂停、不看来源——换窗后编辑器（被我们 pv→ed 推动）的回声、
    // 外来位移都会再置暂停。现在只有用户 / 外来滚动的大步才暂停。
    const st = deps.editor.scrollTop;
    const d = P.scroll("ed", performance.now(), st);
    deps.tr("ed-scroll", () => ({ st: Math.round(st), d: d.first ? -1 : Math.round(d.step), cls: d.cls, paused: d.paused, anchor: d.anchor, userAge: Math.round(performance.now() - P.userAt.ed), src: P.src }));
    if (d.entered || d.reanchored) deps.tr("ed-pause", () => ({ by: d.cls, entered: d.entered, st: Math.round(st), d: Math.round(d.step), anchor: d.anchor }));
    if (d.paused) {
      // BUG-166j：暂停期零程序写入——recenter 与双向同步都让位，静置后 settle 统一收尾。
      // 暂停期编辑器侧窗口内容若已滚出旧窗口很远，渲染窗口靠下方"暂停期扩窗"分支维持。
      if (deps.winStart >= 0) deps.scheduleEditorLazyParse(); // 内容照常挂——按【编辑器中心】解析（BUG-175，见该函数注释）
      // 编辑器侧静置收尾（对称 pvSettleT）：300ms 无滚动 → 解除暂停 + 一次对齐。
      // 【锚定规则】用户拖的是【编辑器】→ editor 是锚，只拉 preview。锚是否在编辑器、有没有用户证据由 P.settle 判定；
      // 对齐前确认预览窗口覆盖编辑器中心（vContent 覆盖编辑器中心 off，由暂停期的 scheduleEditorLazyParse 挂好），
      // 未覆盖则只解除暂停、不对齐（preview 保持原位，等下次正常滚动对齐——绝不用旧段映射拉 preview）。
      clearTimeout(edSettleT);
      edSettleT = setTimeout(() => {
        const edOff = deps.editorYToOff(deps.editor.scrollTop + deps.editor.clientHeight / 2);
        const covered = () => edOff >= 0 && edOff >= deps.winStart && edOff <= deps.winEnd;
        const s = P.settle("ed", performance.now(), { covered });
        deps.tr("ed-settle", () => ({ userFresh: s.userish, unpause: s.unpause, align: s.align, why: s.why, anchor: s.anchor, edOff, winStart: deps.winStart, winEnd: deps.winEnd, covered: covered() }));
        if (s.align) deps.syncAnchors(deps.editor, deps.preview);
      }, T.settle);
      return;
    }
    if (d.recenter) deps.scheduleWindowRecenter();
    if (d.drive) deps.scheduleSync(deps.editor, deps.preview);
  });
  deps.editor.addEventListener("input", () => {
    if (!searchBar.hidden) { updateSearchMatches(); renderEditorHighlight(); }
  });
  $("replace-btn").onclick = doReplace;
  $("replace-all-btn").onclick = doReplaceAll;

  return { searchBar, editorHl, renderEditorHighlight, highlightPreview, openSearch, get lastEditorUser() { return P.userAt.ed; }, set lastEditorUser(v) { P.native("ed", v); }, markEdProg };
}
