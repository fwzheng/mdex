// SPDX-License-Identifier: Apache-2.0
//
// 多标签页
//
// 从 src/app.js 抽出的模块（改造路线 reports/06 阶段 1.5）。整段声明搬进工厂函数，对外用到的函数由工厂 return。
// 依赖全部显式列出，并一律经 deps.x 惰性访问（不在创建时求值）：可变状态（activeId, nextId，段内会写）不会在创建时被固化，
// 也不依赖各段的抽取顺序。
import { $ } from "../ui/dom.mjs";
import { swallow } from "../ui/swallow.mjs";
import { toast } from "../ui/toast.mjs";
import { t } from "../i18n/index.mjs";
import { dirOf, baseName } from "../core/paths.mjs";
import { scanWikilinks } from "../core/wikilink.mjs";
import { imgRefAfterSave } from "../core/img-ref.mjs";

export function createTabModule(deps) {
  // 示例文档版本：模板内容有实质改动时 bump。启动恢复会话时，自动把过期的示例标签
  // 内容刷新为最新模板（仅限带 sample 标记且未另存为文件的标签；用户自有文档永不触碰）。
  const SAMPLE_VER = 2;
  function createTab(opts) {
    const tab = {
      id: deps.nextId++,
      name: opts.name || t("untitled"),
      path: opts.path || "",
      dir: opts.dir || "",
      content: opts.content != null ? opts.content : "",
      type: opts.type || "md", // "md" | "html"：决定 render() 走 Markdown 还是 HTML 渲染
      bibText: opts.bibText || "", // 加载的 .bib 文献库内容（参考文献渲染用）
      sample: opts.sample || null, // {kind,ver}：标记为内置示例文档（cite/mermaid/mdex），便于模板更新后自动刷新
      imgDir: opts.imgDir || null, // 本标签粘贴图片的落盘目录（草稿=缓存临时目录，已保存=<文档目录>/<文件名>_images）
      imgSub: opts.imgSub || null, // markdown 里写的引用前缀（草稿=绝对路径，已保存=<文件名>_images）
      dirty: false,
      scrollTop: 0,
      selStart: 0,
      selEnd: 0,
    };
    deps.tabs.push(tab);
    return tab;
  }
  // 按文件名扩展名判定文档类型
  function fileTypeOf(name) {
    return /\.(html?|xhtml)$/i.test(name || "") ? "html" : "md";
  }

  function renderTabs() {
    const bar = $("tabs");
    bar.innerHTML = "";
    deps.tabs.forEach((tab) => {
      const el = document.createElement("div");
      el.className = "tab" + (tab.id === deps.activeId ? " active" : "");
      el.title = tab.path || tab.name;
      if (tab.dirty) {
        const dot = document.createElement("span");
        dot.className = "tab-dirty";
        el.appendChild(dot);
      }
      const name = document.createElement("span");
      name.className = "tab-name";
      name.textContent = tab.name;
      el.appendChild(name);
      const close = document.createElement("button");
      close.className = "tab-close";
      close.title = t("closeFile");
      close.textContent = "×";
      close.addEventListener("click", (e) => { e.stopPropagation(); closeTab(tab.id); });
      el.appendChild(close);
      el.addEventListener("click", () => switchTab(tab.id));
      el.addEventListener("mousedown", (e) => { if (e.button === 1) { e.preventDefault(); closeTab(tab.id); } });
      bar.appendChild(el);
    });
    updateEmptyState();
  }

  // 空状态切换：所有标签都关闭后，主区域不再自动新建「未命名」空白标签，
  // 改为显示居中提示「请打开或创建一个 Markdown 文件」；重新打开/新建文件时自动恢复。
  // 在 renderTabs 末尾调用，覆盖所有增删/切换/语言变更路径（renderTabs 是标签变更的统一收口）。
  function updateEmptyState() {
    const empty = deps.tabs.length === 0;
    const mainEl = $("main");
    if (mainEl) mainEl.classList.toggle("no-tabs", empty);
    if (empty) {
      deps.activeId = null;
      document.title = "MDeX";
      withoutDirty(() => { deps.editor.value = ""; });
      const pv = $("preview");
      if (pv) pv.innerHTML = "";
    }
  }

  // 切换前把当前编辑器状态存回活动标签，再载入目标标签
  function switchTab(id) {
    if (id === deps.activeId) return;
    clearTimeout(deps.renderTimer); // C10: 取消旧标签的待渲染，避免切标签后旧防抖回调多余触发/短暂串内容
    deps.clickSync.liveViewers = []; // C11: 切标签清空 mermaid 查看器跟踪（旧 offset 指向旧标签块，留着只会向无关窗口发 IPC）
    const cur = deps.activeTab();
    if (cur) {
      cur.content = deps.editor.value;
      cur.scrollTop = deps.editor.scrollTop;
      cur.selStart = deps.editor.selectionStart;
      cur.selEnd = deps.editor.selectionEnd;
    }
    deps.activeId = id;
    loadTab(deps.activeTab());
    renderTabs();
    deps.saveDraft();
    deps.navPush(); // 记录导航点（程序化切换由 navSuppress 抑制）
  }

  function loadTab(tab) {
    if (!tab) { withoutDirty(() => { deps.editor.value = ""; }); deps.updateStats(); deps.updateCursor(); return; }
    withoutDirty(() => { deps.editor.value = tab.content; });
    // 工作区侧栏（Phase 1b）：切标签刷新树高亮 + 反链面板
    if (deps.ws.root) { deps.refreshSbActive(); if (deps.ws.tab === "links") deps.renderSbLinks(); }
    deps.editor.setSelectionRange(tab.selStart || 0, tab.selEnd || 0);
    deps.resetUndo(); // 切标签→重置撤销/重做栈；必须在载入内容之后，否则 undoLast 基线为空/旧值，
                 // 程序化编辑(如 Ctrl+K 链接)的 pushUndo 会把空基线入栈，Ctrl+Z 把文档清空
    document.title = tab.name + " — MDeX";
    // 延后一帧再渲染预览：先让编辑器文本绘制出来（大文件下用户立刻看到内容），
    // 随后才进入较重的预览渲染，避免打开时整窗卡住几秒。
    requestAnimationFrame(() => deps.render());
    if (tab.scrollTop) deps.markEdProg(() => { deps.editor.scrollTop = tab.scrollTop; });
    deps.updateCursor();
    deps.updateStats(); // 立即刷新底部状态栏（文件绝对路径），不等 rAF 渲染
    // 切标签时同步文献库徽标条数
    {
      let n = 0;
      if (window.BibTeXParser && tab.bibText && tab.bibText.trim()) {
        try { n = ((window.BibTeXParser.parse(tab.bibText, { sentenceCase: false }) || {}).entries || []).length; } catch (e) { swallow("loadTab#1", e); }
      }
      updateBibBadge(n);
    }
  }

  // 载入文档时的"不标脏"标记。BUG-004 让 scheduleRender 调用 markDirty 以覆盖所有编辑路径，但程序化载入
  // （loadTab / 新建标签 / init 首屏）同样走 editor.value = → CM 更新监听 → scheduleRender → markDirty，
  // 于是欢迎文档一启动就是"未保存"、新建的空标签一创建就是"未保存"，关闭时都要确认（BUG-182）。
  // 只有真正的载入路径用 withoutDirty 包住；撤销 / 重做 / 替换 / 格式转换等用户操作不包，继续标脏。
  let loadingDoc = false;
  function withoutDirty(fn) {
    const prev = loadingDoc;
    loadingDoc = true;
    try { return fn(); } finally { loadingDoc = prev; }
  }
  function markDirty() {
    if (loadingDoc) return;   // 载入中：不是用户编辑
    const tab = deps.activeTab();
    if (tab && !tab.dirty) { tab.dirty = true; renderTabs(); }
  }

  function newFile() {
    const tab = createTab({ content: "" });
    switchTab(tab.id);
    deps.editor.focus();
  }

  // 未保存关闭确认弹窗。返回 "cancel" | "discard" | "save"。
  // 用自绘弹窗而非原生 confirm()：Tauri WKWebView 下 confirm() 行为不稳定，
  // 且三按钮（取消/不保存/保存）比浏览器二选一更符合编辑器习惯。
  let confirmClosePending = null; // C2: 重入守卫——已有未决弹窗时，新调用先把旧 promise 以 "cancel" 兜底 resolve
  function confirmCloseDialog() {
    return new Promise((resolve) => {
      // C2: 防重入。两次快速触发关闭（如连按 ⌘W、或弹窗期间中键关另一标签）时，旧 promise 会因
      // onclick 被新调用覆盖而永不 resolve，导致 closeTab 续体悬挂、捕获的 idx 陈旧化（叠加 C1 风险）。
      // 新调用先把旧 promise 以 "cancel" 兜底 resolve（C1 已用 indexOf 重定位，安全）。
      if (confirmClosePending) { const prev = confirmClosePending; confirmClosePending = null; prev("cancel"); }
      const mask = $("confirm-mask");
      $("confirm-msg").textContent = t("confirmClose");
      $("confirm-cancel").textContent = t("cancel");
      $("confirm-discard").textContent = t("dontSave");
      $("confirm-save").textContent = t("save");
      mask.hidden = false;
      const done = (v) => { mask.hidden = true; cleanup(); confirmClosePending = null; resolve(v); };
      const onMask = (e) => { if (e.target === mask) done("cancel"); };
      const onKey = (e) => { if (e.key === "Escape") done("cancel"); };
      function cleanup() {
        $("confirm-cancel").onclick = null;
        $("confirm-discard").onclick = null;
        $("confirm-save").onclick = null;
        mask.removeEventListener("click", onMask);
        document.removeEventListener("keydown", onKey);
      }
      $("confirm-cancel").onclick = () => done("cancel");
      $("confirm-discard").onclick = () => done("discard");
      $("confirm-save").onclick = () => done("save");
      mask.addEventListener("click", onMask);
      document.addEventListener("keydown", onKey);
      $("confirm-discard").focus();
      confirmClosePending = resolve;
    });
  }

  // D8 外部修改检测：保存时发现磁盘 mtime 变了，弹"覆盖 / 从磁盘重载 / 取消"。
  // 复用 confirm-mask 三按钮 DOM（与关闭确认弹窗互斥——关闭确认已在保存前结束），各自维护 pending 守卫。
  let confirmOverwritePending = null;
  function confirmOverwriteDialog() {
    return new Promise((resolve) => {
      if (confirmOverwritePending) { const p = confirmOverwritePending; confirmOverwritePending = null; p(null); }
      const mask = $("confirm-mask");
      $("confirm-msg").textContent = t("fileChangedOnDisk");
      $("confirm-cancel").textContent = t("cancel");
      $("confirm-discard").textContent = t("reload");
      $("confirm-save").textContent = t("overwrite");
      mask.hidden = false;
      const done = (v) => { mask.hidden = true; cleanup(); confirmOverwritePending = null; resolve(v); };
      const onMask = (e) => { if (e.target === mask) done(null); };
      const onKey = (e) => { if (e.key === "Escape") done(null); };
      function cleanup() {
        $("confirm-cancel").onclick = null;
        $("confirm-discard").onclick = null;
        $("confirm-save").onclick = null;
        mask.removeEventListener("click", onMask);
        document.removeEventListener("keydown", onKey);
      }
      $("confirm-cancel").onclick = () => done(null);          // 取消
      $("confirm-discard").onclick = () => done("reload");     // 从磁盘重载
      $("confirm-save").onclick = () => done("overwrite");     // 覆盖保存
      mask.addEventListener("click", onMask);
      document.addEventListener("keydown", onKey);
      $("confirm-cancel").focus(); // 默认聚焦"取消"，避免误触覆盖
      confirmOverwritePending = resolve;
    });
  }

  // D8：记录标签文件当前的磁盘 mtime（打开/另存为/会话恢复后调用，作为"外部是否改动"的基线）。
  function recordMtime(tab) {
    if (!tab || !tab.path || !deps.isTauri) return;
    deps.invoke("file_mtime", { path: tab.path }).then((m) => { if (m != null) tab.mtime = m; }).catch((e) => swallow("recordMtime#1", e));
  }

  async function closeTab(id) {
    const tab = deps.tabs.find((x) => x.id === id);
    if (!tab) return;
    if (tab.dirty) {
      const choice = await confirmCloseDialog();
      if (choice === "cancel") return;
      if (choice === "save") {
        // 保存作用于被关闭的标签：先切到它，再显式传 tab 走源文件保存（避免 await 期间切标签存错——C7）
        if (deps.activeId !== id) switchTab(id);
        const ok = await saveFile(tab);
        if (!ok || tab.dirty) return; // 保存被取消/失败 → 不关闭
      }
    }
    // await 之后标签数组可能已被其它异步路径（拖入文件、focus-file 等）改变，
    // 用对象引用重新定位（C1），避免 splice 到错误标签而销毁未保存内容。
    clearTimeout(deps.renderTimer); // C10: 关闭前取消待渲染，防止在飞行渲染回写已关闭标签的预览
    const idx = deps.tabs.indexOf(tab);
    if (idx < 0) return; // 已被其它路径移除，无需再处理
    deps.tabs.splice(idx, 1);
    // C8: 注销/清理失败不再纯静默——至少打 console，便于发现"幽灵窗口登记/临时目录残留"
    if (tab.path && deps.isTauri) deps.invoke("unregister_file", { path: tab.path }).catch((e) => console.warn("unregister_file failed:", e));
    // 未保存草稿：清理其临时图片目录（已保存的图片在文档目录，不动）
    if (!tab.path && tab.imgDir && deps.isTauri) deps.invoke("remove_dir", { path: tab.imgDir }).catch((e) => console.warn("remove_dir failed:", e));
    if (deps.activeId === id) {
      if (deps.tabs.length === 0) {
        // 最后一个标签已关闭：进入空状态（显示「请打开或创建…」提示），不再自动新建空白标签。
        deps.activeId = null;
        loadTab(null);
      } else {
        deps.activeId = deps.tabs[Math.min(idx, deps.tabs.length - 1)].id;
        loadTab(deps.activeTab());
      }
    }
    renderTabs(); // → updateEmptyState() 显示空状态或恢复编辑区
    deps.saveDraft();
    deps.navPrune(); // 清理已关闭标签的导航点
  }

  // 工具栏/菜单「关闭」= 关闭当前标签
  function closeFile() {
    if (deps.activeId != null) closeTab(deps.activeId);
  }

  async function openFile() {
    if (deps.isTauri) {
      try {
        const data = await deps.invoke("pick_and_read");
        if (data) {
          const path = data.path || "";
          // D4：已在别的窗口打开 → claim_file 已置顶那个窗口并切标签，本窗口不重复打开
          if (path && deps.isTauri && await deps.invoke("claim_file", { path }).catch((e) => swallow("openFile#1", e, false))) return;
          const dup = path ? deps.tabs.find((x) => x.path === path) : null;
          if (dup) { switchTab(dup.id); return; }
          const tab = createTab({
            name: data.name || t("untitled"),
            path,
            dir: dirOf(path),
            content: data.content,
            type: fileTypeOf(data.name),
          });
          switchTab(tab.id);
          toast(t("opened") + tab.name);
          recordMtime(tab); // D8: 记录打开时的磁盘 mtime 作为外部修改检测基线
        }
      } catch (e) { toast(t("openFail") + e); }
    } else {
      deps.fileInput.accept = ".md,.markdown,.txt,.html,.htm,text/markdown,text/plain,text/html";
      deps.fileInput.onchange = () => { const f = deps.fileInput.files[0]; if (f) readBrowser(f); deps.fileInput.value = ""; };
      deps.fileInput.click();
    }
  }
  function readBrowser(file) {
    const r = new FileReader();
    r.onload = () => {
      const tab = createTab({ name: file.name, content: r.result, type: fileTypeOf(file.name) });
      switchTab(tab.id);
    };
    r.readAsText(file);
  }

  // 加载 .bib 文献库到当前标签（渲染 [@key] 引用与文末参考文献表）
  async function loadBib() {
    const tab = deps.activeTab();
    if (!tab) return;
    let content = "";
    if (deps.isTauri) {
      try {
        const data = await deps.invoke("pick_and_read_bib");
        if (!data) return; // 用户取消
        content = data.content || "";
      } catch (e) { toast(t("bibLoadFail") + (e && e.message ? e.message : e)); return; }
    } else {
      const f = await new Promise((resolve) => {
        deps.fileInput.accept = ".bib,.txt,text/x-bibtex";
        deps.fileInput.onchange = () => { const x = deps.fileInput.files[0]; deps.fileInput.value = ""; resolve(x); };
        deps.fileInput.click();
      });
      if (!f) return;
      content = await new Promise((resolve) => {
        const r = new FileReader(); r.onload = () => resolve(/** @type {string} */ (r.result)); r.readAsText(f);
      });
    }
    tab.bibText = content;
    // 预解析统计条目数（失败也保留文本，渲染时 parseBib 会再试）
    let n = 0;
    if (window.BibTeXParser && content.trim()) {
      try { n = ((window.BibTeXParser.parse(content, { sentenceCase: false }) || {}).entries || []).length; }
      catch (e) { toast(t("bibLoadFail") + (e && e.message ? e.message : e)); }
    }
    updateBibBadge(n);
    deps.render();
    toast(t("bibLoaded").replace("{n}", String(n)));
  }
  // 更新工具栏徽标显示当前库条目数
  function updateBibBadge(n) {
    const el = $("bib-count");
    if (el) el.textContent = n > 0 ? " " + n : "";
  }
  // 卸载当前标签的外挂文献库（不影响内嵌 ```bibtex 块）
  function unloadBib() {
    const tab = deps.activeTab();
    if (!tab) return;
    if (!tab.bibText || !tab.bibText.trim()) { toast(t("bibEmpty")); return; }
    tab.bibText = "";
    updateBibBadge(0);
    deps.render();
    toast(t("bibUnloaded"));
  }

  // 载入文献引用示例到新标签（含内嵌 bibtex 块，开箱即渲染）
  function openCiteExample() {
    const content = deps.getSampleDoc("cite");
    const tab = createTab({ name: "cite-example.md", content, type: "md", sample: { kind: "cite", ver: SAMPLE_VER } });
    switchTab(tab.id);
    renderTabs();
    toast(t("opened") + tab.name);
  }

  // 载入 Mermaid 图示例到新标签（流程图/时序图/类图/甘特图/饼图等，开箱即渲染）
  function openMermaidExample() {
    const content = deps.getSampleDoc("mermaid");
    const tab = createTab({ name: "mermaid-example.md", content, type: "md", sample: { kind: "mermaid", ver: SAMPLE_VER } });
    switchTab(tab.id);
    renderTabs();
    toast(t("opened") + tab.name);
  }

  // 载入 Wikilink 工作区示例。Tauri：后端在临时目录写一份完整示例 vault（多文件）→
  // openWorkspace 显示侧栏（文件树+反向链接）→ openPath 打开入口文件，跨文件 [[页面]]
  // 链接与反向链接真正可用。浏览器（无文件系统）：回退单文件示例（内联模板）。
  async function openWikiExample() {
    if (deps.isTauri) {
      try {
        const root = await deps.invoke("create_wiki_example");
        await deps.openWorkspace(root);
        await deps.openPath(root + "/wiki-example.md");
      } catch (e) { toast(t("openFail") + e); }
      return;
    }
    const content = deps.getSampleDoc("wiki");
    const tab = createTab({ name: "wiki-example.md", content, type: "md", sample: { kind: "wiki", ver: SAMPLE_VER } });
    switchTab(tab.id);
    renderTabs();
    toast(t("opened") + tab.name);
  }

  // 载入 MDeX 简介/示例文档到新标签（即安装后自动显示的欢迎文档，可随时从「帮助」菜单重新打开）
  function openMdexExample() {
    const tab = createTab({ name: "MDeX-example.md", content: deps.getSampleDoc("mdex"), type: "md", sample: { kind: "mdex", ver: SAMPLE_VER }, dir: deps.appIconPath ? deps.appIconPath.replace(/[\/\\][^\/\\]*$/, "") : "" });
    switchTab(tab.id);
    renderTabs();
    toast(t("opened") + tab.name);
  }

  // 保存源文件。有路径就直写，无路径按 tab 类型走 md/html 另存为。
  // 返回是否真正落盘（用于关闭前保存：取消/失败则不关闭）。
  // 保存当前标签。可显式传入 specificTab（关闭确认流程用，避免读取 activeTab() 在 await 后跑偏——C7）。
  async function saveFile(specificTab) {
    // 工具栏按钮把 saveFile 直接挂成 onclick：第一个实参是 MouseEvent，不是标签。旧写法把它当标签用，
    // tab.path 永远是 undefined → 有路径的文件也走"另存为"面板——"保存按钮的行为是另存为"（BUG-192）；
    // 菜单「保存」/ ⌘S 调用时实参是 ()，所以一直正常。只认数字 id 的标签对象，其余一律取当前标签。
    const tab = specificTab && typeof specificTab === "object" && Number.isFinite(specificTab.id) ? specificTab : deps.activeTab();
    if (!tab) return false;
    if (tab.path && deps.isTauri) {
      try {
        // D8 外部修改检测：保存前比对磁盘 mtime。被外部程序改过则弹"覆盖/重载/取消"，不静默覆盖。
        const cur = await deps.invoke("file_mtime", { path: tab.path }).catch((e) => swallow("saveFile#1", e, null));
        if (tab.mtime && cur && cur !== tab.mtime) {
          const choice = await confirmOverwriteDialog();
          if (!choice || choice === "cancel") return false;       // 取消：不保存
          if (choice === "reload") {                              // 重载：丢弃编辑，读回磁盘版本
            const content = await deps.invoke("read_file_at", { path: tab.path });
            deps.editor.value = content; tab.content = content; tab.dirty = false;
            tab.mtime = await deps.invoke("file_mtime", { path: tab.path }).catch(() => tab.mtime) || tab.mtime;
            renderTabs(); deps.scheduleRender(); toast(t("reloaded"));
            return false;
          }
          // choice === "overwrite" → 继续写盘
        }
        await deps.invoke("write_file_at", { path: tab.path, content: deps.editor.value });
        tab.content = deps.editor.value; tab.dirty = false;
        // D8：写后更新基线 mtime，避免下次保存因本次写入触发的 mtime 变化误报。
        const after = await deps.invoke("file_mtime", { path: tab.path }).catch((e) => swallow("saveFile#2", e, null));
        if (after != null) tab.mtime = after;
        renderTabs(); toast(t("saved"));
        if (deps.ws.root) deps.refreshWikiIndex();   // Phase 1b：保存后刷新 vault 索引（反链/跨文件解析跟随最新）
        return true;
      } catch (e) { toast(t("saveFail") + e); return false; }
    }
    return tab && tab.type === "html" ? saveAsHtml() : saveAsMarkdown();
  }
  // 文档保存到 newPath 时安置图片：
  //   草稿首存(oldPath 空) → 移动临时图片目录到 <newDir>/<stem>_images（消费临时目录），绝对引用重写为相对
  //   另存为副本(oldPath 有) → 扫描 markdown 里【所有相对图片引用】，把引用到的图片文件夹/散图
  //     从 oldDir 拷到 newDir（保留原件；不重写引用，引用仍按相对路径在新目录有效）
  // 草稿临时目录重名 → 自动改名 <stem>_images_N 并提示。
  // 扫描 editor.value 里所有 ![](path) 图片引用，按 oldDir 解析后拷到 targetDir(扁平) + 改写为 targetSub/名。
  // 相对路径无 oldDir 时跳过(无法解析)。返回是否有引用被改写。供 placeImagesOnSave 首存(示例图标等)与另存为共用。
  async function scanCopyImages(targetDir, targetSub, oldDir) {
    const exists = (p) => deps.invoke("path_exists", { path: p }).catch((e) => swallow("scanCopyImages#3", e, false));
    const usedNames = new Set();
    const refMap = Object.create(null);
    const re = /!\[[^\]]*\]\(([^)]+)\)/g;
    let mm;
    while ((mm = re.exec(deps.editor.value))) {
      const p = (mm[1] || "").split(/\s+/)[0].replace(/^<|>$/g, "");
      if (refMap[p] !== undefined) continue;
      let decoded = p;
      try { decoded = decodeURIComponent(decoded); } catch (e) { swallow("scanCopyImages#1", e); }
      if (!decoded || /^(data:|https?:|blob:|asset:|mailto:|#)/i.test(decoded)) { refMap[p] = p; continue; }
      const isAbs = decoded.charAt(0) === "/" || /^[A-Za-z]:[\\/]/.test(decoded);
      if (!isAbs && !oldDir) { refMap[p] = p; continue; }
      const src = isAbs ? decoded : (oldDir + "/" + decoded);
      const origName = baseName(decoded);
      let finalName = origName;
      let n2 = 2;
      while (usedNames.has(finalName) || (src !== targetDir + "/" + finalName && await exists(targetDir + "/" + finalName))) {
        finalName = origName.replace(/^([^.]*)(\.[^.]+)?$/, (_, s, e) => s + "_" + n2++ + (e || ""));
      }
      usedNames.add(finalName);
      const dst = targetDir + "/" + finalName;
      let copied = (src === dst);
      if (!copied) { try { if (await exists(src)) { await deps.invoke("copy_file", { from: src, to: dst }); copied = true; } } catch (e) { swallow("scanCopyImages#2", e); } }
      // 仅拷贝成功（或已在目标处）才改写引用；失败保留原引用，避免写出指向不存在图片的 <stem>_images/ 断链路径
      refMap[p] = imgRefAfterSave(copied, targetSub, finalName, p);
    }
    let changed = false;
    for (const p in refMap) {
      if (refMap[p] !== p) { deps.editor.value = deps.editor.value.split("](" + p).join("](" + refMap[p]); changed = true; }
    }
    return changed;
  }
  // 文档保存到 newPath 时安置图片（草稿首存移动临时目录 / 另存为副本拷贝）。
  // 返回 true=所有关键写入（move_dir / 引用回写）成功；false=有关键失败——
  // 调用方据此保持 dirty=true 并告警，避免"已保存"提示掩盖图片引用已断（D7）。
  async function placeImagesOnSave(tab, oldPath, newPath) {
    if (!deps.isTauri) return true;
    let ok = true;
    // 回写文件：失败记为关键失败（ok=false），不再静默吞错。
    const tryWrite = async (p, c) => {
      try { await deps.invoke("write_file_at", { path: p, content: c }); }
      catch (_) { ok = false; }
    };
    const newDir = dirOf(newPath);
    const newStem = (baseName(newPath).replace(/\.[^.]+$/, "")) || "doc";

    // —— 草稿首存：移动临时目录 ——
    if (!oldPath) {
      if (!tab.imgDir) {
        // 无粘贴图片临时目录：但可能有其它图片引用(如示例图标 mdex_icon.png, 相对 tab.dir)，
        // 扫描拷到 <stem>_images/ + 改相对, 使保存后跨系统可移植(图标随文档走)
        const targetDir = newDir + "/" + newStem + "_images";
        const targetSub = newStem + "_images";
        if (await scanCopyImages(targetDir, targetSub, tab.dir || "")) {
          tab.content = deps.editor.value;
          await tryWrite(newPath, deps.editor.value);
        }
        tab.imgDir = targetDir; tab.imgSub = targetSub;
        return ok;
      }
      let newImgDir = newDir + "/" + newStem + "_images";
      let newImgSub = newStem + "_images";
      if (newImgDir === tab.imgDir) return ok;
      let renamed = false;
      try {
        if (await deps.invoke("path_exists", { path: newImgDir })) {
          let n = 2;
          while (await deps.invoke("path_exists", { path: newDir + "/" + newStem + "_images_" + n })) n++;
          newImgDir = newDir + "/" + newStem + "_images_" + n;
          newImgSub = newStem + "_images_" + n;
          renamed = true;
        }
      } catch (e) { swallow("placeImagesOnSave#1", e); }
      // 整个图片目录迁移失败 → 关键失败（不能让 .md 引用指向已不存在的临时目录）。
      try { await deps.invoke("move_dir", { from: tab.imgDir, to: newImgDir }); }
      catch (_) { return false; }
      if (renamed) toast(deps.imgI18n().renamed.replace("{n}", newImgSub));
      if (tab.imgSub && tab.imgSub !== newImgSub) {
        deps.editor.value = deps.editor.value.split(tab.imgSub + "/").join(newImgSub + "/");
        tab.content = deps.editor.value;
        await tryWrite(newPath, deps.editor.value);   // 改写引用后回写；失败则 ok=false
      }
      tab.imgDir = newImgDir; tab.imgSub = newImgSub;
      return ok;
    }

    // —— 另存为副本(oldPath 有)：引用到的每张图片拷到 <newDir>/<newStem>_images/，引用改成 <newStem>_images/<名>。
    //    变换本身在 copyImagesFlat 里（导出 Markdown 副本也用它）；这里把结果写回编辑器，并把标签的图片目录指过去。
    const targetDir = newDir + "/" + newStem + "_images";
    const targetSub = newStem + "_images";
    const r = await copyImagesFlat(deps.editor.value, dirOf(oldPath), targetDir, targetSub);
    if (r.text !== deps.editor.value) {
      deps.editor.value = r.text;
      tab.content = r.text;
      await tryWrite(newPath, r.text);
    }
    tab.imgDir = targetDir; tab.imgSub = targetSub;
    return r.ok;
  }
  // 把 text 里引用到的图片拷到 targetDir（扁平，不拷文件夹；重名自动改名 _2/_3），并把【返回的新文本】里的引用改成
  // targetSub/<名>。只做文本变换：不碰 editor、不碰标签——调用方决定结果怎么用（另存为：写回编辑器并把标签的
  // 图片目录指过去；导出 Markdown 副本：只写进副本，当前文档不动）。
  // 返回 { text, ok }：ok=false 表示有源图找不到或拷贝失败——那些引用在文本里保持原样，不会指向不存在的目标路径。
  async function copyImagesFlat(text, oldDir, targetDir, targetSub) {
    let ok = true;
    const exists = (p) => deps.invoke("path_exists", { path: p }).catch((e) => swallow("placeImagesOnSave#3", e, false));
    const usedNames = new Set();          // 本批已用的目标文件名（防同批重名）
    const refMap = Object.create(null);   // 原引用 path → 新引用 targetSub/名（去重：同源只拷一次）
    const re = /!\[[^\]]*\]\(([^)]+)\)/g;
    let m;
    while ((m = re.exec(text))) {
      const p = (m[1] || "").split(/\s+/)[0].replace(/^<|>$/g, "");
      if (refMap[p] !== undefined) continue;            // 同一原引用已处理
      let decoded = p;
      try { decoded = decodeURIComponent(decoded); } catch (e) { swallow("placeImagesOnSave#2", e); }
      if (!decoded || /^(data:|https?:|blob:|asset:|mailto:|#)/i.test(decoded)) { refMap[p] = p; continue; }
      const isAbs = decoded.charAt(0) === "/" || /^[A-Za-z]:[\\/]/.test(decoded);
      if (!isAbs && !oldDir) { refMap[p] = p; continue; } // 相对路径又没有原文档目录：无法解析，原样保留
      const src = isAbs ? decoded : (oldDir + "/" + decoded); // 绝对路径用其自身，相对路径按文档目录拼
      const origName = baseName(decoded);
      let finalName = origName;
      // 重名：本批已用 或 目标已存在（且非源自身）→ _2/_3
      let n = 2;
      while (usedNames.has(finalName) || (src !== targetDir + "/" + finalName && await exists(targetDir + "/" + finalName))) {
        finalName = origName.replace(/^([^.]*)(\.[^.]+)?$/, (_, s, e) => s + "_" + n++ + (e || ""));
      }
      usedNames.add(finalName);
      const dst = targetDir + "/" + finalName;
      let copied = (src === dst);
      if (!copied) {
        // 源图找不到 → 记关键失败（ok=false，调用方会提示"保存失败 images"）；拷成功则 copied=true。继续处理其余图片。
        try { if (await exists(src)) { await deps.invoke("copy_file", { from: src, to: dst }); copied = true; } else ok = false; }
        catch (_) { ok = false; }
      }
      // 仅拷贝成功（或已在目标处）才改写引用；失败保留原引用，避免把引用改写成指向不存在的 <stem>_images/ 断链路径
      refMap[p] = imgRefAfterSave(copied, targetSub, finalName, p);
    }
    // 应用引用替换（锚定 `](<path>`，避免子串误伤）
    for (const p in refMap) {
      if (refMap[p] !== p) text = text.split("](" + p).join("](" + refMap[p]);
    }
    return { text, ok };
  }
  // 仅 Markdown 的另存为（保存/关闭前保存的回退路径）。会更新标签身份。
  async function saveAsMarkdown() {
    const tab = deps.activeTab();
    if (!tab) return false;
    if (deps.isTauri) {
      const oldPath = tab.path; // 保存前路径：空=草稿首存(移动临时目录)；有=另存为副本(拷贝)
      try {
        const path = await deps.invoke("save_as", { content: deps.editor.value, defaultName: tab.name });
        if (!path) return false; // 用户取消
        // 图片文件夹随保存安置：草稿首存移动临时目录、另存为副本拷贝；重名自动改名
        const imgOk = await placeImagesOnSave(tab, oldPath, path);
        tab.path = path;
        tab.dir = dirOf(path);
        tab.name = baseName(path) || tab.name;
        tab.type = "md";
        tab.content = deps.editor.value;
        tab.dirty = !imgOk;            // 图片安置失败则保持未保存，避免"已保存"掩盖断链（D7）
        recordMtime(tab);              // D8: 另存为新路径后记录该路径的 mtime 基线
        renderTabs();
        deps.updateStats();
        document.title = tab.name + " — MDeX";
        toast(imgOk ? t("saved") : (t("saveFail") + " images"));
        return imgOk;
      } catch (e) { toast(t("saveFail") + e); return false; }
    }
    const blob = new Blob([deps.editor.value], { type: "text/markdown;charset=utf-8" });
    downloadBlob(blob, tab.name);
    tab.content = deps.editor.value; tab.dirty = false; renderTabs();
    toast(t("downloaded") + tab.name);
    return true;
  }
  // 仅 HTML 的另存为（HTML 标签无路径时「保存」的回退）。会更新标签身份。
  async function saveAsHtml() {
    const tab = deps.activeTab();
    if (!tab) return false;
    if (deps.isTauri) {
      try {
        const base = (tab.name || t("untitled")).replace(/\.(md|markdown|tex|pdf|html?|txt)$/i, "");
        const path = await deps.invoke("pick_save_path", { defaultName: base, format: "html" });
        if (!path) return false; // 用户取消
        await deps.invoke("write_file_at", { path, content: deps.editor.value });
        tab.path = path; tab.dir = dirOf(path); tab.name = baseName(path) || tab.name;
        tab.type = "html"; tab.content = deps.editor.value; tab.dirty = false;
        recordMtime(tab); // D8
        renderTabs(); deps.updateStats(); document.title = tab.name + " — MDeX"; toast(t("saved"));
        return true;
      } catch (e) { toast(t("saveFail") + e); return false; }
    }
    const blob = new Blob([deps.editor.value], { type: "text/html;charset=utf-8" });
    downloadBlob(blob, tab.name);
    tab.content = deps.editor.value; tab.dirty = false; renderTabs();
    toast(t("downloaded") + tab.name);
    return true;
  }
  // 另存为格式选择弹窗。返回 "md" | "pdf" | "tex" | null(取消)。
  // macOS 的 NSSavePanel 不会显示「文件格式」下拉（tauri-plugin-dialog 只设 allowedContentTypes，
  // 不加 accessory view），因此无法在原生存盘对话框里选格式——改在弹对话框前先用自绘弹窗选好。
  function pickExportFormat() {
    return new Promise((resolve) => {
      const mask = $("format-mask");
      $("format-msg").textContent = t("pickFormat");
      mask.hidden = false;
      const done = (v) => { mask.hidden = true; cleanup(); resolve(v); };
      const onMask = (e) => { if (e.target === mask) done(null); };
      const onKey = (e) => { if (e.key === "Escape") done(null); };
      function cleanup() {
        $("format-actions").querySelectorAll("button").forEach((b) => { b.onclick = null; });
        $("format-close").onclick = null;
        mask.removeEventListener("click", onMask);
        document.removeEventListener("keydown", onKey);
      }
      $("format-actions").querySelectorAll("button").forEach((b) => {
        b.hidden = b.dataset.fmt === "tex" && !deps.isTauri;   // LaTeX 导出要把 mermaid 预渲染成图片落盘，浏览器里做不了
        b.onclick = () => done(b.dataset.fmt);
      });
      $("format-close").onclick = () => done(null); // 右上角 × = 取消（与点遮罩/Esc 同效）
      mask.addEventListener("click", onMask);
      document.addEventListener("keydown", onKey);
    });
  }

  // 另存为：把当前文档换一个文件名/位置保存（Markdown 标签存 Markdown 源文件，HTML 标签存 HTML），
  // 当前标签改为指向新文件。只管"源文件换个地方存"，不做格式转换——转成 HTML / PDF / LaTeX 走 exportAs()。
  async function saveAs() {
    const tab = deps.activeTab();
    if (!tab) return false;
    return tab.type === "html" ? saveAsHtml() : saveAsMarkdown();
  }
  // 导出 Markdown 副本：源文件和它引用的图片各拷一份到目标目录（引用只在副本里改成 <stem>_images/…），
  // 当前文档与标签保持不变。对比另存为（saveAsMarkdown）：那边是"以后就编辑新文件"，这边是"留一份拷贝"。
  async function exportMarkdownCopy(tab, path) {
    const newDir = dirOf(path);
    const newStem = (baseName(path).replace(/\.[^.]+$/, "")) || "doc";
    const r = await copyImagesFlat(deps.editor.value, tab.dir || "", newDir + "/" + newStem + "_images", newStem + "_images");
    await deps.invoke("write_file_at", { path, content: r.text });
    toast(r.ok ? t("exported") + baseName(path) : (t("saveFail") + " images"));
  }
  // 导出：转成别的格式另存一份副本，不改变当前标签（标签仍是它的源文件）。
  //  - md：Markdown 副本（源文件 + 图片各拷一份，见 exportMarkdownCopy）
  //  - html：独立 HTML（KaTeX auto-render 在打开时渲染公式）
  //  - pdf-vector：系统打印对话框「存储为 PDF」
  //  - tex：LaTeX 工程（mermaid 预渲染成 PNG、文献内嵌）
  // 以前这整条流程挂在「另存为」上（点「另存为」先弹格式选择，连 Markdown 也要从这里走），与"另存为"的
  // 通行语义不符——想给源文件换个名字的人被拉去选导出格式（BUG-192）。现在「另存为」只做源文件另存，导出独立成项。
  async function exportAs() {
    const tab = deps.activeTab();
    if (!tab) return;
    const fmt = await pickExportFormat();
    if (!fmt) return; // 用户在格式选择弹窗取消
    // 矢量 PDF：由系统打印对话框「存储为 PDF」负责保存，不走 pick_save_path（浏览器与桌面应用相同）
    if (fmt === "pdf-vector") {
      deps.exportPdfVector();
      return;
    }
    if (!deps.isTauri) {
      // 浏览器降级（没有原生存盘对话框）：能直接下载的就下载，其余提示需在桌面应用里导出
      const base = (tab.name || t("untitled")).replace(/\.(md|markdown|tex|pdf|html?|txt)$/i, "");
      if (fmt === "md") { downloadBlob(new Blob([deps.editor.value], { type: "text/markdown;charset=utf-8" }), base + ".md"); toast(t("exported") + base + ".md"); }
      else if (fmt === "html") { downloadBlob(new Blob([await buildExportHtml(tab)], { type: "text/html;charset=utf-8" }), base + ".html"); toast(t("exported") + base + ".html"); }
      // LaTeX 导出要把图片落盘，浏览器里做不了（格式弹窗里该按钮已隐藏），走到这里直接返回
      return;
    }
    let path;
    try {
      // 默认文件名去掉旧扩展名，由后端按所选格式补扩展名
      const base = (tab.name || t("untitled")).replace(/\.(md|markdown|tex|pdf|html?|txt)$/i, "");
      path = await deps.invoke("pick_save_path", { defaultName: base, format: fmt });
    } catch (e) { toast(t("saveFail") + e); return; }
    if (!path) return; // 用户在存盘对话框取消
    try {
      if (fmt === "tex") {
        // HTML 标签导出 LaTeX：先转 Markdown，再走 mdToLatex
        let src = tab.type === "html" ? deps.htmlToMd(deps.editor.value) : deps.editor.value;
        const dir = path.replace(/[/\\][^/\\]*$/, "");
        const stem = baseName(path).replace(/\.[^.]+$/, "");
        // 方案B：mermaid 块预渲染成 PNG 落盘到 <stem>_figs/ 子文件夹，latex 用 \includegraphics(用户编译零依赖)
        const figsSub = stem + "_figs";
        const mermaidImgs = await deps.renderMermaidForLatex(src, dir + "/" + stem + "_figs", figsSub);
        // 普通图片 ![](path)(如示例图标) 像 md 另存为: 拷到 <stem>_figs/ + 改引用为 _figs/名(与 mermaid 图统一)
        const oldDir = tab.dir || "";
        const imgRe = /!\[[^\]]*\]\(([^)]+)\)/g;
        let mm;
        while ((mm = imgRe.exec(src))) {
          const origP = (mm[1] || "").split(/\s+/)[0].replace(/^<|>$/g, "");
          let p = origP;
          try { p = decodeURIComponent(p); } catch (e) { swallow("saveAs#1", e); }
          if (!p || /^(data:|https?:|blob:|asset:|mailto:|#)/i.test(p)) continue;
          const isAbs = p.charAt(0) === "/" || /^[A-Za-z]:[\\/]/.test(p);
          if (!isAbs && !oldDir) continue;
          const sp = isAbs ? p : (oldDir + "/" + p);
          const fn = baseName(p);
          try { if (await deps.invoke("path_exists", { path: sp })) await deps.invoke("copy_file", { from: sp, to: dir + "/" + figsSub + "/" + fn }); } catch (e) { swallow("saveAs#2", e); }
          src = src.split("](" + origP).join("](" + figsSub + "/" + fn);
        }
        // 文献：内嵌 ```bibtex 块 + tab.bibText 解析成 thebibliography 内嵌文末(不另建 .bib)
        const bibSection = deps.buildTexBibliography(src, tab);
        const tex = deps.mdToLatex(src, mermaidImgs, bibSection);
        await deps.invoke("write_file_at", { path, content: tex });
        toast(t("exported") + baseName(path));
      } else if (fmt === "html") {
        await deps.invoke("write_file_at", { path, content: await buildExportHtml(tab) });
        toast(t("exported") + baseName(path));
      } else {
        await exportMarkdownCopy(tab, path);
      }
    } catch (e) { toast(t("saveFail") + (e && e.message ? e.message : e)); }
  }
  // 导出用的独立 HTML：body 用 marked 输出（$...$ 字面量保留，源码干净），数学由 KaTeX auto-render（内联 JS）
  // 打开时渲染。必须先把 $...$ / $$...$$ 抽出占位，否则 marked 会把公式里的 _ * 等当 Markdown 语法破坏。
  async function buildExportHtml(tab) {
    if (tab.type === "html") return deps.buildStandaloneHtml(tab.name, deps.editor.value);
    let text = deps.editor.value;
    // 内嵌 bibtex 块 → 合并 tab.bibText 建库（导出 HTML 也要带文献表）
    const { text: textNoBib, embedded } = deps.extractEmbeddedBib(text);
    text = textNoBib;
    const bibDB = deps.buildBibDB(tab, embedded);
    const mathStore = [];
    text = text.replace(/\$\$([\s\S]+?)\$\$/g, (m) => { mathStore.push(m); return "​MATH" + (mathStore.length - 1) + "​"; });
    text = text.replace(/\$([^\n$]+?)\$/g, (m) => { mathStore.push(m); return "​MATH" + (mathStore.length - 1) + "​"; });
    // 引用占位（在 marked 前，避免 [@key] 被 marked 触动；\cite 同理，见 BUG-029）
    let citeList;
    ({ src: text, citeList } = deps.scanCitations(text));
    // wikilink 占位（同层；导出中 wiki-link 保样式无交互、pending 置灰）
    let wikiList;
    ({ src: text, wikiList } = scanWikilinks(text));
    let srcHtml;
    try { srcHtml = marked.parse(text); } catch (e) { srcHtml = text; }
    srcHtml = srcHtml.replace(/​MATH(\d+)​/g, (_m, i) => mathStore[+i] || "");
    // 还原引用 + 追加文献表（与预览一致）
    srcHtml = deps.renderCitations(srcHtml, citeList, bibDB);
    srcHtml = deps.renderWikilinks(srcHtml, wikiList);
    return deps.buildStandaloneHtml(tab.name, srcHtml);
  }
  function downloadBlob(blob, name) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  return { withoutDirty, SAMPLE_VER, createTab, fileTypeOf, renderTabs, switchTab, markDirty, newFile, confirmCloseDialog, recordMtime, closeFile, openFile, readBrowser, loadBib, unloadBib, openCiteExample, openMermaidExample, openWikiExample, openMdexExample, saveFile, saveAs, exportAs };
}
