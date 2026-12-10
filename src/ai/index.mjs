// SPDX-License-Identifier: Apache-2.0
/* ---------- AI 改写（选区下方指令框 → 流式改写 → 预览式应用）----------
* 配置存 localStorage（md-ai-*）；Key 单独存 md-ai-key，且【不纳入】会话自动保存
* （writeDraftNow 只把 {ts,tabs,activeId} 序列化进 md-session，不 dump localStorage → Key 天然隔离）。
* 选区像素定位用 #ai-mirror 镜像 div（见 verify-selection-pos.html，已验证软换行对齐）。
* 网络由 Rust ai_rewrite 命令承担（SSE）；前端只监听 ai-token/ai-done/ai-cancelled/ai-error。
*/
//
// 从 src/app.js 抽出的 AI 辅助模块（改造路线 reports/06 阶段 1.4）。下面这个 IIFE 原本内嵌在 app.js 里，
// 这里【函数体逐字不变】，只把两件事显式化：
//   1. 它用到的外层依赖由 createAiModule(ctx) 传入（见函数开头的解构）——以前是隐式闭包捕获，依赖面要通读 1000 行才知道；
//   2. 可变状态（curViewMode / winLabel）经 ctx 的 getter 惰性读取，不会在创建时被固化成旧值。
// IIFE 自己的状态仍是私有的，没有变。对外接口也没有变：仍然只在创建时执行一次、挂事件、不返回值。
import { $, $input, $textarea, $select, $button } from "../ui/dom.mjs";
import { swallow } from "../ui/swallow.mjs";
import { I18N } from "../i18n/index.mjs";

const T = window.__TAURI__;                                   // Tauri 桥（与 app.js 里的同一个对象）
const isTauri = !!(T && T.core && T.core.invoke);

/**
 * @param {object} aiDeps   （不叫 ctx：模块从 app.js 抽出时 IIFE 内部有个同名局部变量，名字沿用至今）
 * @param {any} aiDeps.cm  @param {any} aiDeps.setAiSel  @param {any} aiDeps.editor  @param {any} aiDeps.preview
 * @param {any} aiDeps.invoke  @param {any} aiDeps.renderMermaidInHtml  @param {any} aiDeps.render  @param {any} aiDeps.renderMathAuto
 * @param {any} aiDeps.scheduleRender  @param {any} aiDeps.replaceRange  @param {any} aiDeps.renderEditorHighlight
 * @param {any} aiDeps.t  @param {any} aiDeps.toast
 * @param {string} aiDeps.winLabel  @param {string} aiDeps.curViewMode   （可变：由 app.js 以 getter 提供）
 */
