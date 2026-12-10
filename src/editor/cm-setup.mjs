// SPDX-License-Identifier: Apache-2.0
//
// CodeMirror 编辑器装配
//
// 从 src/app.js 抽出的模块（改造路线 reports/06 阶段 1.5）。整段声明搬进工厂函数，对外用到的函数由工厂 return。
// 依赖全部显式列出，并一律经 deps.x 惰性访问（不在创建时求值）：可变状态不会在创建时被固化，
// 也不依赖各段的抽取顺序。
import { swallow } from "../ui/swallow.mjs";

export function createCodeMirrorEditor(deps) {
  // ---- CodeMirror 6 编辑器 ----
  // 创建 CM：把 <textarea id=editor> 换成 <div id=editor> 挂入 CM；inline 覆盖 #editor 的 textarea 专属
  // CSS（padding/overflow），由 CM 的 .cm-scroller/.cm-content 自管布局，外观与 textarea 一致。
  function createCMEditor(host) {
    const div = document.createElement("div");
    div.id = "editor";                      // 复用 #editor 的 flex:1/width:100%/background 等布局 CSS
    div.setAttribute("spellcheck", "false");
    div.style.padding = "0";                // 覆盖 #editor{padding:20px 24px}（CM .cm-content 自带 padding）
    div.style.overflow = "visible";         // 覆盖 #editor{overflow-y:auto}（CM .cm-scroller 自管滚动）
    div.style.resize = "none";
    host.replaceWith(div);
    const theme = CM.EditorView.theme({
      "&": { height: "100%", backgroundColor: "transparent" },
      "&.cm-focused": { outline: "none" },
      ".cm-scroller": { fontFamily: "var(--mono)", fontSize: "14px", lineHeight: "1.7", overflowY: "auto", scrollbarGutter: "stable" },
      ".cm-content": { padding: "20px 24px", color: "var(--fg)", caretColor: "var(--fg)", tabSize: "2" },
      // CM6 drawSelection 把光标画成 .cm-cursor 元素，颜色取 border-left-color（CM 默认硬编码 black，
      // 不响应 caret-color）。项目深色模式靠 html.dark 切 CSS 变量、未启用 CM &dark theme，
      // 故深色下黑光标在 #0d1117 深底不可见。强制 border-left-color 跟 --fg（浅色模式深 / 深色模式浅）。
      "& .cm-cursor, & .cm-dropCursor": { borderLeftColor: "var(--fg)" },
      // 选区底色 .cm-selectionBackground 不在此 theme 里设：CM6 drawSelection() 自带的选区主题优先级
      // 压过普通 EditorView.theme（不同于 base theme 里的 .cm-cursor，BUG-153 能赢是因为它在 base theme），
      // theme 里设了也会输给它 → 深色下仍白茫茫。故改在 app-shell.html 用
      // .cm-selectionBackground{background:var(--sel-bg)!important} 强制覆盖（详见 BUG-160）。
      ".cm-gutters": { display: "none" },
    });
    const view = new CM.EditorView({
      state: CM.EditorState.create({
        doc: "",
        extensions: [
          CM.EditorView.lineWrapping,       // 软折行（关键：匹配预览 pre-wrap，否则折行不一致、同步失准）
          CM.EditorState.allowMultipleSelections.of(true), // 列选择需多选区（默认 false 会把多 range 折成主选区）
          CM.history(),                     // undo/redo（Phase 3 完整接入；先开以免 undo 失灵）
          CM.drawSelection(),
          theme,
          deps.searchMarkField,                  // 搜索高亮（Phase 3.2：StateField→Decoration.mark，画在 CM 内容里）
          deps.aiSelField,                       // AI 选区/光标可视化（mark 高亮 / widget 闪烁竖线）
          CM.EditorView.updateListener.of((vu) => { if (vu.docChanged) for (const fn of deps.editorInputListeners) { try { fn({ type: "input" }); } catch (e) { swallow("toplevel#1", e); } } }),
          // BUG-166r：mouseSelectionStyle 保险丝——根治"拖滚动条期间/之后巨大选区"。
          // 机制（六路 subagent 交叉定位）：抓细窄滚动条时 mousedown 偏进内容区 2-3px → CM
          // MouseSelection 建立；移向滚动条途中最后一次 mousemove 落入视口边缘 6px 区 →
          // setScrollSpeed 启动 50ms 自动滚动循环；WebKit 拖原生滚动条不再派发 mousemove →
          // 循环带着旧速度失控滚（"拖动期间持续跳变"），且每次 scroll() 用陈旧坐标
          // select(lastEvent) → 选区随视口漂移；点击滚动条还 blur contentDOM（WebKit Bug
          // 16809）→ drawSelection 隐藏 → 松手显形巨大选区。
          // 保险丝在【选区计算层】接管：手势期间视口被搬 >3 行 且 锚→映射位跨度 >3 视口
          // 字符数 → 返回折叠 cursor(锚)，三个 select 调用点（move/up/scroll 循环）全部覆盖。
          CM.EditorView.mouseSelectionStyle.of((view, event) => {
            // 只管普通左键拖选。返回 null = 交给 CodeMirror 内置的 basicMouseSelection（下面的多击选择就走这条路）。
            // 多击（双击选词、三击选行、双击后拖动按词扩选）必须让出去：这里的 get 只按"锚→当前位"算 range，
            // 多击时锚与当前位都在点击处，结果是一个折叠光标——BUG-193：v2.4.1 加保险丝起，编辑区里
            // 双击选不中词、三击选不中行。保险丝防的是"拖动途中视口被搬走、锚与当前位跨出几个视口"，
            // 多击手势的锚就在点击处，不在这个风险里。
            if (event.button !== 0 || event.shiftKey || event.altKey || event.ctrlKey || event.metaKey || event.detail >= 2) return null;
            const sd = view.scrollDOM;
            const downTop = sd.scrollTop;
            const lh = view.defaultLineHeight || 24;
            // BUG-166u：锚点用 posAndSideAtCoords 取【按下位精确偏移】（行首锚会与行内点击位
            // 比较出半行假选区）；stale tile 时回退 elementFromPoint 直读行内插值
            let anchor = null;
            const readAnchor = () => {
              try {
                const p = view.posAndSideAtCoords({ x: event.clientX, y: event.clientY }, false);
                if (p && p.pos != null) return p.pos;
              } catch (e) { swallow("toplevel#2", e); }
              const el = document.elementFromPoint(event.clientX, event.clientY);
              const lineEl = el && el.closest ? el.closest(".cm-line") : null;
              if (lineEl && view.posAtDOM) {
                try {
                  const linePos = view.posAtDOM(lineEl, 0);
                  const line = view.state.doc.lineAt(linePos);
                  const lr = lineEl.getBoundingClientRect();
                  const frac = lr.height > 0 ? Math.max(0, Math.min(1, (event.clientY - lr.top) / lr.height)) : 0;
                  return Math.round(line.from + frac * (line.to - line.from));
                } catch (_) { return null; }
              }
              return null;
            };
            anchor = readAnchor();
            return {
              update(u) { if (u.docChanged && anchor != null) anchor = u.changes.mapPos(anchor); },
              get(cur, extend, multiple) {
                // 保险丝 1：手势期间视口被程序/失控滚动搬动超过 3 行 → 拖选语义已失真
                const moved = Math.abs(sd.scrollTop - downTop) > lh * 3;
                // 保险丝 2：锚→当前映射位跨度超过 3 视口对应字符量（正常拖选单屏内）
                let curPos = null;
                try { curPos = view.posAtCoords({ x: cur.clientX, y: cur.clientY }); } catch (e) { swallow("toplevel#3", e); }
                if (anchor == null) anchor = readAnchor() ?? 0;
                const span = curPos == null ? Infinity : Math.abs(curPos - anchor);
                const vpChars = Math.max(2000, (view.viewport.to - view.viewport.from) * 3);
                if ((moved && span > vpChars) || span > vpChars * 4) {
                  return CM.EditorSelection.create([CM.EditorSelection.cursor(Math.round(anchor))], 0);
                }
                // 默认拖选行为：等价复刻 basicMouseSelection.get（未导出，内联；
                // extend/multiple 透传，普通拖选 range(anchor→cur)）
                const st = view.posAndSideAtCoords({ x: cur.clientX, y: cur.clientY }, false);
                let range;
                if (anchor !== st.pos && !extend) {
                  range = CM.EditorSelection.range(Math.min(anchor, st.pos), Math.max(anchor, st.pos));
                } else {
                  range = CM.EditorSelection.cursor(st.pos, st.assoc);
                }
                if (extend) {
                  const main = view.state.selection.main;
                  return CM.EditorSelection.create([main.extend(range.from, range.to)], 0);
                }
                if (multiple) return view.state.selection.addRange(range);
                return CM.EditorSelection.create([range], 0);
              },
            };
          }),
        ],
      }),
      parent: div,
    });
    // BUG-165：长文档点编辑区选中超大段/光标跳远处。触发链：macOS overlay 滚动条浮在文本上，
    // 滑块拖动的 mousedown 落在内容上被 CM 记为选区锚点；且大文档(>200KB)拖动后 recenter/
    // 同步链仍在异步收尾（parse ~150ms），用户随后的点击手势期间编辑器视口被挪动 → mouseup
    // 坐标按"新视口"映射到远处行（旧版=超大选区；折叠版=光标跳到别处）。
    // 修法：① mousedown 瞬间（视口=用户所见）缓存 posAtCoords 为"用户瞄准位"；
    // ② mouseup 时若手势期间滚动>3行（拖选语义已失真）→ 光标折叠到【mousedown 瞄准位】
    //    而非 mouseup 位（视口已换，mouseup 坐标不再对应所见）；
    // ③ 按住手势期间置 cmGestureActive，冻结 renderWindow recenter（视口在用户按住时被
    //    程序挪动本身即敌对）。正常拖选（CM 边缘自动滚动是 50ms/8px 连续小步，单手势到不了
    //    3 行跳变）、双击/三击/shift 扩展不受影响。
    let msActive = false, msTop = 0, msScrollBig = false, msDownPos = null;
    // BUG-165g：快速深滚后 CM 的 DOM 视口裁剪(tile)测量在 WKWebView 上滞后——posAtCoords
    // 命中 stale tile，点击返回 22 万 px 外的行偏移（真机日志 ED -222k 实锤），后续
    // scrollIntoView 把编辑器滚到错误行。mousedown 瞄准位改用【高度树】换算：
    // BUG-165g/o（三 agent 交叉定位）：点击 off 的三来源在深滚后全部不可信——
    // posAtCoords 命中 stale tile；高度树(lineBlockAtHeight)测量未收敛；由此衍生的
    // scrollTarget/Pp 滚动一步 10 万 px（repro-dynamic 抓到 measure→scrollIntoView→Pp 链）。
    // 釜底抽薪：瞄准位改【elementFromPoint 直读已渲染 .cm-line】——DOM 是真实渲染内容，
    // 不依赖任何估算；行内偏移用二分 coordsAtPos 只在该行内比对（行内坐标不受深滚影响）。
    // 命中不到 .cm-line（间隙/未渲染空洞）→ 回退视口中心行；绝不用可能错的估算。
    const aimPosByTree = (clientX, clientY) => {
      const sd = view.scrollDOM;
      const rect = sd.getBoundingClientRect();
      if (clientY < rect.top || clientY > rect.bottom) return null;
      // ① 直读命中行
      const el = document.elementFromPoint(clientX, clientY);
      const lineEl = el && el.closest ? el.closest(".cm-line") : null;
      if (lineEl) {
        try {
          const linePos = view.posAtDOM ? view.posAtDOM(lineEl, 0) : null; // 行首偏移（DOM→doc 映射，可靠）
          if (linePos != null) {
            const line = view.state.doc.lineAt(linePos);
            // 行内插值：用行 DOM 高度按 y 比例（行内 coordsAtPos 在视口内可靠）
            const lr = lineEl.getBoundingClientRect();
            const frac = lr.height > 0 ? Math.max(0, Math.min(1, (clientY - lr.top) / lr.height)) : 0;
            return Math.round(line.from + frac * (line.to - line.from));
          }
        } catch (_) { /* 落到回退 */ }
      }
      // ② 回退：视口中心已渲染行（同样 DOM 直读；再不行才用旧树逻辑）
      try {
        const mid = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
        const midLine = mid && mid.closest ? mid.closest(".cm-line") : null;
        if (midLine && view.posAtDOM) return view.posAtDOM(midLine, 0);
      } catch (e) { swallow("toplevel#4", e); }
      const contentY = clientY - rect.top + sd.scrollTop;
      try {
        const blk = view.lineBlockAtHeight(contentY);
        if (blk) {
          const frac = blk.height > 0 ? Math.max(0, Math.min(1, (contentY - blk.top) / blk.height)) : 0;
          return Math.round(blk.from + frac * (blk.to - blk.from));
        }
      } catch (e) { swallow("toplevel#5", e); }
      return view.posAtCoords({ x: clientX, y: clientY });
    };
    view.contentDOM.addEventListener("mousedown", (e) => {
      msActive = e.button === 0;
      deps.renderState.cmGestureActive = msActive;
      if (!msActive) return;
      msTop = view.scrollDOM.scrollTop;
      msScrollBig = false;
      msDownPos = aimPosByTree(e.clientX, e.clientY); // 按下瞬间的视觉瞄准位（高度树，抗 stale tile）
    }, true);
    view.scrollDOM.addEventListener("scroll", () => {
      if (msActive && !msScrollBig &&
          Math.abs(view.scrollDOM.scrollTop - msTop) > (view.defaultLineHeight || 24) * 3) {
        msScrollBig = true;
      }
    }, { passive: true });
    document.addEventListener("mouseup", () => {
      if (!msActive) return;
      msActive = false; deps.renderState.cmGestureActive = false;
      // BUG-166v：任何点击收尾（含下方 return 分支）都尝试以 editor 为锚对齐预览——
      // 拖滑块后点击编辑区无需滚轮即同步；覆盖未跟上时 sbFinishAlign 内部带重试链。
      const clickAlign = () => { if (typeof window !== "undefined" && typeof window.__sbClickAlign === "function") window.__sbClickAlign(); };
      // BUG-165g 补充：普通点击（无滚动打断）也校验——CM 若因 stale tile 把光标设到
      // 【当前视口之外】的行（视觉点击必落在视口内），用 mousedown 高度树瞄准位覆盖。
      if (!msScrollBig) {
        try {
          const sel = view.state.selection.main;
          const vpTop = view.scrollDOM.scrollTop, vpBot = vpTop + view.scrollDOM.clientHeight;
          const blk = view.lineBlockAt(sel.from);
          if (blk && (blk.top < vpTop - 60 || blk.top > vpBot + 60) && msDownPos != null) {
            setTimeout(() => {
              view.dispatch({ selection: CM.EditorSelection.create([CM.EditorSelection.cursor(Math.round(msDownPos))], 0) });
            }, 0);
          }
        } catch (e) { swallow("toplevel#6", e); }
        setTimeout(clickAlign, 60);
        return;
      }
      // 视口已换：用 mousedown 缓存的瞄准位（用户看到并想编辑的地方），mouseup 坐标不可信
      const pos = msDownPos != null ? msDownPos : null;
      if (pos != null) setTimeout(() => {               // 让 CM 自己的 mouseup 处理先完成再修正
        view.dispatch({ selection: CM.EditorSelection.create([CM.EditorSelection.cursor(Math.round(pos))], 0) });
      }, 0);
      setTimeout(clickAlign, 60);                       // 光标落定后对齐预览
    }, true);
    // CM 列选择：Alt+左键拖拽 → 多光标矩形选区（每行一个 range，跨相同字符列）。capture 拦截先于
    // CM 原生拖选、stopPropagation 防止 CM 常规拖选；复制/剪切/删除/输入由 CM 多光标原生按列处理。
    view.contentDOM.addEventListener("mousedown", (e) => {
      if (e.button !== 0 || !e.altKey) return;
      e.preventDefault(); e.stopPropagation();
      cmColumnDrag(view, e);
    }, true);
    // BUG-166v 自绘滚动条：原生条已隐藏（见 app-shell.html CSS），此处建我方轨道+thumb。
    // 拖动 = 我方同步写 scrollTop（零事件真空），期间置 cmGestureActive+syncDragPaused
    // （对齐既有拖动暂停契约：syncAnchors/recenter 全冻结，静置后 settle 统一收尾）。
    // 轨道点击（thumb 外）= 翻页滚动。挂 host 父级（.editor-area，position:relative）。
    {
      const area = div.parentElement;
      if (area && getComputedStyle(area).position !== "relative") area.style.position = "relative";
      if (area) {
        const bar = document.createElement("div");
        bar.className = "mdex-sb";
        const thumb = document.createElement("div");
        thumb.className = "mdex-sb-thumb";
        bar.appendChild(thumb);
        area.appendChild(bar);
        const sd = view.scrollDOM;
        let raf = 0;
        const layout = () => {
          raf = 0;
          const sh = sd.scrollHeight, ch = sd.clientHeight;
          const over = sh - ch;
          bar.style.display = over > 4 ? "" : "none";        // 内容不溢出则隐藏轨道
          if (over <= 4) return;
          const h = Math.max(28, ch * ch / sh);               // thumb 高 ∝ 可视占比
          thumb.style.height = h + "px";
          thumb.style.top = (sd.scrollTop / over) * (ch - h) + "px";
        };
        const schedule = () => { if (!raf) raf = requestAnimationFrame(layout); };
        view.scrollDOM.addEventListener("scroll", schedule, { passive: true });
        // 内容高度变化（换文档/窗口化重渲）也要重排：ResizeObserver 兜底 + 每帧闲检太贵，rAF 节流足够
        // 同时观察内容区：文档换了（打开 / 新建 / 切标签）或 CodeMirror 重新量了行高，滚动高度变了但滚动容器的
        // 盒子尺寸没变——只观察 scrollDOM 时不会回调，滑块长度一直是上一篇文档的（BUG-195：刚打开 1.38MB 文档
        // 没滚动时滑块按欢迎文档算成 399px，本该 28px；此时拖到轨道 50% 实际落在文档末尾）。
        // contentDOM 的高度就是内容高度，它一变就在下一帧重排滑块。
        new ResizeObserver(schedule).observe(view.scrollDOM);
        new ResizeObserver(schedule).observe(view.contentDOM);
        schedule();
        let drag = null; // 拖动中：{ grabOffset } 指针在 thumb 内的偏移
        bar.addEventListener("pointerdown", (e) => {
          if (e.button !== 0) return;
          e.preventDefault(); e.stopPropagation();            // 绝不让事件进 cm-content（误锚点病根）
          bar.setPointerCapture(e.pointerId);
          bar.classList.add("dragging");
          deps.renderState.cmGestureActive = true;
          if (typeof window !== "undefined" && typeof window.__setSyncDragPaused === "function") window.__setSyncDragPaused(true);
          const rect = bar.getBoundingClientRect();
          const th = thumb.getBoundingClientRect();
          if (e.clientY >= th.top && e.clientY <= th.bottom) {
            drag = { grabOffset: e.clientY - th.top };        // 抓在 thumb 上：保抓点拖动
          } else {
            const ch = sd.clientHeight;
            sd.scrollTop += (e.clientY < th.top ? -1 : 1) * ch * 0.9; // 轨道空白处：翻页
            drag = { grabOffset: (parseFloat(thumb.style.height) || 28) / 2 }; // 翻页后从中点接管
          }
          drag.barTop = rect.top; drag.barH = rect.height;
        });
        bar.addEventListener("pointermove", (e) => {
          if (!drag) return;
          const ch = sd.clientHeight, sh = sd.scrollHeight, over = sh - ch;
          if (over <= 4) return;
          const h = parseFloat(thumb.style.height) || 28;
          let y = e.clientY - drag.barTop - drag.grabOffset;   // thumb 期望 top
          y = Math.max(0, Math.min(ch - h, y));
          sd.scrollTop = (y / (ch - h)) * over;                // 同步写（唯一滚动写入者）
          if (typeof window !== "undefined" && typeof window.__sbDragTick === "function") window.__sbDragTick(); // BUG-166v：实时拉预览
        });
        const endDrag = (e) => {
          if (!drag) return;
          drag = null;
          bar.classList.remove("dragging");
          try { bar.releasePointerCapture(e.pointerId); } catch (e) { swallow("toplevel#7", e); }
          deps.renderState.cmGestureActive = false;
          if (typeof window !== "undefined" && typeof window.__setSyncDragPaused === "function") window.__setSyncDragPaused(false);
        };
        bar.addEventListener("pointerup", endDrag);
        bar.addEventListener("pointercancel", endDrag);
      }
    }
    if (typeof window !== "undefined") window.__cm = view; // 调试/测试暴露（posAtCoords/coordsAtPos 供回归测试用）
    return view;
  }
  // CM 列选择拖拽：用拖拽像素矩形 (x0,y0)→(x1,y1)，按行高步进 Y，每【视觉行】用 posAtCoords 在
  // 左/右列(x0/x1)取偏移→一个 range。posAtCoords 天然按视觉行解析，折行长行也能正确成列
  // （按逻辑行算会把折行长行当一行、范围横跨整行——用户反馈的"碰折行末就整行选取"）。
  function cmColumnDrag(view, e) {
    const start = { x: e.clientX, y: e.clientY };
    const apply = (cx, cy) => {
      const x0 = Math.min(start.x, cx), x1 = Math.max(start.x, cx);
      const y0 = Math.min(start.y, cy), y1 = Math.max(start.y, cy);
      const lh = view.defaultLineHeight || 24;
      const ranges = [];
      let lastFrom = -1;
      for (let y = y0; y <= y1 + lh; y += lh) {          // 按视觉行步进；+lh 兜底覆盖末行
        const a = view.posAtCoords({ x: x0, y });
        const b = view.posAtCoords({ x: x1, y });
        if (a == null || b == null) continue;             // 视口外行跳过
        const lo = Math.min(a, b), hi = Math.max(a, b);
        if (lo !== lastFrom) { ranges.push(CM.EditorSelection.range(lo, hi)); lastFrom = lo; } // 去重同行
      }
      if (ranges.length) view.dispatch({ selection: CM.EditorSelection.create(ranges, 0) });
    };
    apply(e.clientX, e.clientY);
    let dragging = true;
    const move = (ev) => { if (dragging) apply(ev.clientX, ev.clientY); };
    const up = () => { dragging = false; document.removeEventListener("mousemove", move); document.removeEventListener("mouseup", up); };
    document.addEventListener("mousemove", move);
    document.addEventListener("mouseup", up);
  }
  // CM→textarea 适配器：以 cm.scrollDOM（.cm-scroller）为基元素，在其上 defineProperty 几个 textarea
  // 专属属性转发到 cm。scrollDOM 原生就是 CM 的滚动容器 → scrollTop/clientHeight/scrollHeight/
  // getBoundingClientRect/style/ResizeObserver/getComputedStyle 全部原生正确（无需 Proxy，避免
  // "ResizeObserver.observe(Proxy) 不是 Element" 之类品牌检查失败）。
  function cmAdapter(cmv) {
    const el = cmv.scrollDOM;
    const defs = {
      // value: 读 cm 文档；写 dispatch 全量替换（loadTab/undo/AI 编辑等都走这里）
      value: { configurable: true, get: () => cmv.state.doc.toString(), set: (v) => cmv.dispatch({ changes: { from: 0, to: cmv.state.doc.length, insert: String(v) } }) },
      selectionStart: { configurable: true, get: () => cmv.state.selection.main.from },
      selectionEnd: { configurable: true, get: () => cmv.state.selection.main.to },
      // setSelectionRange 默认【不滚动视口】(scrollIntoView 不传)：BUG-165h 真机日志
      // ED -245130——快滚后 CM 高度树未收敛/posAtCoords 命中 stale tile，程序设置的
      // 光标带着 scrollIntoView 把编辑器视口一步拉走几十万 px。光标行已在视口内时
      // CM 本就不滚；在视口外（真跳转）时由跳转路径自己显式滚（搜索 selectMatch 已
      // 用 offToEditorY 精滚；navGo/jumpTo* 自带 editor.scrollTop 控制）。
      // scrollIntoView:true 只保留给【用户主动跳转】语义的调用（需滚动时调用方传第 3 参）。
      setSelectionRange: {
        configurable: true,
        value: (s, e, scroll) => {
          const sel = CM.EditorSelection.single(s | 0, (e == null ? s : e) | 0);
          cmv.dispatch(scroll === true ? { selection: sel, scrollIntoView: true } : { selection: sel });
        },
      },
      focus: { configurable: true, value: () => cmv.focus() },
      // 'input' 走 updateListener 维护的 editorInputListeners（CM 不发原生 input 事件）；其余事件用原生
      // （scroll/click/keydown/paste 等冒泡到 scrollDOM）。注意：必须调 EventTarget.prototype 原生方法，
      // 否则 el.addEventListener 已被本 override 覆盖→自调用无限递归。
      addEventListener: { configurable: true, value: (type, fn, opts) => { if (type === "input") deps.editorInputListeners.add(fn); else EventTarget.prototype.addEventListener.call(el, type, fn, opts); } },
      removeEventListener: { configurable: true, value: (type, fn, opts) => { if (type === "input") deps.editorInputListeners.delete(fn); else EventTarget.prototype.removeEventListener.call(el, type, fn, opts); } },
      dispatchEvent: { configurable: true, value: (ev) => { if (ev && ev.type === "input") for (const fn of deps.editorInputListeners) { try { fn(ev); } catch (e) { swallow("cmAdapter#1", e); } } return EventTarget.prototype.dispatchEvent.call(el, ev); } },
    };
    for (const k in defs) Object.defineProperty(el, k, defs[k]);
    return el;
  }
  return { createCMEditor, cmAdapter };
}
