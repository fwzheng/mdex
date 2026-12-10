// SPDX-License-Identifier: Apache-2.0
//
// 前进/返回：统一导航历史（文档/标签跳转 + 文件内光标位置）----------
// navStack 记录"导航点" {tabId, offset, scrollTop}：标签切换/链接打开/点击定位时即时记；
// 文件内光标远距(>200 字)移动后防抖记一条（覆盖"编辑历史"）。返回/前进在栈内回溯，
// 程序化跳转(navGo)期间 navSuppress 抑制再记录，避免自激；关闭标签后 navPrune 清理。 */
//
// 从 src/app.js 抽出的模块（改造路线 reports/06 阶段 1.5）。整段声明搬进工厂函数，对外用到的函数由工厂 return。
// 依赖全部显式列出，并一律经 x 惰性访问（不在创建时求值）：可变状态不会在创建时被固化，
// 也不依赖各段的抽取顺序。
import { $ } from "../ui/dom.mjs";
import { trimUndoBytes } from "../core/undo-budget.mjs";

export function createNavHistory(deps) {
  let navStack = [];
  let navIdx = -1;
  let navSuppress = false;
  let navEditTimer = null;
  function updateNavBtns() {
    const b = /** @type {HTMLButtonElement} */ ($("nav-back")), f = /** @type {HTMLButtonElement} */ ($("nav-fwd"));
    if (b) b.disabled = navIdx <= 0;
    if (f) f.disabled = navIdx >= navStack.length - 1;
  }
  function navPush() {
    if (navSuppress) return;
    const at = deps.activeTab(); if (!at) return;
    const pos = { tabId: at.id, offset: deps.editor.selectionStart, scrollTop: deps.editor.scrollTop };
    const cur = navStack[navIdx];
    // 去重：同标签且偏移/滚动几乎不变则不记
    if (cur && cur.tabId === pos.tabId && Math.abs(cur.offset - pos.offset) <= 2 && Math.abs(cur.scrollTop - pos.scrollTop) <= 4) return;
    navStack.length = navIdx + 1;                 // 截断前进历史
    navStack.push(pos);
    while (navStack.length > 500) navStack.shift(); // C6: 长度封顶，防长会话无界增长
    navIdx = navStack.length - 1;
    updateNavBtns();
  }
  function navPrune() {
    const n = navStack.filter((p) => deps.tabs.some((x) => x.id === p.tabId));
    if (n.length === navStack.length) return;
    navStack = n;
    if (!navStack.length) navIdx = -1;
    else if (navIdx >= navStack.length) navIdx = navStack.length - 1;
    updateNavBtns();
  }
  async function navGo(idx) {
    if (idx < 0 || idx >= navStack.length) return;
    const pos = navStack[idx];
    if (!deps.tabs.some((x) => x.id === pos.tabId)) { navPrune(); return; }
    navSuppress = true;
    try {
      if (pos.tabId !== deps.activeId) deps.switchTab(pos.tabId);
      deps.editor.setSelectionRange(pos.offset, pos.offset, true);
      deps.markEdProg(() => { deps.editor.scrollTop = pos.scrollTop; });
      deps.editor.focus();
    } finally { navIdx = idx; navSuppress = false; updateNavBtns(); }
  }
  function navBack() { if (navIdx > 0) navGo(navIdx - 1); }
  function navFwd() { if (navIdx < navStack.length - 1) navGo(navIdx + 1); }
  function navOnEdit() {
    if (navSuppress) return;
    clearTimeout(navEditTimer);
    navEditTimer = setTimeout(() => {
      const at = deps.activeTab(); if (!at) return;
      const cur = navStack[navIdx];
      const off = deps.editor.selectionStart;
      const v = deps.editor.value;
      const newLine = v.slice(0, off).split("\n").length;
      // 记录每步编辑操作的位置：不同标签，或换了行（同行连续输入合并为一条，避免逐字符淹没）
      const sameLine = cur && cur.tabId === at.id && v.slice(0, cur.offset).split("\n").length === newLine;
      if (!sameLine) navPush();
    }, 350);
  }
  // 自定义撤销/重做栈（textarea execCommand 在 WKWebView 不可靠——一次全退回，改自建快照栈）
  let undoStack = [], redoStack = [];
  let undoLast = { v: "", s: 0, e: 0 };
  let undoTimer = 0;
  // 把当前编辑器状态立即入撤销栈。程序化编辑(wrapSelection/insertBlock/linePrefix)直接调用——
  // 它们改 editor.value 不触发 input 事件，而 undoSnapshot 绑在 input 上，导致工具栏格式化(加粗/链接/表格等)
  // 不入栈、Ctrl+Z 与回退按钮撤销不了。pushUndo 先清掉待触发的防抖定时，立即落栈。
  function pushUndo() {
    clearTimeout(undoTimer);
    const v = deps.editor.value; // editor.value 是 textarea getter，缓存一次复用（#性能4）
    if (v !== undoLast.v) {
      undoStack.push(undoLast);
      if (undoStack.length > 500) undoStack.shift();
      trimUndoBytes(undoStack); // C4: 按字节预算封顶
      redoStack = [];
    }
    undoLast = { v, s: deps.editor.selectionStart, e: deps.editor.selectionEnd };
  }
  // 用户输入触发：200ms 防抖合并（连续输入=一步）；定时到再 pushUndo。
  function undoSnapshot() {
    clearTimeout(undoTimer);
    undoTimer = setTimeout(pushUndo, 200); // 200ms 合并：连续快速输入=一步，停顿>200ms=新的一步（细粒度）
  }
  // 程序化编辑(wrapSelection/insertBlock/linePrefix)专用：把调用方在【编辑前】捕获的快照 prev 入栈，
  // undoLast 设为编辑后。直接用 prev 而非全局 undoLast——后者可能因文档载入/切换未同步而过时(如空值)，
  // 入栈会导致 Ctrl+Z 把文档清空。用 prev 保证撤销目标=真实编辑前内容。
  function commitUndo(prev) {
    clearTimeout(undoTimer);
    if (prev.v !== deps.editor.value) { // 有实质变化才入栈
      undoStack.push(prev);
      if (undoStack.length > 500) undoStack.shift();
      trimUndoBytes(undoStack); // C4: 按字节预算封顶
      redoStack = [];
    }
    undoLast = { v: deps.editor.value, s: deps.editor.selectionStart, e: deps.editor.selectionEnd };
  }
  function doUndo() {
    if (!undoStack.length) return;
    redoStack.push({ v: deps.editor.value, s: deps.editor.selectionStart, e: deps.editor.selectionEnd });
    trimUndoBytes(redoStack); // C4: redoStack 同样受限（原本无任何上限）
    const p = undoStack.pop();
    deps.editor.value = p.v; deps.editor.setSelectionRange(p.s, p.e || p.s); undoLast = p;
    deps.editor.focus(); deps.scheduleRender();
  }
  function doRedo() {
    if (!redoStack.length) return;
    undoStack.push({ v: deps.editor.value, s: deps.editor.selectionStart, e: deps.editor.selectionEnd });
    trimUndoBytes(undoStack); // C4
    const n = redoStack.pop();
    deps.editor.value = n.v; deps.editor.setSelectionRange(n.s, n.e || n.s); undoLast = n;
    deps.editor.focus(); deps.scheduleRender();
  }
  function resetUndo() {
    clearTimeout(undoTimer); // 清掉前一个标签遗留的待入栈快照（L7），避免切标签后误压入新标签栈
    undoStack = []; redoStack = [];
    undoLast = { v: deps.editor.value, s: deps.editor.selectionStart, e: deps.editor.selectionEnd };
  }
  // 程序化替换编辑原语：把 [s,e) 换成 text，撤销语义与 wrapSelection/commitUndo 一致——
  // 编辑前状态入栈（含 500 条上限 + 字节封顶 C4 + 清 redo），undoLast 指向编辑后、选区落在新文本上。
  // 收敛此前散落 5 处的「splice + 撤销入栈 + setSelectionRange + scheduleRender」三件套
  // （AI applyResult/insertResult、apply-ai-edit 监听器×2、搜索替换 doReplace），统一撤销语义。
  function replaceRange(s, e, text) {
    const prev = { v: deps.editor.value, s, e };
    deps.editor.value = deps.editor.value.slice(0, s) + text + deps.editor.value.slice(e);
    commitUndo(prev);
    deps.editor.setSelectionRange(s, s + text.length);
  }
  (function initNav() {
    const u = $("undo-btn"), r = $("redo-btn");
    if (u) u.addEventListener("click", (e) => { e.preventDefault(); doUndo(); });
    if (r) r.addEventListener("click", (e) => { e.preventDefault(); doRedo(); });
    deps.editor.addEventListener("input", undoSnapshot); // 编辑→快照入撤销栈
    deps.editor.addEventListener("keyup", navOnEdit);
    deps.editor.addEventListener("click", navOnEdit);
    // Ctrl+Z / Ctrl+Y 拦截→自定义撤销/重做（拦截 textarea 原生 undo，避免两套冲突）
    deps.editor.addEventListener("keydown", (e) => {
      const mod = e.metaKey || e.ctrlKey;
      if (mod && e.key.toLowerCase() === "z" && !e.shiftKey) { e.preventDefault(); doUndo(); }
      else if (mod && (e.key.toLowerCase() === "y" || (e.key.toLowerCase() === "z" && e.shiftKey))) { e.preventDefault(); doRedo(); }
    });
    // 导航历史（编辑位置跳转）仍由 Alt+← / Alt+→ 触发
    document.addEventListener("keydown", (e) => {
      if (e.altKey && !e.shiftKey && !(e.metaKey || e.ctrlKey)) {
        if (e.key === "ArrowLeft") { e.preventDefault(); navBack(); }
        else if (e.key === "ArrowRight") { e.preventDefault(); navFwd(); }
      }
      // 浏览器降级：Ctrl/Cmd+Shift+B 切侧栏（Tauri 下由原生菜单加速键触发，避免重复）
      if (!deps.isTauri && (e.metaKey || e.ctrlKey) && e.shiftKey && e.key.toLowerCase() === "b") {
        e.preventDefault(); deps.toggleWorkspace();
      }
    });
  })();

  return { navPush, navPrune, commitUndo, resetUndo, replaceRange };
}