export function createAiModule(aiDeps) {
  const { cm, t } = aiDeps;   // 其余依赖一律经 x 惰性访问：不依赖各段的抽取顺序
  (function AiModule() {
    const cfg = () => ({
      provider: localStorage.getItem("md-ai-provider") || "openai",
      endpoint: localStorage.getItem("md-ai-endpoint") || "",
      model:    localStorage.getItem("md-ai-model") || "",
      temp:     parseFloat(localStorage.getItem("md-ai-temp")) || 0.7,
      key:      localStorage.getItem("md-ai-key") || "",
    });
    const hasCfg = () => { const c = cfg(); return !!(c.endpoint && c.key && c.model); };

    const pop = $("ai-pop");
    // AI 独立窗口模式：本窗口是否为 ai-panel-* 独立 OS 窗口。是→不读 editor、apply 走 IPC、关浮层=关OS窗口。
    const isAiPanelWindow = aiDeps.winLabel.startsWith("ai-panel-");
    let cursorMode = false; // 光标处（无选区）打开模式：显示编辑区占位 + "在光标处插入"按钮（生成内容后可用）
    let manualEditH = 0; // A 区手动拖动(分隔条)设的高度；0=未手动。layoutEditBody 取 max(manualEditH, 内容高)
    let aiCtxBefore = "", aiCtxAfter = ""; // AI 窗口模式：打开时主窗口传入的上下文（替代 editor.value 切片）
    let jobSeq = 0, job = null, testing = false;
    let selRange = null, acc = "";
    let messages = [];        // 多轮历史 [{role:"user"|"assistant", content}]（assistant 含 EDIT: 前缀）
    let editText = "";        // 编辑区当前文本（多轮演进）
    let origSelText = "";     // 原选区文本（diff 基准）；无选区时为空
    let cursorPos = 0;        // 无选区（插入模式）时的光标位置
    let routeMode = "unknown";// 本回合路由：unknown|edit|chat
    let curInstruction = "";  // 本回合用户指令（onDone 入历史用）
    let curBubble = null;     // 对话区当前流式气泡 DOM
    let editHistory = [], editFuture = []; // 编辑区文本的回退/前进栈（多轮改写状态）
    let editViewMode = "diff"; // 编辑区视图："diff"（源码+diff 高亮）| "render"（渲染预览）
    let editBodyGen = 0; // 编辑区渲染态的代际守卫（mermaid 异步，切视图时作废旧的）
    let editingId = null, deleteConfirmTimer = null; // 预设列表：当前编辑项 id；删除二次确认定时器（v2.1.0）

    // —— A/B 内容定高 + 窗口贴合：仅面板窗口 ai-panel-* 生效 ——
    // 安全不变量(BUG-130)：onResized 回调绝不调 setSize；仅 maybeFitWindow(内容事件/分隔条拖动触发)才 setSize。
    //   A/B 均 flex:none 内容驱动、与窗口尺寸解耦 → setSize 引起的 resize 不改变 A/B 内容 → 反馈循环无法形成。
    let userResized = false; // 用户手拖过 OS 窗口→永久关自动贴合
    let progResize = false;  // 自家 setSize 在飞→其 onResized 回声不算用户拖动
    let sepDragging = false; // 正在拖 A-B 分隔条：期间跳过 maybeFitWindow 的 setSize(由拖动自己 setSize 改窗口)，但 min-size 仍更新
    let sepProgTimer = 0;    // 分隔条拖动中 progResize 的清除句柄(连续 mousemove 不断重置，拖完 300ms 后清)
    let fitArmed = false;    // 初始保护期：挂 onResized 后 1s 内置 true 之前，resize 视为 OS/布局沉淀(非用户拖动)，不锁自动贴合
    let bGrowTimer = 0;      // maybeFitWindow 防抖句柄
    let _fitRAFPending = false;   // scheduleFit 的 rAF 节流标志
    // 防御(BUG-154)：Windows WebView2 上 maybeFitWindow 的 setSize 会触发 ResizeObserver 回声(布局未稳定时
    // A/输入/状态行高度波动)，RO→scheduleFit→maybeFitWindow→setSize 形成反馈循环淹没主线程→AI 窗白屏+卡死。
    // macOS WKWebView 上 BUG-130 的 progResize/"flex:none 解耦"假设有效、循环不形成；Windows 时序不同，需额外冷却闸门。
    let _fitCooldown = 0;             // setSize 后的冷却截止时间戳：此窗口内 scheduleFit(RO 回声)直接忽略
    const FIT_COOLDOWN_MS = 300;      // 冷却时长(ms)：覆盖一次 setSize→resize→RO 回声(通常 1~2 帧)
    // rAF 节流触发 maybeFitWindow：流式输出(B1 逐渐增高)/A 区异步长高/RO 都用它，每帧最多 1 次，窗口紧跟内容。
    let _fitting = false;             // BUG-154: true while a setWinSize is in-flight (incl. ensureChrome probe up to 500ms); scheduleFit & reentrant maybeFitWindow are dropped, breaking the RO->setSize->RO loop that froze the AI window (black + uncloseable)
    let _resizeEnabled = false;       // BUG-154: false during initial load/paint -> maybeFitWindow is a no-op (no setSize/probe) so the new window's first paint isn't stalled (black screen on WebView2). Armed after first paint (load+2rAF, 1.2s fallback).
    function scheduleFit() { if (_fitRAFPending) return; _fitRAFPending = true; requestAnimationFrame(() => { _fitRAFPending = false; if (_fitting || Date.now() < _fitCooldown) return; maybeFitWindow(); }); }
    let bResizeObs = null;   // A 区+B 区 ResizeObserver→重贴合(捕获异步增高)
    let _fitLogged = 0;      // 诊断：maybeFitWindow 前 N 次显示实测值(定位贴合问题后删)
    // 取当前 Tauri 窗口对象（同 closePop 的取法，集中一处复用）
    function aiWin() {
      try {
        const wm = T && (T.window || (T.webviewWindow || {}));
        const cw = wm.getCurrentWindow ? wm.getCurrentWindow() : (wm.getCurrentWebviewWindow ? wm.getCurrentWebviewWindow() : null);
        return cw || null;
      } catch (_) { return null; }
    }
    // 逻辑尺寸构造器：withGlobalTauri 下挂在全局；位置因版本而异，逐个探测
    function getLogicalSizeCtor() {
      try {
        if (T && T.window && typeof T.window.LogicalSize === "function") return T.window.LogicalSize;
        if (T && T.webviewWindow && typeof T.webviewWindow.LogicalSize === "function") return T.webviewWindow.LogicalSize;
        if (T && T.core && typeof T.core.LogicalSize === "function") return T.core.LogicalSize;
      } catch (e) { swallow("getLogicalSizeCtor#1", e); }
      return null;
    }

    const aiEsc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

    // 把 AI 选区渲成 <mark class="ai-sel"> 进 #editor-hl（复用搜索高亮的对齐机制：同字体/内边距/行高 + 同步滚动）。
    // hl 与 textarea 已逐项对齐且同步滚动 → mark 的 getBoundingClientRect 即真实选区在屏幕上的位置，
    // 选区高亮与浮层定位共用此 rect（之前用独立 #ai-mirror 测量会因换行/滚动条细微差异错位）。
    // buildAiSel 只在开浮层时建一次；滚动时 aiSelRect 仅同步滚动+重测，不重建 innerHTML（大文档不卡）。
    function buildAiSel() {
      if (!cm || !aiDeps.setAiSel) return;
      // 有选区→mark 高亮选区；无选区（插入模式）→widget 在光标处画零宽闪烁竖线（CM Decoration 画在 .cm-content）
      let s, e;
      if (selRange) { s = selRange.start; e = selRange.end; }
      else { s = cursorPos; e = cursorPos; }
      const len = cm.state.doc.length;
      s = Math.max(0, Math.min(s, len)); e = Math.max(0, Math.min(e, len));
      cm.dispatch({ effects: aiDeps.setAiSel.of({ start: s, end: e }) });
    }
    // AI 目标的视口矩形（供 placePop 定位浮层）：CM coordsAtPos 取起止偏移的客户端坐标，零宽(光标)返 2px 宽竖条矩形
    function aiSelRect() {
      if (!cm) return null;
      let s, e;
      if (selRange) { s = selRange.start; e = selRange.end; }
      else { s = cursorPos; e = cursorPos; }
      const len = cm.state.doc.length;
      s = Math.max(0, Math.min(s, len)); e = Math.max(0, Math.min(e, len));
      const c1 = cm.coordsAtPos(s);
      if (!c1) return null;
      if (s === e) return { vLeft: c1.left, vTop: c1.top, width: 2, height: c1.bottom - c1.top };
      const c2 = cm.coordsAtPos(e);
      if (!c2) return { vLeft: c1.left, vTop: c1.top, width: c1.right - c1.left, height: c1.bottom - c1.top };
      return { vLeft: Math.min(c1.left, c2.left), vTop: Math.min(c1.top, c2.top),
        width: Math.max(c1.right, c2.right) - Math.min(c1.left, c2.left),
        height: Math.max(c1.bottom, c2.bottom) - Math.min(c1.top, c2.top) };
    }

    function placePop() {
      const R = aiSelRect();
      if (!R) return null;
      // 浮层 position:fixed → 用视口坐标；按 选区下方/上方/贴底 顺序安置，绝不超出视口
      const vw = window.innerWidth, vh = window.innerHeight;
      const popW = pop.offsetWidth || 360;
      const popH = Math.min(pop.offsetHeight || 160, vh - 16);
      const left = Math.max(8, Math.min(R.vLeft, vw - popW - 8));
      let top;
      if (R.vTop + R.height + 6 + popH <= vh) top = R.vTop + R.height + 6;   // 选区下方放得下
      else if (R.vTop - 6 - popH >= 0) top = R.vTop - 6 - popH;               // 选区上方放得下
      else top = Math.max(8, vh - popH - 8);                                  // 都放不下→贴底
      top = Math.max(8, Math.min(top, vh - popH - 8));                        // 兜底夹在视口内
      pop.style.left = left + "px";
      pop.style.top = top + "px";
      return R;
    }

    const setStatus = (msg) => { const s = $("ai-status"); if (s) s.textContent = msg || ""; };
    // 显式控制底栏按钮显隐（编辑区的 apply/insert 由 renderEditZone 按是否有选区管理）
    function setBar(o) {
      const s = $("ai-send"); if (s) s.hidden = o.send === false;
      // 「关闭」按钮已移除（改用右上角 ×）；discard 参数保留以兼容既有调用，不再生效。
    }
    // 对话区追加一条消息；返回该 DOM（供流式更新）
    function appendChat(role, text, note) {
      const el = document.createElement("div");
      el.className = "ai-msg " + (note ? "ai-msg-note" : (role === "user" ? "ai-msg-user" : "ai-msg-ai"));
      el.textContent = text;
      const c = $("ai-chat");
      c.appendChild(el); c.scrollTop = c.scrollHeight;
      return el;
    }
    // 给一条 AI 对话回复加「→ 用作编辑区内容」按钮：点击把该回复设为 editText（替换编辑区、重算 diff）
    function addEditBtn(el, text) {
      const btn = document.createElement("button");
      btn.className = "ai-to-edit";
      btn.textContent = t("aiToEdit");
      btn.addEventListener("click", () => {
        editHistory.push(editText); editFuture = [];                 // 搬运前状态入回退栈
        editText = text;
        renderEditZone();
        $("ai-edit-zone").hidden = false;
        aiDeps.toast(t("aiMovedToEdit"));
      });
      el.appendChild(btn);
    }
    // 轻量 markdown 渲染：marked → DOMPurify → mermaid（async）→ KaTeX 公式。
    // balanceMathDelims 在渲染前补齐未成对的 $/$$（仅渲染过程，不改源文本/编辑区）。
    // isCurrent 可选：mermaid 异步完成前若已过期（编辑区切了视图）则放弃写入，防竞态。
    function balanceMathDelims(text) {
      if ((text.match(/\$\$/g) || []).length % 2 === 1) text = text + "$$";           // $$ 未成对→补 $$
      if ((text.replace(/\$\$/g, "").match(/\$/g) || []).length % 2 === 1) text = text + "$"; // 单 $ 未成对→补 $
      return text;
    }
    async function renderMdInto(el, text, isCurrent) {
      text = balanceMathDelims(text);
      let html;
      try { html = window.marked ? marked.parse(text) : aiEsc(text); } catch (_) { html = aiEsc(text); }
      if (window.DOMPurify) { try { html = DOMPurify.sanitize(html, {}); } catch (e) { swallow("renderMdInto#1", e); } }
      if (typeof aiDeps.renderMermaidInHtml === "function") { try { html = await aiDeps.renderMermaidInHtml(html); } catch (e) { swallow("renderMdInto#2", e); } }
      if (isCurrent && !isCurrent()) return; // 已过期，放弃写入
      el.innerHTML = html;
      el.classList.add("ai-md");
      if (typeof aiDeps.renderMathAuto === "function") aiDeps.renderMathAuto(el);
    }
    // 编辑区：有选区 或 已有编辑内容 时显示；diff 高亮（与原选区比）；按是否有选区决定 apply/insert
    function renderEditZone() {
      const zone = $("ai-edit-zone"), body = $("ai-edit-body");
      const show = !!selRange || !!editText || cursorMode;
      zone.hidden = false;                      // 标签行常驻：纯提问时也显示(AI 名 + ×)
      zone.classList.toggle("has-edit", show);  // 有编辑内容才显示正文 + 编辑动作按钮
      if (show) {
        if (editViewMode === "render") {
          const g = ++editBodyGen;
          renderMdInto(body, editText, () => g === editBodyGen); // 渲染预览（mermaid 异步，gen 守卫防切视图竞态）
        } else {
          body.classList.remove("ai-md");
          body.innerHTML = (selRange && origSelText) ? renderDiff(aiDiff(origSelText, editText)) : aiEsc(editText); // 源码 + diff
        }
        $("ai-apply").hidden = !selRange;
        $button("ai-insert").hidden = !!selRange;
        $button("ai-insert").disabled = !editText;   // 光标处模式：未生成内容前禁用"在光标处插入"
        const vb = $("ai-edit-view"); if (vb) vb.textContent = (editViewMode === "render") ? t("aiViewSrc") : t("aiViewRender");
      }
      updateUndoRedoBtns();
      layoutEditBody();   // A 区内容驱动高度(到 10 行)
      relayout();         // B 区重排：面板→layoutB(B1+B2)，页内→layoutInput(A 区变→可用 B 变)
    }
    // 编辑区回退/前进：在多轮改写状态间切换
    function updateUndoRedoBtns() {
      const u = $button("ai-edit-undo"), r = $button("ai-edit-redo");
      if (u) u.disabled = editHistory.length === 0;
      if (r) r.disabled = editFuture.length === 0;
    }
    function undoEdit() {
      if (!editHistory.length) return;
      editFuture.push(editText);
      editText = editHistory.pop();
      renderEditZone();
    }
    function redoEdit() {
      if (!editFuture.length) return;
      editHistory.push(editText);
      editText = editFuture.pop();
      renderEditZone();
    }

    // AI 独立窗口：用主窗口传入的选区数据初始化浮层（不读 editor、不画 mark、不 placePop）。
    function applyAiPanelData(data) {
      if (data && typeof data === "object") {
        if (data.start != null && data.end != null && data.start !== data.end) {
          selRange = { start: data.start, end: data.end }; cursorPos = 0;
          origSelText = data.selText || ""; cursorMode = false;
        } else { selRange = null; cursorPos = data.cursorPos || 0; origSelText = ""; cursorMode = true; }
        aiCtxBefore = data.ctxBefore || ""; aiCtxAfter = data.ctxAfter || "";
      }
      messages = []; editText = origSelText; acc = ""; job = null;
      routeMode = "unknown"; curInstruction = ""; curBubble = null;
      editHistory = []; editFuture = []; editViewMode = "diff";
      const inp = $textarea("ai-input"); if (inp) inp.value = "";
      const chat = $("ai-chat"); if (chat) chat.innerHTML = "";
      renderEditZone(); setBar({ send: true }); setStatus("");
      const _an = $("ai-active-name"); if (_an) _an.textContent = currentApiLabel();
      if (inp) inp.focus();
      const _eb = $("ai-edit-body"); if (_eb) { _eb.style.height = ""; _eb.style.maxHeight = ""; } manualEditH = 0;
      relayout();         // B 区重排(面板 B1+B2 / 页内 B2)
    }

    // B2(输入)内容高度测量：1~10 行(BUG-122 上限含 padding；BUG-126 空 textarea 的 scrollHeight 不含
    // 1 行→用 max(1行, scrollHeight) 兜底)。抽出让 layoutInput(页内浮层) 与 layoutB(面板窗口) 复用。
    // 注意：临时 height:auto 测 scrollHeight 后恢复原值，不污染调用方。
    function measureInputContent(inp) {
      const prev = inp.style.height;
      inp.style.height = "auto";
      const scrollH = inp.scrollHeight;
      const cs = getComputedStyle(inp);
      const lineH = parseFloat(cs.lineHeight) || 20;
      const pad = (parseFloat(cs.paddingTop) || 0) + (parseFloat(cs.paddingBottom) || 0);
      const minH = parseFloat(cs.minHeight) || 0;   // CSS min-height(如 calc(1.5em+14px))：空内容时输入框的【实际渲染高】，必须计入——否则 b2c 偏小→阈值偏小→窗口缩过头→dialog 装不下 input-row 被 overflow:hidden 裁成一条缝
      inp.style.height = prev;
      return Math.max(minH, lineH + pad, Math.min(scrollH, lineH * 10 + pad));   // max(CSS 最小高, 1 行, 内容)，上限 10 行
    }
    // B2(输入)高度：内容驱动(页内浮层模式用)。面板窗口改由 layoutB 统一分配 B1+B2。
    function layoutInput() {
      const inp = $textarea("ai-input");
      if (!inp) return;
      inp.style.height = measureInputContent(inp) + "px";
    }

    // A 区(edit-body)高度：内容驱动，到 10 行止，第 11 行出滚动条
    function layoutEditBody() {
      const body = $("ai-edit-body");
      if (!body) return;
      body.style.height = "auto";
      const scrollH = body.scrollHeight;
      const cs = getComputedStyle(body);
      const lineH = parseFloat(cs.lineHeight) || 20;
      const pad = (parseFloat(cs.paddingTop) || 0) + (parseFloat(cs.paddingBottom) || 0);
      body.style.height = Math.max(manualEditH, Math.min(scrollH, lineH * 10 + pad)) + "px";   // max(手动高度, 内容高)，上限 10 行：内容不满手动高度时保留手动，超过则 auto 增高
    }

    // —— A 区内容定高(flex:none,在顶部,label 永不裁)；B 区(dialog) flex:1 吃窗口剩余(拖大窗口 B 长) ——
    //   B 内：chat flex:1(随窗口长/空时缩到 0/超出滚动) + input flex:none(内容 1~10 行)。
    //   layoutB 只设 input 高(chat 走 CSS flex)；maybeFitWindow 把窗口贴合到 A+输入+chat 地板(min{10行,内容})。
    // 循环安全(BUG-130)：A(flex:none)与 input 内容不随窗口变；setSize 引起的 resize 不改它们→RO 不会因自家 setSize 重触发。
    function layoutB() {
      if (!isAiPanelWindow) return;
      const inp = $textarea("ai-input");
      const chat = $("ai-chat");
      if (!inp) return;
      inp.style.height = measureInputContent(inp) + "px";   // B2 输入：内容驱动 1~10 行
      // B1(chat)：无消息时直接 display:none → B1 恒 0，不依赖窗口尺寸量准(根治"B1 初始非 0")；有消息时恢复显示、flex:1 生长
      if (chat) chat.style.display = (chat.children.length > 0) ? "" : "none";
    }

    // 派发：面板→layoutB(设 input 高)，页内→layoutInput(同义，B1 走 CSS)
    function relayout() { if (isAiPanelWindow) layoutB(); else layoutInput(); }

    // 内容事件入口：先按内容定 A/B 高，再让窗口贴合。debounce 150ms 合并连续输入。
    function onBContentChange() {
      relayout();
      if (!isAiPanelWindow) return;
      clearTimeout(bGrowTimer);
      bGrowTimer = setTimeout(maybeFitWindow, 150);
    }
    // 直接【量】内容高：临时让 dialog 按内容定高(flex:none)、chat 按 mode 表现，然后【求和各子元素外高】。
    // 不用 pop.offsetHeight——它在面板布局下被父/flex 撑成窗口高、不返回真实内容高(曾导致 need 恒=窗口高)。
    // offsetHeight 天然含 border+padding，再加 margin；display:none 的子元素计 0。所有边距/按钮高度自动算准。
    // mode: "min"=chat 计 0(B=输入行,窗口最小高/拖拽下限)；"fit"=chat 计 min(内容,10行)(贴合)。
    function measureContentHeight(mode) {
      const dlg = /** @type {HTMLElement|null} */ (pop.querySelector(".ai-dialog"));
      const chat = $("ai-chat");
      const editZone = $("ai-edit-zone");
      const resizer = /** @type {HTMLElement|null} */ (pop.querySelector(".ai-resizer"));
      if (!dlg) return 0;
      const sf = dlg.style.flex, sm = dlg.style.minHeight;
      const cm = chat ? chat.style.maxHeight : "", cd = chat ? chat.style.display : "", cf = chat ? chat.style.flex : "";
      try {
        dlg.style.flex = "none";        // dialog 按内容定高(=chat+status+input-row 自然和)
        dlg.style.minHeight = "0";
        const chatHasContent = !!(chat && chat.children.length > 0);
        if (chat && (mode === "min" || !chatHasContent)) chat.style.display = "none";          // chat 计 0：min 模式 或 空对话
        else if (chat) {
          // 有内容：chat 改 flex:none(内容定高，否则 flex:1 1 0 在内容定高 dialog 里 basis=0 塌成 0→needH 不含 chat→窗口不长)
          chat.style.flex = "none";
          const cs = getComputedStyle(chat); const lh = parseFloat(cs.lineHeight) || 20; const pd = (parseFloat(cs.paddingTop) || 0) + (parseFloat(cs.paddingBottom) || 0);
          chat.style.maxHeight = (lh * 10 + pd) + "px";   // chat 内容定高，上限 10 行(超出滚动)
        }
        void dlg.offsetHeight;          // 触发 reflow，让上面 style 生效后再读
        const outer = (el) => { if (!el) return 0; const cs = getComputedStyle(el); if (cs.display === "none") return 0; return el.offsetHeight + (parseFloat(cs.marginTop) || 0) + (parseFloat(cs.marginBottom) || 0); };
        const popCS = getComputedStyle(pop);
        const popPadV = (parseFloat(popCS.paddingTop) || 0) + (parseFloat(popCS.paddingBottom) || 0);
        const popBdrV = (parseFloat(popCS.borderTopWidth) || 0) + (parseFloat(popCS.borderBottomWidth) || 0);
        return outer(editZone) + outer(resizer) + outer(dlg) + popPadV + popBdrV;
      } finally {
        dlg.style.flex = sf; dlg.style.minHeight = sm;
        if (chat) { chat.style.maxHeight = cm; chat.style.display = cd; chat.style.flex = cf; }
      }
    }
    // 窗口贴合/最小：needH=measureContentHeight("fit")，minWinH=measureContentHeight("min")。
    // userResized(手拖过窗口)后不再自动贴合(但 min 仍更新)；sepDragging(拖分隔条)期间由拖动自己 setSize。
    async function maybeFitWindow(forceShrink) {
      if (!isAiPanelWindow) return;
      if (_fitting) return;           // BUG-154: a setWinSize is in-flight -> drop reentrant fit (self-heals via later RO)
      if (!_resizeEnabled) return;    // BUG-154: skip all setSize/probe until first paint is done (prevents resize-during-load black screen on WebView2)
      const dlg = /** @type {HTMLElement|null} */ (pop.querySelector(".ai-dialog"));
      if (!dlg) return;
      const cw = aiWin();
      // dialog 最小高 = 实测输入行 + dialog 自身边框：拖窗口变小时 dialog 停在此→clientHeight≥输入行→B2 一行不被裁。
      const row = /** @type {HTMLElement|null} */ (dlg.querySelector(".ai-input-row"));
      if (row) { const _db = (parseFloat(getComputedStyle(dlg).borderTopWidth) || 0) + (parseFloat(getComputedStyle(dlg).borderBottomWidth) || 0); dlg.style.minHeight = (row.offsetHeight + _db) + "px"; }
      // (a) 窗口最小高 = A + 输入行 + 边距(chat=0)。不受 userResized 影响——拖窗口下缘向上时 OS 在「A 不变+B 一行」拦截。
      const minWinH = measureContentHeight("min");
      // 窗口最小尺寸：宽度用固定小值(300，允许横向缩窄；勿用当前宽——否则只能拉宽不能缩窄)，高度=needH(动态)。
      if (cw) setWinMinSize(cw, 300, minWinH).catch((e) => swallow("maybeFitWindow#1", e));
      // (b) 自动贴合：撑大始终生效，缩回仅"未手动拖窗口"时(含 init)。
      //   - 撑大(needH>curH)：始终——内容(A/B2/chat)超过窗口就长，即使用户手拖过(B2 增多行也长)。
      //   - 缩回(needH<curH)：仅 init(forceShrink)；此后只 grow 不缩——贴合绝不再把窗口高度吸回 needH，避免跟手动拖拽打架(上下尺寸被锁死/拖拽时尺寸错乱)。
      if (sepDragging) return;                                  // 分隔条拖动期间由其自己 setSize
      const needH = measureContentHeight("fit");
      const curH = window.innerHeight;
      // 诊断拆解：看 need 由什么组成(aH=A区, row=输入行, chatKids=chat子元素数, status=状态行, dlgMin=dialog最小高)
      const _ez = $("ai-edit-zone"), _chat = $("ai-chat"), _st = $("ai-status");
      const aHd = (_ez && _ez.offsetParent !== null) ? _ez.offsetHeight : 0;
      const chatKids = _chat ? _chat.children.length : -1;
      const statusHd = (_st && _st.offsetParent !== null) ? _st.offsetHeight : 0;
      _fitDbg(`need=${needH} min=${minWinH} cur=${curH} aH=${aHd} row=${row ? row.offsetHeight : 0} chatKids=${chatKids} status=${statusHd} dlgMin=${dlg.style.minHeight} uR=${userResized ? 1 : 0}`);
      if (!cw || typeof cw.setSize !== "function") return;
      const grow = needH > curH + 1;
      const shrink = forceShrink && needH < curH - 1;   // 仅 init(forceShrink) 强制缩回(B1=0)；此后绝不自动缩回
      if (!grow && !shrink) return;                             // 已贴合 或 用户手动定了更大尺寸(尊重)
      const newW = Math.round(window.innerWidth);                                            // 宽不变(仅贴合高)
      progResize = true;
      setTimeout(() => { progResize = false; }, 300);            // 300ms 内的 onResized 视为自家 setSize 回声
      _fitting = true;                                            // BUG-154: hold for the whole setWinSize (incl. ensureChrome probe up to 500ms); drop RO echoes / reentry, breaking the loop
      try {
      _fitCooldown = Date.now() + FIT_COOLDOWN_MS;               // BUG-154：冷却闸门——此窗口内 RO 触发的 scheduleFit 直接忽略，堵 RO→setSize→RO 回声循环
      const res = await setWinSize(cw, newW, needH);             // 多路径重试 + 日志(见 setWinSize)，返回结果
      // 验证 setSize 设的是内尺寸还是外尺寸：读 setSize 后的 innerHeight，若 < needH 一截，说明设的是外尺寸(含标题栏)
      const afterInner = window.innerHeight;
      _fitDbg(`need=${Math.round(needH)} after=${Math.round(afterInner)} aH=${Math.round(aHd)} row=${row ? Math.round(row.offsetHeight) : 0} chrome=${winChrome >= 0 ? Math.round(winChrome) : "?"} ${grow ? "grow" : "shrink"} ${res}`);
      } finally {
        _fitting = false;
      }
    }

    function _fitDbg(_msg) { /* no-op */ }

    // setSize 实际调用(3 路径)。h 是【传给 setSize 的目标值】(调用方负责加 offset 补偿)。
    let _setSizeOkLogged = false;
    async function doSetSizeRaw(cw, w, h) {
      const log = typeof console !== "undefined" ? console : null;
      const Ctor = getLogicalSizeCtor();
      if (Ctor) { try { await cw.setSize(new Ctor(w, h)); if (!_setSizeOkLogged && log) { log.info("[AI panel] setSize OK via LogicalSize"); _setSizeOkLogged = true; } return "ok:LogicalSize"; } catch (e) { if (log) log.warn("[AI panel] setSize(LogicalSize) failed:", e); } }
      try { await aiDeps.invoke("plugin:window|set_size", { label: cw.label, value: { Logical: { width: w, height: h } } }); if (!_setSizeOkLogged && log) { log.info("[AI panel] setSize OK via invoke-Logical"); _setSizeOkLogged = true; } return "ok:invoke-Logical"; } catch (e) { if (log) log.warn("[AI panel] invoke set_size(Logical) failed:", e); }
      const dpr = window.devicePixelRatio || 1;
      try { await aiDeps.invoke("plugin:window|set_size", { label: cw.label, value: { Physical: { width: Math.round(w * dpr), height: Math.round(h * dpr) } } }); if (!_setSizeOkLogged && log) { log.info("[AI panel] setSize OK via invoke-Physical"); _setSizeOkLogged = true; } return "ok:invoke-Physical"; } catch (e) { if (log) log.warn("[AI panel] invoke set_size(Physical) failed:", e); }
      return "FAIL";
    }
    // Tauri setSize/setMinSize 实测让 webview 内尺寸 = 目标 − offset(标题栏 ~32px；outerSize/innerSize 都报 webview 测不出)。
    // ensureChrome 用锁探测一次(setSize(当前+80)→等3帧→读 innerHeight→offset)，避免并发探测竞态(曾测成 0 覆盖 32)。
    let winChrome = -1, _chromeP = null;
    function ensureChrome(cw) {
      if (winChrome >= 0) return Promise.resolve();
      if (_chromeP) return _chromeP;
      _chromeP = (async () => {
        const w0 = Math.round(window.innerWidth), h0 = window.innerHeight;
        try {
          await doSetSizeRaw(cw, w0, h0 + 80);                         // 探测：撑大 80
          // BUG-154：3 帧 rAF 加超时兜底——Windows WebView2 渲染卡住时 rAF 可能迟迟不回调，
          // 导致 ensureChrome 永久 pending → setWinSize/maybeFitWindow 整条链卡死。500ms 等不到就用默认 offset。
          await Promise.race([
            new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(r)))),
            new Promise(r => setTimeout(r, 500)),
          ]);
        } catch (e) { swallow("ensureChrome#1", e); }
        const inner1 = window.innerHeight;
        // 探测成功(inner1>h0=撑大生效)用实测 offset；失败/超时(inner1≤h0)→0(不叠加补偿，setWinSize 按逻辑尺寸直设，窗口略偏但不卡死)
        winChrome = (inner1 > h0) ? Math.max(0, (h0 + 80) - inner1) : 0;
        if (typeof console !== "undefined") console.info("[AI panel] setSize/min offset measured =", winChrome, "(probe", h0 + 80, "→ inner", inner1, ")");
      })();
      return _chromeP;
    }
    // setSize 包装：加 offset，让 webview 内尺寸 = h。
    async function setWinSize(cw, w, h) {
      await ensureChrome(cw);
      return await doSetSizeRaw(cw, w, Math.round(h + Math.max(0, winChrome)));
    }
    // setMinSize 包装：同样加 offset(set_min_size 也是外尺寸语义)，让最小内尺寸 = h。
    async function setWinMinSize(cw, w, h) {
      await ensureChrome(cw);
      const off = Math.max(0, winChrome), hh = Math.round(h + off);
      const Ctor = getLogicalSizeCtor();
      if (Ctor && typeof cw.setMinSize === "function") {
        try { await cw.setMinSize(new Ctor(w, hh)); return; } catch (e) { if (typeof console !== "undefined") console.warn("[AI panel] setMinSize failed:", e); }
      }
      try { await aiDeps.invoke("plugin:window|set_min_size", { label: cw.label, value: { Logical: { width: w, height: hh } } }); return; } catch (e) { if (typeof console !== "undefined") console.warn("[AI panel] invoke set_min_size failed:", e); }
    }

    function openPop(rangeOverride) {
      if (aiDeps.curViewMode === "preview") { aiDeps.toast(t("aiPreviewOnly")); return; }
      if (!hasCfg()) { aiDeps.toast(t("aiNotConfigured")); openSettings(); return; }
      // 优先用传入范围（选区工具条点下时的选区）；否则取编辑区当前选区/光标。有选区→改写该选区；无选区→光标处插入。
      const r = (rangeOverride && rangeOverride.start !== rangeOverride.end)
        ? rangeOverride
        : { start: aiDeps.editor.selectionStart, end: aiDeps.editor.selectionEnd };
      if (r.start !== r.end) {
        selRange = { start: r.start, end: r.end }; cursorPos = 0;
        origSelText = aiDeps.editor.value.slice(r.start, r.end);
      } else {
        selRange = null; cursorPos = r.start; origSelText = "";
      }
      // 重置多轮对话状态
      messages = []; editText = origSelText; acc = ""; job = null;
      routeMode = "unknown"; curInstruction = ""; curBubble = null;
      editHistory = []; editFuture = []; editViewMode = "diff";
      pop.hidden = false;
      const inp = $textarea("ai-input"); inp.value = "";
      $("ai-chat").innerHTML = "";
      renderEditZone();
      setBar({ send: true, discard: false });
      setStatus(""); // 不再在头部显示提示；输入框 placeholder 仍由 aiPh 提供
      buildAiSel();
      placePop();
      const _an = $("ai-active-name"); if (_an) _an.textContent = currentApiLabel();
      inp.focus();
    }
    function closePop() {
      if (job && !testing) { aiDeps.invoke("ai_cancel", { jobId: job }).catch((e) => swallow("closePop#3", e)); }
      job = null; acc = ""; selRange = null; curInstruction = ""; curBubble = null; routeMode = "unknown";
      if (isAiPanelWindow) {
        // 独立窗口：× / Esc → 关闭整个 OS 窗口（后端 Destroyed 清理 pending）
        try {
          const wm = T.window || (T.webviewWindow || {});
          const cw = wm.getCurrentWindow ? wm.getCurrentWindow() : (wm.getCurrentWebviewWindow ? wm.getCurrentWebviewWindow() : null);
          if (cw && cw.close) { cw.close(); return; }
        } catch (e) { swallow("closePop#1", e); }
      }
      if (typeof aiDeps.renderEditorHighlight === "function") aiDeps.renderEditorHighlight(); // 清掉 hl 里的 AI 选区 mark（无搜索则置空）
      if (cm && aiDeps.setAiSel) cm.dispatch({ effects: aiDeps.setAiSel.of(null) }); // 清 AI 选区/光标可视化（CM Decoration）
      try { const _c = aiDeps.editor.selectionEnd; aiDeps.editor.setSelectionRange(_c, _c); } catch (e) { swallow("closePop#2", e); } // AI 结束→折叠选区，清除"处理中"高亮
      pop.hidden = true;
    }

    // 主窗口：打开/聚焦 AI 独立窗口（Tauri，单例由后端 open_ai_panel 保证）；浏览器降级走页内 openPop。
    async function openAiPanelWindow(rangeOverride) {
      if (aiDeps.curViewMode === "preview") { aiDeps.toast(t("aiPreviewOnly")); return; }
      if (!hasCfg()) { aiDeps.toast(t("aiNotConfigured")); openSettings(); return; }
      const r = (rangeOverride && rangeOverride.start !== rangeOverride.end)
        ? rangeOverride
        : { start: aiDeps.editor.selectionStart, end: aiDeps.editor.selectionEnd };
      // 设 selRange/cursorPos 并画标记到主窗口 hl——AI 独立窗口打开后编辑器失焦、原生 caret 消失，
      // 用 hl 上的标记(选区高亮 / 光标闪烁竖线)让用户看清 AI 将改写/插入的位置。
      if (r.start !== r.end) { selRange = { start: r.start, end: r.end }; cursorPos = 0; }
      else { selRange = null; cursorPos = r.start; }
      buildAiSel();
      let payload;
      if (r.start !== r.end) {
        const v = aiDeps.editor.value;
        payload = { start: r.start, end: r.end, selText: v.slice(r.start, r.end),
          ctxBefore: v.slice(Math.max(0, r.start - 600), r.start), ctxAfter: v.slice(r.end, r.end + 600) };
      } else { payload = { cursorPos: r.start, ctxBefore: "", ctxAfter: "" }; }
      try { await aiDeps.invoke("open_ai_panel", { payload: JSON.stringify(payload), dark: document.documentElement.classList.contains("dark") }); }
      catch (e) { aiDeps.toast(t("aiErrPrefix") + String(e)); }
    }
    // 统一入口：AI 窗口内 no-op；Tauri 主窗口 → 独立窗口；浏览器/dev → 页内浮层。
    function openAiEntryPoint(rangeOverride) {
      if (isAiPanelWindow) return;
      if (isTauri) openAiPanelWindow(rangeOverride);
      else openPop(rangeOverride);
    }

    async function send() {
      const instruction = $textarea("ai-input").value.trim();
      if (!instruction) return;
      $textarea("ai-input").value = ""; relayout();   // 新一轮：B2 清空→重排(面板 B1+B2 / 页内 B2)
      curInstruction = instruction;
      appendChat("user", instruction);
      onBContentChange();   // 用户消息入对话区→B1c 变→重排+按需撑高
      acc = ""; routeMode = "unknown"; curBubble = null; job = "ai-" + (++jobSeq);
      setBar({ send: false, discard: true });
      setStatus(t("aiThinking"));
      const c = cfg();
      let ctxBefore, ctxAfter;
      if (isAiPanelWindow) { ctxBefore = selRange ? aiCtxBefore : ""; ctxAfter = selRange ? aiCtxAfter : ""; }
      else {
        const v = aiDeps.editor.value;
        ctxBefore = selRange ? v.slice(Math.max(0, selRange.start - 600), selRange.start) : "";
        ctxAfter = selRange ? v.slice(selRange.end, selRange.end + 600) : "";
      }
      try {
        await aiDeps.invoke("ai_rewrite", {
          jobId: job, provider: c.provider, endpoint: c.endpoint, apiKey: c.key, model: c.model, temperature: c.temp,
          selected: editText, instruction, contextBefore: ctxBefore, contextAfter: ctxAfter, history: messages,
        });
      } catch (err) {
        setStatus(t("aiErrPrefix") + String(err));
        setBar({ send: true, discard: true });
      }
    }

    // 词级 diff（Latin 按词、CJK 按字），改写模式用来高亮修改处
    const aiTok = (s) => s.match(/\s+|[A-Za-z0-9]+|[一-鿿　-〿＀-￯]|./gu) || [];
    function aiDiff(a, b) {
      const A = aiTok(a), B = aiTok(b), m = A.length, n = B.length;
      const dp = Array.from({ length: m + 1 }, () => new Int32Array(n + 1));
      for (let i = m - 1; i >= 0; i--)
        for (let j = n - 1; j >= 0; j--)
          dp[i][j] = A[i] === B[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
      const out = [];
      let i = 0, j = 0;
      while (i < m && j < n) {
        if (A[i] === B[j]) { out.push({ t: "eq", v: A[i] }); i++; j++; }
        else if (dp[i + 1][j] >= dp[i][j + 1]) { out.push({ t: "del", v: A[i] }); i++; }
        else { out.push({ t: "ins", v: B[j] }); j++; }
      }
      while (i < m) out.push({ t: "del", v: A[i++] });
      while (j < n) out.push({ t: "ins", v: B[j++] });
      return out;
    }
    function renderDiff(d) {
      let h = "";
      for (const x of d) {
        const v = aiEsc(x.v);
        h += x.t === "ins" ? "<ins>" + v + "</ins>" : x.t === "del" ? "<del>" + v + "</del>" : v;
      }
      return h;
    }

    // 应用到文档：替换原选区（一次 AI 编辑 = 一次 ⌘Z 撤销）
    function applyResult() {
      if (!selRange || !editText) return;
      if (isAiPanelWindow) {
        aiDeps.invoke("apply_ai_edit", { payload: JSON.stringify({ kind: "apply", start: selRange.start, end: selRange.end, newText: editText }) });
        aiDeps.toast(t("aiApplied"));
        editHistory = []; editFuture = []; editText = ""; selRange = null; origSelText = "";
        renderEditZone(); setStatus("");
        return;
      }
      const s = selRange.start, e = selRange.end, text = editText;
      aiDeps.replaceRange(s, e, text);
      aiDeps.editor.focus(); aiDeps.scheduleRender();
      closePop(); aiDeps.toast(t("aiApplied"));
    }
    // 在光标处插入（无选区模式）
    function insertResult() {
      if (!editText) return;
      if (isAiPanelWindow) {
        aiDeps.invoke("apply_ai_edit", { payload: JSON.stringify({ kind: "insert", pos: cursorPos, text: editText }) });
        aiDeps.toast(t("aiApplied"));
        editHistory = []; editFuture = []; editText = ""; renderEditZone(); setStatus("");
        return;
      }
      const p = cursorPos, text = editText;
      aiDeps.replaceRange(p, p, text);
      aiDeps.editor.focus(); aiDeps.scheduleRender();
      closePop(); aiDeps.toast(t("aiApplied"));
    }

    // —— 流式事件（按 job_id 过滤；testing 时只累积 acc 不动浮层 UI）——
    // 路由：累积前 5 字符判断是否 EDIT: 前缀 → edit(进编辑区，实时 diff) 或 chat(进对话区气泡)
    function onToken(ev) {
      const p = ev && ev.payload; if (!p || p.job_id !== job) return;
      acc += p.delta || "";
      if (testing) return;
      if (routeMode === "unknown") {
        if (acc.length < 5 && "EDIT:".startsWith(acc)) return;          // 还可能是 EDIT:，静默缓冲
        routeMode = acc.startsWith("EDIT:") ? "edit" : "chat";
        if (routeMode === "edit") { editHistory.push(editText); editFuture = []; } // 改写前状态入回退栈
      }
      if (routeMode === "edit") {
        editText = acc.slice(5).replace(/^\n/, "");
        renderEditZone();
        setStatus(t("aiThinking"));
      } else {
        if (!curBubble) curBubble = appendChat("assistant", "");
        curBubble.textContent = acc;
        setStatus("");
        scheduleFit();   // 流式输出 B1 逐渐增高→rAF 节流让窗口随之长(到 10 行止，之后 chat 内部滚动)
      }
    }
    async function onDone(ev) {
      const p = ev && ev.payload; if (!p || p.job_id !== job) return;
      if (testing) { testing = false; return; }
      // 入历史（本轮 user + assistant 原文，assistant 含 EDIT: 前缀）
      if (curInstruction) {
        messages.push({ role: "user", content: curInstruction });
        messages.push({ role: "assistant", content: acc });
      }
      if (!acc.trim()) appendChat("assistant", t("aiEmptyResult"), true);
      else if (routeMode === "edit") appendChat("assistant", t("aiEditedNote"), true); // 改写类在对话区记一笔
      else if (routeMode === "chat" && curBubble) { await renderMdInto(curBubble, acc); addEditBtn(curBubble, acc); } // 问答回复渲染 markdown（含 mermaid）+ 可一键搬进编辑区
      curInstruction = ""; curBubble = null;
      setStatus("");
      setBar({ send: true, discard: true });
      onBContentChange();   // 回复完成→B1c 变(含 chat 路由 renderMdInto 渲染)→重排+按需撑高
    }
    function onCancelled(ev) {
      const p = ev && ev.payload; if (!p || p.job_id !== job) return;
      if (testing) { testing = false; return; }
      curInstruction = ""; curBubble = null;
      setStatus(t("aiCancelled"));
      setBar({ send: true, discard: true });
    }
    function onError(ev) {
      const p = ev && ev.payload; if (!p || p.job_id !== job) return;
      if (testing) { testing = false; aiDeps.toast(t("aiTestFail") + (p.message || "")); return; }
      curInstruction = ""; curBubble = null;
      setStatus(t("aiErrPrefix") + (p.message || ""));
      setBar({ send: true, discard: true });
    }

    // —— 设置面板 ——
    function openSettings() {
      migrateIfNeeded();
      const a = loadPresets();
      if (!a.length) { editingId = null; clearForm(); renderPresetList(); }
      else {
        const aid = getActiveId();
        if (!aid || !findPreset(aid)) selectPreset(a[0].id);
        else selectPreset(aid);
      }
      $("ai-settings-mask").hidden = false;
    }
    function closeSettings() { $("ai-settings-mask").hidden = true; }

    // —— 预设列表（多 API 切换，v2.1.0）——
    // md-ai-presets: [{id,name,provider,endpoint,model,temp,key}]；md-ai-active: 当前激活 id。
    // md-ai-* 5 key 仍是“当前在用配置”镜像，cfg()/ai_rewrite 零改动；切换/保存预设时同步镜像。
    const PRESETS_KEY = "md-ai-presets", ACTIVE_KEY = "md-ai-active";
    function pid() { return "p" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }
    function loadPresets() {
      try { const a = JSON.parse(localStorage.getItem(PRESETS_KEY) || "[]"); return Array.isArray(a) ? a : []; }
      catch (_) { return []; }
    }
    function savePresets(a) { localStorage.setItem(PRESETS_KEY, JSON.stringify(a || [])); }
    function getActiveId() { return localStorage.getItem(ACTIVE_KEY) || null; }
    function setActiveId(id) { if (id) localStorage.setItem(ACTIVE_KEY, id); else localStorage.removeItem(ACTIVE_KEY); }
    function findPreset(id) { return id ? loadPresets().find(p => p.id === id) || null : null; }
    function currentApiLabel() { // 浮层头部展示的“当前 API”：优先激活预设名，降级用 model/endpoint
      const p = findPreset(getActiveId());
      if (p && p.name) return p.name;
      const c = cfg();
      return c.model || c.endpoint || "";
    }
    function syncMirror(p) { // 把预设字段写回 md-ai-* 镜像，使 cfg() 立即反映所选 API
      if (!p) return;
      localStorage.setItem("md-ai-provider", p.provider || "openai");
      localStorage.setItem("md-ai-endpoint", (p.endpoint || "").trim());
      localStorage.setItem("md-ai-model", (p.model || "").trim());
      localStorage.setItem("md-ai-temp", String(isNaN(p.temp) ? 0.7 : Math.max(0, Math.min(2, p.temp))));
      localStorage.setItem("md-ai-key", p.key || "");
    }
    // 老用户迁移：首次开设置时若无预设、但有旧 md-ai-endpoint，把当前 cfg() 导为「默认」预设
    function migrateIfNeeded() {
      let presets = loadPresets();
      if (!presets.length) {
        // 新装：默认两个预设（均不含 key，用户自行填入）：OpenAI + deepseek（都用 OpenAI 兼容接口）。
        // ai_rewrite 自动拼 {endpoint}/chat/completions → OpenAI base 含 /v1，deepseek base 用根域。
        const cur = cfg();
        const openai = { id: pid(), name: "OpenAI", provider: "openai",
          endpoint: cur.endpoint || "https://api.openai.com/v1",
          model: cur.model || "gpt-4o-mini", temp: isNaN(cur.temp) ? 0.7 : cur.temp, key: cur.key || "" };
        const deepseek = { id: pid(), name: "deepseek", provider: "openai",
          endpoint: "https://api.deepseek.com", model: "deepseek-v4-flash", temp: 0.7, key: "" };
        savePresets([openai, deepseek]); setActiveId(openai.id);
        syncMirror(openai);
        return;
      }
      // 老用户迁移（幂等——已有对应预设则不动，故每次 openSettings 跑也安全）：
      // ① 只有一个、未填 key、名字仍是「默认」(任一语言翻译) → 视为未改动：改名 OpenAI + 补 deepseek
      // ② 否则（已填 key 或多个预设=已配置过 API）→ 缺 OpenAI 补 OpenAI、缺 deepseek 补 deepseek，不动用户已有
      const DEFAULT_NAMES = new Set(Object.values(I18N).map((l) => l && l.aiPresetDefault).filter(Boolean));
      const p0 = presets[0];
      const onlyDefault = presets.length === 1 && DEFAULT_NAMES.has(p0.name) && !(p0.key && String(p0.key).trim());
      const mkOpenAI = () => ({ id: pid(), name: "OpenAI", provider: "openai", endpoint: "https://api.openai.com/v1", model: "gpt-4o-mini", temp: 0.7, key: "" });
      const mkDeepseek = () => ({ id: pid(), name: "deepseek", provider: "openai", endpoint: "https://api.deepseek.com", model: "deepseek-v4-flash", temp: 0.7, key: "" });
      let changed = false;
      if (onlyDefault) {
        p0.name = "OpenAI"; p0.provider = p0.provider || "openai";
        if (!p0.endpoint) p0.endpoint = "https://api.openai.com/v1";
        if (!p0.model) p0.model = "gpt-4o-mini";
        presets.push(mkDeepseek());
        changed = true;
      } else {
        const hasAI = (name, dom) => presets.some((p) => p.name === name || (p.endpoint || "").includes(dom));
        if (!hasAI("OpenAI", "openai.com")) { presets.push(mkOpenAI()); changed = true; }
        if (!hasAI("deepseek", "deepseek.com")) { presets.push(mkDeepseek()); changed = true; }
      }
      if (changed) savePresets(presets);
    }
    function renderPresetList() {
      const list = $("ai-preset-list"); if (!list) return;
      const a = loadPresets(), aid = getActiveId();
      list.innerHTML = "";
      a.forEach(p => {
        const el = document.createElement("div");
        el.className = "ai-preset-item" + (p.id === aid ? " active" : "");
        el.textContent = p.name || t("aiPresetDefault");
        el.title = p.name || ""; el.dataset.id = p.id;
        list.appendChild(el);
      });
    }
    function fillForm(p) {
      $input("ai-set-name").value = (p && p.name) || "";
      $select("ai-set-provider").value = (p && p.provider) || "openai";
      $input("ai-set-endpoint").value = (p && p.endpoint) || "";
      $input("ai-set-model").value = (p && p.model) || "";
      $input("ai-set-temp").value = (p && p.temp != null) ? p.temp : 0.7;
      $input("ai-set-key").value = (p && p.key) || "";
    }
    function clearForm() { fillForm(null); }
    function selectPreset(id) {            // 选中 = 设为 active + 填表单 + 同步镜像（选哪个用哪个）
      const p = findPreset(id); if (!p) return;
      setActiveId(id); editingId = id; fillForm(p); syncMirror(p); renderPresetList();
    }
    function newPreset() {                 // 新建草稿（不改 active，保存时才生效）
      editingId = null; clearForm();
      const list = $("ai-preset-list");
      if (list) list.querySelectorAll(".ai-preset-item.active").forEach(el => el.classList.remove("active"));
      $input("ai-set-name").focus();
    }
    function commitFormToActive() {        // 保存：写回当前编辑预设（或新建），设为 active 并同步镜像
      const name = $input("ai-set-name").value.trim() || t("aiPresetDefault");
      const provider = $select("ai-set-provider").value;
      const endpoint = $input("ai-set-endpoint").value.trim();
      const model = $input("ai-set-model").value.trim();
      const tp = parseFloat($input("ai-set-temp").value);
      const temp = isNaN(tp) ? 0.7 : Math.max(0, Math.min(2, tp));
      const key = $input("ai-set-key").value;
      const a = loadPresets();
      if (editingId) {
        const p = a.find(x => x.id === editingId);
        if (p) { p.name = name; p.provider = provider; p.endpoint = endpoint; p.model = model; p.temp = temp; p.key = key; }
      } else {
        const p = { id: pid(), name, provider, endpoint, model, temp, key };
        a.push(p); editingId = p.id;
      }
      savePresets(a); setActiveId(editingId);
      syncMirror({ provider, endpoint, model, temp, key });
    }
    function deletePreset() {
      const a = loadPresets();
      const id = editingId || getActiveId();
      if (!id) return;
      const idx = a.findIndex(x => x.id === id);
      if (idx < 0) return;
      a.splice(idx, 1); savePresets(a);
      if (a.length) selectPreset(a[Math.min(idx, a.length - 1)].id); // 切到相邻项（同步 active+镜像+表单+列表）
      else { setActiveId(null); editingId = null; clearForm(); renderPresetList(); }
    }

    function saveSettings() {
      commitFormToActive();
      renderPresetList();
      closeSettings();
      aiDeps.toast(t("saved"));
    }
    async function testConn() {
      const endpoint = $input("ai-set-endpoint").value.trim();
      const model = $input("ai-set-model").value.trim();
      const key = $input("ai-set-key").value;
      const provider = $select("ai-set-provider").value;
      if (!endpoint || !model || !key) { aiDeps.toast(t("aiTestFillFirst")); return; }
      const tb = $button("ai-test-btn");
      tb.disabled = true; tb.textContent = t("aiTesting");
      testing = true; acc = ""; job = "ai-test-" + (++jobSeq);
      try {
        await aiDeps.invoke("ai_rewrite", {
          jobId: job, provider, history: [], endpoint, apiKey: key, model, temperature: 0,
          selected: "hello", instruction: "Reply with exactly: ok", contextBefore: "", contextAfter: "",
        });
        aiDeps.toast(acc.trim() ? t("aiTestOk") : t("aiTestEmpty"));
      } catch (err) {
        aiDeps.toast(t("aiTestFail") + String(err));
      } finally {
        testing = false; job = null; acc = "";
        tb.disabled = false; tb.textContent = t("aiTest");
      }
    }

    // —— 绑定（DOM 已就绪：本脚本在 body 末尾内联执行）——
    const rb = document.querySelector('[data-act="ai-rewrite"]');
    if (rb) rb.addEventListener("click", () => openAiEntryPoint());
    $("ai-pop-close").addEventListener("click", closePop); // 右上角 × 关闭（底部「关闭」已移除）
    $("ai-send").addEventListener("click", send);
    $("ai-apply").addEventListener("click", applyResult);
    $button("ai-insert").addEventListener("click", insertResult);
    $button("ai-edit-undo").addEventListener("click", undoEdit);
    $button("ai-edit-redo").addEventListener("click", redoEdit);
    $("ai-edit-view").addEventListener("click", () => { editViewMode = (editViewMode === "render") ? "diff" : "render"; renderEditZone(); });
    // 「关闭」按钮已移除；关闭走右上角 × 或 Esc。
    // 浮层可拖动：原顶部头部行已移除，改按住「编辑区标签条」拖动定位（点其上按钮不触发拖动），并夹在视口内
    const popHead = /** @type {HTMLElement|null} */ (pop.querySelector("#ai-edit-zone .ai-zone-label"));
    if (popHead) {
      popHead.style.cursor = "move";
      let dragging = false, ox = 0, oy = 0;
      popHead.addEventListener("mousedown", (e) => {
        if (/** @type {Element} */ (e.target).closest("button")) return;          // 标签上的按钮（回退/前进/渲染/应用/插入）不触发拖动
        if (isAiPanelWindow) {
          // 独立窗口：拖动整个 OS 窗口（startDragging，权限 core:window:allow-start-dragging 已在）
          try {
            const wm = T.window || (T.webviewWindow || {});
            const cw = wm.getCurrentWindow ? wm.getCurrentWindow() : (wm.getCurrentWebviewWindow ? wm.getCurrentWebviewWindow() : null);
            if (cw && cw.startDragging) { e.preventDefault(); cw.startDragging(); }
          } catch (e) { swallow("AiModule#1", e); }
          return;
        }
        dragging = true;
        const pr = pop.getBoundingClientRect();
        ox = e.clientX - pr.left; oy = e.clientY - pr.top;
        e.preventDefault();
      });
      document.addEventListener("mousemove", (e) => {
        if (!dragging) return;
        const vw = window.innerWidth, vh = window.innerHeight;
        const nl = Math.max(0, Math.min(e.clientX - ox, vw - 40));   // 至少留 40px 可见
        const nt = Math.max(0, Math.min(e.clientY - oy, vh - 40));
        pop.style.left = nl + "px";
        pop.style.top = nt + "px";
      });
      document.addEventListener("mouseup", () => { dragging = false; });
    }

    $("ai-settings-cancel").addEventListener("click", closeSettings);
    $("ai-settings-save").addEventListener("click", saveSettings);
    $("ai-preset-new").addEventListener("click", newPreset);
    $("ai-preset-list").addEventListener("click", (e) => {
      const it = /** @type {HTMLElement|null} */ (/** @type {Element} */ (e.target).closest(".ai-preset-item"));
      if (it) selectPreset(it.dataset.id);
    });
    // 删除：二次确认（首次点击变红“确认删除?”，3s 内再点才真删）——避免原生 confirm()（BUG-006）
    $("ai-preset-delete").addEventListener("click", () => {
      const btn = $("ai-preset-delete");
      if (!btn.classList.contains("confirming")) {
        btn.classList.add("confirming"); btn.textContent = t("aiPresetConfirmDelete");
        clearTimeout(deleteConfirmTimer);
        deleteConfirmTimer = setTimeout(() => { btn.classList.remove("confirming"); btn.textContent = t("aiPresetDelete"); }, 3000);
      } else {
        clearTimeout(deleteConfirmTimer);
        btn.classList.remove("confirming"); btn.textContent = t("aiPresetDelete");
        deletePreset();
      }
    });
    $button("ai-test-btn").addEventListener("click", testConn);
    $("ai-settings-mask").addEventListener("click", (e) => { if (e.target === $("ai-settings-mask")) closeSettings(); });
    // 指令框：Enter 发送 / Esc 关闭
    $textarea("ai-input").addEventListener("keydown", (e) => {
      if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); }
      else if (e.key === "Escape") { e.preventDefault(); closePop(); }
    });
    // 输入框随内容变化：页内模式仅 B2 内容驱动增高；面板模式走 onBContentChange(layoutB 重分配 B1+B2 + 按需撑高窗口)
    $textarea("ai-input").addEventListener("input", () => { onBContentChange(); });
    // 面板模式 B1/B2 由 layoutB(ResizeObserver 驱动)分配；页内模式仍走纯 CSS flex。均不在 resize 回调里 setSize(BUG-130)
    // 点对话框(chat/状态/输入行)任意位置 → 聚焦输入框并把光标置末尾，不必精确点到 textarea 本身；
    // 不阻止默认行为，保留对 AI 回复文字的正常选中复制。
    const dlg = /** @type {HTMLElement|null} */ (pop.querySelector(".ai-dialog"));
    if (dlg) dlg.addEventListener("mousedown", (e) => {
      const tg = /** @type {Element} */ (e.target);
      if (tg.id === "ai-input" || tg.closest("#ai-send")) return; // 点输入框/发送按钮自身不重复处理
      const inp = $textarea("ai-input");
      // preventDefault 必需：WebKit 点 div(chat) 时 mousedown 默认会把焦点转到 body，覆盖 inp.focus()。
      // 代价是 chat 内文字无法用鼠标选中（点击只为聚焦输入框）；如需复制可改用键盘或后续加精细判断。
      if (inp) { e.preventDefault(); inp.focus(); const v = inp.value || ""; inp.setSelectionRange(v.length, v.length); }
    });
    // 编辑器：Cmd/Ctrl+I 开关浮层；Esc 关闭
    aiDeps.editor.addEventListener("keydown", (e) => {
      const mod = e.metaKey || e.ctrlKey;
      if (mod && e.key.toLowerCase() === "j") { e.preventDefault(); openAiEntryPoint(); }
      else if (e.key === "Escape" && !pop.hidden) { e.preventDefault(); closePop(); }
    });
    // 选区工具条：用鼠标选中编辑区文字后浮现在选区上方，点一下打开 AI 浮层。
    // 以前是"有选区时右键 → 只弹一个『AI 辅助』迷你菜单"：为此屏蔽了系统右键菜单，而右键正是大家拷贝、粘贴、
    // 查询、翻译最常用的入口（用户反馈）。网页引擎不开放"往系统右键菜单里加条目"的接口（随包的 wry 0.55 /
    // tauri 2.11 在 macOS、Linux 都没有，Windows 只有开关），所以右键完全还给系统，AI 入口改到这里：选中即现。
    const selBar = $("ai-selbar");
    let selGesture = false;                         // 这一次按下发生在编辑区里：松开时才考虑显示工具条
    const hideSelBar = () => { selBar.hidden = true; };
    const selMain = () => { const v = aiDeps.cm; return v && v.state ? v.state.selection.main : null; };
    /** 把工具条摆在选区【离鼠标最近的那一端】的上方（反向拖选时鼠标停在选区起点）；上方放不下就放到下方 */
    const placeSelBar = (mx, my) => {
      const main = selMain();
      if (!main || main.from === main.to) return false;        // 纯点击：选区已被折叠，不显示
      const v = aiDeps.cm;
      const a = v.coordsAtPos(main.from), b = v.coordsAtPos(main.to);
      const dist = (p) => (p && isFinite(p.left) && isFinite(p.top)) ? Math.abs(p.left - mx) + Math.abs(p.top - my) : Infinity;
      const pt = dist(a) <= dist(b) ? (a || b) : (b || a);      // 屏外位置 coordsAtPos 可能给 null
      const anchor = pt || { left: mx, top: my - (v.defaultLineHeight || 24), bottom: my };
      selBar.hidden = false;                                     // 先显示才能量尺寸
      const bw = selBar.offsetWidth, bh = selBar.offsetHeight;
      const left = Math.max(8, Math.min(window.innerWidth - bw - 8, anchor.left - bw / 2));
      let top = anchor.top - bh - 8;
      if (top < 4) top = (anchor.bottom || anchor.top + 24) + 8; // 选区贴着窗口顶、上方放不下 → 放到选区下方
      selBar.style.left = left + "px"; selBar.style.top = top + "px";
      return true;
    };
    // 滚动编辑区（含拖滚动条）只收起工具条，【不关浮层】——浮层 position:fixed 保持在原位、可拖动。
    // （此前 mousedown→closePop 会因拖滚动条误关浮层。）
    aiDeps.editor.addEventListener("scroll", hideSelBar);       // 工具条的位置依赖选区坐标
    aiDeps.editor.addEventListener("mousedown", (e) => { if (e.button === 0) selGesture = true; });
    // 松开可能落在编辑区外（拖选拖出边界），所以挂在 document 上
    document.addEventListener("mouseup", (e) => {
      if (!selGesture) return;
      selGesture = false;
      if (e.button !== 0 || isAiPanelWindow) return;
      // 推迟到本次 mouseup 的全部处理器跑完之后：在已有选区【内部】按下再拖时，CodeMirror 要到它自己的
      // mouseup 处理器里才把选区改成新范围（本监听器挂得比它早，同步读到的还是折叠的旧光标）。
      const mx = e.clientX, my = e.clientY;
      setTimeout(() => { try { placeSelBar(mx, my); } catch (err) { swallow("AiModule#selbar", err); } }, 0);
    });
    // —— 收起：点别处、输入 / 快捷键、Esc、窗口失焦、选区被别的操作清掉或改变 ——
    document.addEventListener("mousedown", (e) => { if (!selBar.hidden && !selBar.contains(/** @type {Node} */ (e.target))) hideSelBar(); });
    aiDeps.editor.addEventListener("keydown", hideSelBar);
    document.addEventListener("keydown", (e) => { if (e.key === "Escape") hideSelBar(); });
    window.addEventListener("blur", () => { selGesture = false; hideSelBar(); });
    document.addEventListener("selectionchange", () => {         // 切标签、程序定位、点预览定位等都会改选区
      if (!selBar.hidden) { const main = selMain(); if (!main || main.from === main.to) hideSelBar(); }
    });
    // 点工具条：mousedown 不抢焦点（保住编辑区里的选区），click 时选区仍然完整
    const selBtn = $("ai-selbar-ai");
    selBtn.addEventListener("mousedown", (e) => { e.preventDefault(); e.stopPropagation(); });
    selBtn.addEventListener("click", () => {
      hideSelBar();
      const s = aiDeps.editor.selectionStart, en = aiDeps.editor.selectionEnd;
      openAiEntryPoint(s !== en ? { start: s, end: en } : undefined);
    });
    // Esc 关闭设置面板
    document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !$("ai-settings-mask").hidden) closeSettings(); });

    // Tauri 事件：流式 token / 结束 / 取消 / 出错
    if (T && T.event && T.event.listen) {
      T.event.listen("ai-token", onToken);
      T.event.listen("ai-done", onDone);
      T.event.listen("ai-cancelled", onCancelled);
      T.event.listen("ai-error", onError);
      // 原生菜单「AI 设置」→ 打开设置面板（handleMenu 不识别此 id，由本模块自行处理）
      T.event.listen("menu-action", (e) => { if (String(e && e.payload) === "ai-settings") openSettings(); });
      // 主窗口模式：接收 AI 独立窗口点"应用/插入"的请求，写回 editor（复用 applyResult/insertResult 的 editor 操作）
      if (!isAiPanelWindow) {
        // AI 辅助窗口关闭 → 清掉 hl 上的选区/光标标记(防残留)
        T.event.listen("ai-panel-closed", () => {
          if (typeof aiDeps.renderEditorHighlight === "function") aiDeps.renderEditorHighlight();
          if (cm && aiDeps.setAiSel) cm.dispatch({ effects: aiDeps.setAiSel.of(null) }); // 清 AI 选区/光标可视化（CM Decoration）
        });
        T.event.listen("apply-ai-edit", (e) => {
          let d = null; try { d = JSON.parse(String(e && e.payload)); } catch (e) { swallow("AiModule#2", e); }
          if (!d || typeof d !== "object") return;
          if (d.kind === "apply" && typeof d.start === "number" && typeof d.end === "number") {
            const s = d.start, en = d.end, text = String(d.newText != null ? d.newText : "");
            aiDeps.replaceRange(s, en, text);
            aiDeps.editor.focus(); aiDeps.scheduleRender();
            aiDeps.toast(t("aiApplied"));
          } else if (d.kind === "insert" && typeof d.pos === "number") {
            const p = d.pos, text = String(d.text != null ? d.text : "");
            aiDeps.replaceRange(p, p, text);
            aiDeps.editor.focus(); aiDeps.scheduleRender();
            aiDeps.toast(t("aiApplied"));
          }
        });
      }
      // AI 独立窗口模式：启动时取选区数据初始化浮层 + 监听主窗口推来的新选区（单例聚焦时更新）
      if (isAiPanelWindow) {
        // #ai-pop 原嵌套在 .main>.editor-area 内，html.ai-panel-win 隐藏 .main 会连它一起 display:none
        // （position:fixed 能逃逸 overflow 裁剪，但逃不掉祖先 display:none）→ 故先 reparent 到 body。
        if (pop.parentElement && pop.parentElement !== document.body) document.body.appendChild(pop);
        // 编辑区↔对话区分隔条：拖动直接改 .ai-edit-body 的 max-height（编辑区可见高度），
        // 内容超出则内部滚动；.ai-dialog(flex:1) 自动吃剩余 → 两区同时变化
        const editZone = $("ai-edit-zone");
        if (editZone) {
          const resizer = document.createElement("div");
          resizer.className = "ai-resizer";
          editZone.after(resizer);
          const rzBody = () => /** @type {HTMLElement|null} */ (editZone.querySelector(".ai-edit-body"));
          let rz = false, sy = 0, sh = 0, startWinH = 0, startEZ = 0;
          resizer.addEventListener("mousedown", (e) => {
            rz = true; sy = e.clientY; const b = rzBody(); sh = b ? b.offsetHeight : 100; startWinH = window.innerHeight; startEZ = editZone ? editZone.offsetHeight : 0; sepDragging = true; e.preventDefault();
          });
          document.addEventListener("mousemove", (e) => {
            if (!rz) return; const b = rzBody(); const delta = e.clientY - sy;
            // 改 body 固定 height（非 max-height，内容不足也能拉高 A）
            if (b) { const h = Math.max(0, sh + delta); b.style.height = h + "px"; b.style.maxHeight = "none"; manualEditH = h; }
            // 窗口跟 A 的【实际】缩放量(读 editZone.offsetHeight，受 edit-body min-height 钳位)，非原始 delta：
            //   否则 A 缩到 min 后窗口仍按 delta 继续缩 → 窗口比 A+B 还小 → B 被下缘遮盖/弹窗消失。
            //   window = startWinH + (newA - startEZ) → dialog = startDialog(恒定) → B 不变。
            const cw = aiWin();
            if (cw && typeof cw.setSize === "function") {
              const newA = editZone ? editZone.offsetHeight : 0;
              progResize = true;
              setWinSize(cw, Math.round(window.innerWidth), Math.round(startWinH + (newA - startEZ))).catch((e) => swallow("AiModule#7", e));
              clearTimeout(sepProgTimer); sepProgTimer = setTimeout(() => { progResize = false; }, 300);
            }
          });
          // 松开分隔条：A 区高度已定 → 更新窗口 min(=新 A+B2 一行) + 贴合
          document.addEventListener("mouseup", () => { if (rz) { rz = false; sepDragging = false; maybeFitWindow(); } });
        }
        document.documentElement.classList.add("ai-panel-win");
        pop.hidden = false;
        // A 区(flex:none)内容会异步增高(diff/mermaid)——初始 maybeFitWindow 可能测偏小。用 RO 监听 A 区，增高时重贴合。
        // 监听 A 区 + 输入行 + 状态行(均为 flex:none/与窗口解耦)，内容/按钮渲染增高时重贴合。
        // 关键(BUG-130)：【绝不监听 dialog】——dialog 现为 flex:1 随窗口变，监听它会在每次 setSize 后重触发→反馈循环。
        if (typeof ResizeObserver !== "undefined") {
          // 用模块级 scheduleFit(rAF 节流)：A 区异步长高/流式 B1 增高时窗口紧跟。
          bResizeObs = new ResizeObserver(scheduleFit);
          const _ez = $("ai-edit-zone"); if (_ez) bResizeObs.observe(_ez);
          const _row = pop.querySelector(".ai-input-row"); if (_row) bResizeObs.observe(_row);   // 发送按钮渲染/输入行高变→重贴合
          const _st = $("ai-status"); if (_st) bResizeObs.observe(_st);                          // 状态行显隐→重贴合
        }
        // 用户手拖 OS 窗口 → 永久关自动贴合。fitArmed 保护期(挂后 1s)：arm 前的 resize(OS 居中/DPI/布局沉淀)不算用户拖动。
        const cw0 = aiWin();
        if (cw0 && typeof cw0.onResized === "function") {
          try { cw0.onResized(() => { if (fitArmed && !progResize) userResized = true; }); } catch (e) { swallow("AiModule#3", e); }
        }
        // BUG-154: arm window resizing only AFTER first paint (load + 2 rAF; 1.2s fallback).
        //   During the new AI window's initial load of the 6.48MB page, any setSize (incl. the ensureChrome
        //   probe) can stall first paint on WebView2 -> black window. So maybeFitWindow stays a no-op until armed.
        const _enableResize = () => { if (fitArmed) return; requestAnimationFrame(() => requestAnimationFrame(() => { fitArmed = true; _resizeEnabled = true; })); };
        if (document.readyState === "complete") _enableResize(); else window.addEventListener("load", _enableResize, { once: true });
        setTimeout(_enableResize, 1200);   // fallback: arm + initial fit at 1.2s (also ends the userResized protection period)
        // 右键菜单：设为主/取消主 AI 窗口(主窗口跟随新选区替换上下文；非主窗口独立保内容、Ctrl+J 弹新窗)
        pop.addEventListener("contextmenu", (e) => {
          e.preventDefault();
          if (typeof console !== "undefined") console.info("[AI panel] contextmenu fired at", e.clientX, e.clientY);
          const old = document.getElementById("__aiCtx"); if (old) old.remove();
          // 先弹菜单(不等 invoke)，再异步查状态更新文字
          const m = document.createElement("div"); m.id = "__aiCtx";
          m.style.cssText = "position:fixed;z-index:99999;background:var(--bg-alt);border:1px solid var(--border);border-radius:6px;padding:4px 0;box-shadow:0 4px 12px rgba(0,0,0,.2);font:13px system-ui;min-width:170px;";
          m.style.left = e.clientX + "px"; m.style.top = e.clientY + "px";
          const item = document.createElement("div");
          item.textContent = "设为主AI窗口";
          item.style.cssText = "padding:7px 16px;cursor:pointer;color:var(--fg);";
          item.addEventListener("mouseenter", () => { item.style.background = "var(--bg)"; });
          item.addEventListener("mouseleave", () => { item.style.background = "transparent"; });
          let curMain = false;
          item.addEventListener("click", async () => { m.remove(); await aiDeps.invoke("set_ai_panel_main", { label: aiDeps.winLabel, isMain: !curMain }); });
          m.appendChild(item); document.body.appendChild(m);
          // 异步查状态更新文字(invoke 失败则保持默认"设为")
          aiDeps.invoke("is_ai_panel_main", { label: aiDeps.winLabel }).then((isMain) => { curMain = !!isMain; item.textContent = curMain ? "✓ 主AI窗口（点击取消）" : "设为主AI窗口"; }).catch((e) => { if (typeof console !== "undefined") console.warn("[AI panel] is_ai_panel_main failed:", e); });
          // 点击外部关闭
          setTimeout(() => { const c = (ev) => { if (!m.contains(ev.target)) { m.remove(); document.removeEventListener("mousedown", c); } }; document.addEventListener("mousedown", c); }, 0);
        });
        (async () => {
          let data = null;
          try { const raw = await aiDeps.invoke("take_ai_panel_content"); data = raw ? JSON.parse(raw) : null; } catch (e) { swallow("AiModule#4", e); }
          if (data) { applyAiPanelData(data); }
          else { renderEditZone(); setBar({ send: true }); setStatus(""); const inp = $textarea("ai-input"); if (inp) inp.focus(); }
          relayout();
          // 初始贴合延后到 _resizeEnabled 闸门就绪且 A 区渲染完成：空对话(B1=0)时窗口贴合到 A+B2，
          // 避免提前用「空 A」贴合缩成仅 B2 的缝，也避免加固定高度下限造成 B 区顶部大片空白。
          const _fitInit = () => { if (!_resizeEnabled) { setTimeout(_fitInit, 60); return; } _fitCooldown = 0; maybeFitWindow(true); };
          requestAnimationFrame(_fitInit);
          try { await aiDeps.invoke("ai_panel_loaded"); } catch (e) { swallow("AiModule#5", e); }
        })();
        T.event.listen("ai-panel-payload", (e) => {
          try { applyAiPanelData(JSON.parse(String(e && e.payload))); } catch (e) { swallow("AiModule#6", e); }
        });
      }
    }
  })();
}
