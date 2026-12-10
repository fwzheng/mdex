// SPDX-License-Identifier: Apache-2.0
//
// 点击同步：编辑器↔预览（源码偏移量映射，确定性方案）
//
// 从 src/app.js 抽出的模块（改造路线 reports/06 阶段 1.5）。整段声明搬进工厂函数，对外用到的函数由工厂 return。
// 依赖全部显式列出，并一律经 x 惰性访问（不在创建时求值）：可变状态不会在创建时被固化，
// 也不依赖各段的抽取顺序。
import { $ } from "../ui/dom.mjs";
import { swallow } from "../ui/swallow.mjs";
import { toast } from "../ui/toast.mjs";
import { t } from "../i18n/index.mjs";
import { SYNC_TIMING as T } from "./timing.mjs";
import { parseCiteInner } from "../core/latex.mjs";
import { findHeadingOffset } from "../core/wikilink.mjs";

export function createClickSync(deps) {
  // 编辑器点击 → 预览滚到对应块
  deps.editor.addEventListener("click", () => {
    setTimeout(() => {
      // 松手时编辑器里有选区 = 这次 click 是拖选的收尾，不是"点击"：用户在选字，不是在导航。
      // 预览若此时跳到选区起点（selectionStart）纯属打扰。
      if (deps.editor.selectionStart !== deps.editor.selectionEnd) return;
      deps.updateCursor();
      deps.scrollSync.scrollSrc = "editor";
      clearTimeout(deps.scrollSync.scrollReset);
      deps.scrollSync.scrollReset = setTimeout(() => (deps.scrollSync.scrollSrc = null), T.clickSrcReset);
      if (!deps.srcBlockOffsets.length) return;
      const pos = deps.editor.selectionStart;
      // BUG-166c：大文档窗口化下，点击 off 可能在已挂载窗口外（拖滑块后 recenter 未完成/竞态重置）。
      // 此时 previewOffsetToY 走 offToPreviewY 回退会【钳到 winStart】→ 预览被拉回窗口头/文档头
      // （实测 pv 495762→0 一步归零=用户看到的"跳到很远"）。点击落点窗外 → 不推预览：
      // 保持原位，recenter/懒解析就位后自然对齐——绝不让一次点击把预视拉走。
      if (deps.winStart >= 0 && deps.winSkel.length && (pos < deps.winStart || pos > deps.winEnd)) return;
      // 二分查找：找到最后一个 offset <= pos 的块
      let lo = 0, hi = deps.srcBlockOffsets.length;
      while (lo < hi) { const mid = (lo + hi) >> 1; if (deps.srcBlockOffsets[mid] <= pos) lo = mid + 1; else hi = mid; }
      const blockIdx = Math.max(0, lo - 1);
      const half = deps.preview.clientHeight / 2;
      // BUG-166h（真机日志 PV ±30 万 px 震荡）：快拖后 vContent 挂载段与视口短暂失配，
      // 窗口内 off 的实测 Y 也可能错出几万~几十万 px（骨架估高累积偏差传导）。
      // 距离守卫：点击行在编辑器视口内，其预览对应位置与当前预览位置的偏差物理上不可能
      // 超过 ~2 视口（两区单调对应）。超过 = 错值 → 本次点击不推预览（下轮自然对齐）。
      const pvMaxJump = deps.preview.clientHeight * 2.5;
      const py0 = deps.previewOffsetToY(pos);
      if (py0 != null && Math.abs(Math.max(0, py0 - half) - deps.preview.scrollTop) <= pvMaxJump) {
        deps.setPvScroll(py0 - half);
        return;
      }
      // py 缺失或超出距离守卫（错值）→ 不推预览（保持原位，下轮 recenter/懒解析自然对齐）。
      // 旧回退路径（块内字符比例/vprefix/children 直查）同样受骨架偏差影响，一并停用：
      // 大文档下宁可这次点击不动预览，也不引入 ±30 万 px 震荡（BUG-166h）。
      if (!deps.winSkel.length) {
        const bs = deps.srcBlockOffsets[blockIdx];
        const be = blockIdx + 1 < deps.srcBlockOffsets.length ? deps.srcBlockOffsets[blockIdx + 1] : deps.editor.value.length;
        const ratio = be > bs ? (pos - bs) / (be - bs) : 0;
        if (deps.vblocks.length && blockIdx < deps.vprefix.length) {
          const top = deps.vprefix[blockIdx];
          const h = (blockIdx + 1 < deps.vprefix.length ? deps.vprefix[blockIdx + 1] : deps.vprefix[deps.vblocks.length]) - top;
          deps.setPvScroll(top + ratio * h - half);
        } else {
          const el = deps.preview.children[blockIdx];
          if (el) {
            const pvRect = deps.preview.getBoundingClientRect();
            const top = el.getBoundingClientRect().top - pvRect.top + deps.preview.scrollTop;
            deps.setPvScroll(top + ratio * /** @type {HTMLElement} */ (el).offsetHeight - half);
          }
        }
      }
    }, 0);
  });
  // 预览点击 → 编辑器光标跳到对应块
  // 滚动预览到参考文献条目 #ref-n（已挂载直接滚；虚拟化未挂载则按块前缀和滚到所在块）
  function scrollToCite(n) {
    const id = "ref-" + n;
    const target = document.getElementById(id);
    if (target) {
      const pr = deps.preview.getBoundingClientRect();
      const top = target.getBoundingClientRect().top - pr.top + deps.preview.scrollTop;
      deps.setPvScroll(top - 40);
      flashBib(target);
      return;
    }
    if (deps.vblocks.length) {
      for (let i = 0; i < deps.vblocks.length; i++) {
        const node = deps.vblocks[i];
        if ((node.id && node.id === id) || (node.querySelector && node.querySelector("#" + id))) {
          deps.setPvScroll((deps.vprefix[i] || 0) - 40);
          // 滚动后虚拟化会挂载该块，延迟高亮
          setTimeout(() => { const t = document.getElementById(id); if (t) flashBib(t); }, 80);
          return;
        }
      }
    }
  }
  function flashBib(el) {
    el.classList.add("bib-flash");
    setTimeout(() => el.classList.remove("bib-flash"), 1400);
  }
  function flashEl(el) {
    const prev = el.style.background;
    el.style.transition = "background .2s";
    el.style.background = "var(--border)";
    setTimeout(() => { el.style.background = prev; }, 1400);
  }

  // 文献表 [n] 回链：跳回正文引用处。多处引用则弹选择器。
  // 在源码里扫描该 key 的所有引用（[@key] / [@k; @key] / \cite{...,key,...}），取源偏移与行内片段。
  function findCiteOccurrences(key) {
    const text = deps.editor.value;
    const re = /\[\s*@([^\]]*)\]|\\cite[a-zA-Z]*\s*\{([^}]*)\}/g;
    const occ = [];
    let m;
    while ((m = re.exec(text)) !== null) {
      let keys;
      if (m[1] != null) keys = parseCiteInner(m[1]).keys;
      else keys = m[2].split(",").map((s) => s.trim().replace(/^@/, "")).filter(Boolean);
      if (keys.includes(key)) {
        const off = m.index;
        const ls = text.lastIndexOf("\n", off - 1) + 1;
        const le = text.indexOf("\n", off);
        const line = text.slice(ls, le === -1 ? undefined : le).trim();
        occ.push({ offset: off, snippet: line.slice(0, 64) || ("@" + key) });
      }
    }
    return occ;
  }
  // 滚动预览到包含某源偏移的块（块级，虚拟化 best-effort）
  function scrollPreviewToSrcOffset(offset) {
    if (!deps.srcBlockOffsets.length && !deps.winSkel.length) return;
    if (deps.winSkel.length) { // 窗口化：窗口外骨架定位+懒解析；窗口内 vContent 实测
      if (offset < deps.winStart || offset > deps.winEnd) {
        deps.scrollSync.scrollSrc = "editor"; deps.setPvScroll(deps.winOffToY(offset) - 20);
        deps.scheduleWindowLazyParse(); return;
      }
      let lo = 0, hi = deps.srcBlockOffsets.length;
      while (lo < hi) { const mid = (lo + hi) >> 1; if (deps.srcBlockOffsets[mid] <= offset) lo = mid + 1; else hi = mid; }
      const el = deps.vContent && deps.vContent.children[Math.max(0, lo - 1)];
      if (el) { const pvRect = deps.preview.getBoundingClientRect(); deps.setPvScroll(el.getBoundingClientRect().top - pvRect.top + deps.preview.scrollTop - 20); return; }
      deps.setPvScroll(deps.winOffToY(offset) - 20); return;
    }
    if (!deps.srcBlockOffsets.length) return;
    let lo = 0, hi = deps.srcBlockOffsets.length;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (deps.srcBlockOffsets[mid] <= offset) lo = mid + 1; else hi = mid; }
    const blockIdx = Math.max(0, lo - 1);
    if (deps.vblocks.length && blockIdx < deps.vprefix.length) {
      deps.setPvScroll(deps.vprefix[blockIdx] - 20);
    } else {
      const el = deps.preview.children[blockIdx]; // 顶层块（li/tr 也带 data-src-offset，故只取顶层 children）
      if (el) {
        const pvRect = deps.preview.getBoundingClientRect();
        deps.setPvScroll(el.getBoundingClientRect().top - pvRect.top + deps.preview.scrollTop - 20);
      }
    }
  }
  // 跳到某处引用：编辑器光标精确定位 + 预览滚到该引用。
  // i = 该 key 的第 i 处引用（0 基），用于在 DOM 里匹配第 i 个含 href=#ref-n 的 <sup>（非虚拟化时精确到引用位置）。
  function jumpToCitation(o, i, n) {
    deps.editor.focus();
    deps.editor.setSelectionRange(o.offset, o.offset, true);
    deps.updateCursor();
    deps.scrollSync.scrollSrc = "editor";
    clearTimeout(deps.scrollSync.scrollReset);
    deps.scrollSync.scrollReset = setTimeout(() => (deps.scrollSync.scrollSrc = null), T.clickSrcReset);
    if (!deps.vblocks.length) {
      const sups = Array.from(deps.preview.querySelectorAll("sup.cite"))
        .filter((s) => s.querySelector('a[href="#ref-' + n + '"]'));
      const sup = sups[i];
      if (sup) {
        const pvRect = deps.preview.getBoundingClientRect();
        const top = sup.getBoundingClientRect().top - pvRect.top + deps.preview.scrollTop;
        deps.setPvScroll(top - Math.max(20, Math.floor(deps.preview.clientHeight / 3)));
        flashEl(sup);
        return;
      }
    }
    scrollPreviewToSrcOffset(o.offset); // 虚拟化回退：块级
  }
  function jumpBackToCitations(n) {
    const key = deps.citations.lastBibOrder[n - 1];
    if (!key) return;
    const occ = findCiteOccurrences(key);
    if (!occ.length) { toast(t("citeJumpNone")); return; }
    if (occ.length === 1) { jumpToCitation(occ[0], 0, n); return; }
    // 多处：弹选择器
    const list = $("cite-jump-list");
    list.innerHTML = "";
    occ.forEach((o, i) => {
      const b = document.createElement("button");
      b.className = "cite-jump-item";
      b.innerHTML = "<span class=\"cj-idx\">" + (i + 1) + "</span><span class=\"cj-snip\"></span>";
      b.querySelector(".cj-snip").textContent = o.snippet;
      b.onclick = () => { closeCiteJump(); jumpToCitation(o, i, n); };
      list.appendChild(b);
    });
    $("cite-jump-title").textContent = t("citeJumpTitle").replace("{n}", String(occ.length));
    $("cite-jump-mask").hidden = false;
  }
  function closeCiteJump() { const m = $("cite-jump-mask"); if (m) m.hidden = true; }

  // wikilink 跳转：编辑器光标定位到标题行 + 预览滚到该标题（镜像 jumpToCitation 的
  // scrollSrc/scrollReset 模式，防 WKWebView 反馈循环，见 BUG-148/150）。
  // 预览定位优先 DOM 实测（非虚拟化时 querySelector 命中标题块）；虚拟化/窗口化回退
  // scrollPreviewToSrcOffset（块级，best-effort）。
  function jumpToHeading(heading) {
    const off = findHeadingOffset(deps.editor.value, heading);
    if (off < 0) { toast(t("wikiNotFound").replace("{h}", heading)); return; }
    deps.editor.focus();
    deps.editor.setSelectionRange(off, off, true);
    deps.updateCursor();
    deps.scrollSync.scrollSrc = "editor";
    clearTimeout(deps.scrollSync.scrollReset);
    deps.scrollSync.scrollReset = setTimeout(() => (deps.scrollSync.scrollSrc = null), T.clickSrcReset);
    deps.navPush(); // 跳转点记入导航历史（◀ 返回可回）
    // 预览滚动：非虚拟化直接找标题元素（data-src-offset 精确等于标题行首）
    const el = deps.preview.querySelector('[data-src-offset="' + off + '"]');
    if (el && /^H[1-6]$/.test(el.tagName)) {
      const pvRect = deps.preview.getBoundingClientRect();
      const top = el.getBoundingClientRect().top - pvRect.top + deps.preview.scrollTop;
      deps.setPvScroll(top - 20);
      flashEl(el);
      return;
    }
    scrollPreviewToSrcOffset(off); // 虚拟化/窗口化/未命中回退：块级
  }

  // 已打开的 mermaid 查看器窗口跟踪（live update）：{label, offset}。编辑区重渲后按 data-src-offset
  // 找到对应块的新 SVG，经 emit_viewer_update 定向推给查看器窗口。块内编辑时起始偏移不变→稳定匹配。
  let liveViewers = [];
  function syncViewerWindows() {
    if (!deps.isTauri || !liveViewers.length) return;
    const checks = liveViewers.map((v) => {
      const wrap = deps.preview.querySelector('.mermaid-wrap[data-src-offset="' + v.offset + '"]');
      const svg = wrap && wrap.querySelector("svg");
      if (!svg) return Promise.resolve(true);          // 块暂未找到（偏移变/块删除）→ 保留待下次
      return deps.invoke("emit_viewer_update", { target: v.label, content: svg.outerHTML })
        .then((ok) => ok !== false, () => false);        // false=目标窗口已关 → 清除跟踪
    });
    Promise.all(checks).then((keep) => { liveViewers = liveViewers.filter((_, i) => keep[i]); });
  }

  // 点击定位的"代次"。点击定位是分几步延时完成的（350ms 设光标 → 60ms 居中 → 80ms 换窗对齐 → 重试链），
  // 这期间用户若已经在编辑器里发起了新的手势（最常见：点一下预览，马上去编辑器拖选文字），迟到的
  // setSelectionRange / 居中会把用户刚做的事清掉——实测"点预览 200ms 后在编辑器拖选，松手时选区 151 字符，
  // 1.5 秒后归零"。所以：编辑器上一有按下 / 滚轮 / 键盘 / 触摸，尚未执行的定位步骤全部作废。
  let locateSeq = 0;
  for (const ev of ["mousedown", "wheel", "keydown", "touchstart"]) {
    deps.editor.addEventListener(ev, () => { locateSeq++; }, { capture: true, passive: true });
  }

  deps.preview.addEventListener("click", (e) => {
    // 点击事件 e.target 运行时恒为 Element（preview 内点击）；收窄后 .closest 等才可校验。
    const t = /** @type {Element} */ (e.target);
    // 这次 click 是一次拖选的收尾：浏览器对"按下—拖动—松开"同样派发 click。此时页面里有选区，而纯点击在
    // mousedown 时就已把选区折叠成光标。旧实现在这里无条件往下走：点击定位 editor.focus() 把焦点拿走，预览里
    // 刚选中的文字立刻被清掉；拖选停在图片上还会弹出查看器——预览里的文字因此没法选中复制。
    if (String(window.getSelection()).length > 0) return;
    // Mermaid 图：点击渲染区 mermaid 图 → 弹大图查看器（缩放/平移/全屏）。
    // 必须在 data-src-offset 块级定位（bug_history BUG-057）之前拦截，否则点击落到源码定位；
    // 仅成功渲染（含 <svg>）的 .mermaid-wrap 触发，错误回退 .mermaid-err 不弹。
    const mwrap = t.closest && t.closest(".mermaid-wrap");
    if (mwrap && mwrap.querySelector("svg")) {
      const svgEl = mwrap.querySelector("svg");
      // Tauri：新建独立窗口显示（可移动/缩放/全屏）；记 data-src-offset 供 live update 跟踪
      if (deps.isTauri) {
        const off = parseInt(mwrap.getAttribute("data-src-offset"), 10);
        deps.invoke("open_viewer_window", { content: svgEl.outerHTML }).then((label) => {
          if (label && !isNaN(off)) liveViewers.push({ label, offset: off });
        }).catch((e) => swallow("toplevel#21", e));
      } else if (deps.openViewer) deps.openViewer(svgEl);   // 浏览器降级：页内弹窗
      return;
    }
    // 普通图片：点击非链接、非 mermaid 的 <img> → 弹独立窗口查看（位图放大仍糊）
    const imgEl = t.closest && t.closest("img");
    if (imgEl && imgEl.closest("#preview") && !imgEl.closest("a") && !imgEl.closest(".mermaid-wrap")) {
      if (deps.isTauri) deps.invoke("open_viewer_window", { content: imgEl.outerHTML }).catch((e) => swallow("toplevel#22", e));
      else if (deps.openViewer) deps.openViewer(imgEl);
      return;
    }
    // 文献表 [n] 回链：跳回正文引用处（多处则弹选择器）
    const back = t.closest(".bib-back");
    if (back) {
      e.preventDefault();
      jumpBackToCitations(parseInt(back.getAttribute("data-ref"), 10) || 0);
      return;
    }
    // 引用 [n] 上标链接：禁止默认 hash 导航（在 Tauri WKWebView 会触发主框架滚动/重排，
    // 导致工具栏/标题栏被挤出视口、下方出现空白），改为在 #preview 内手动滚动到目标条目
    const citeA = t.closest(".cite a[href^=\"#ref-\"]");
    if (citeA) {
      e.preventDefault();
      const n = citeA.getAttribute("href").slice(5);
      scrollToCite(n);
      return;
    }
    // wikilink：[[#标题]] 跳转到该标题（编辑器光标+预览滚动）；[[页面]] 跨文件打开（工作区）。
    // 无 href，须在通用 a[href] 前拦截
    const wl = t.closest(".wiki-link");
    if (wl) {
      e.preventDefault();
      if (wl.classList.contains("wiki-page")) {
        let p = wl.getAttribute("data-wiki-p") || "";
        try { p = decodeURIComponent(p); } catch (e) { swallow("toplevel#11", e); }
        deps.jumpToWikiPage(p);
      } else {
        let h = wl.getAttribute("data-wiki-h") || "";
        try { h = decodeURIComponent(h); } catch (e) { swallow("toplevel#12", e); }
        jumpToHeading(h);
      }
      return;
    }
    // 普通链接：http(s) 交由 document 级 opener（开系统浏览器）；mailto 由 webview 原生；
    // 文档内 #锚点 → 滚动定位；本地文件链接(.md/.html 等) → 新标签页打开，绝不替换当前文档。
    const linkA = t.closest("a[href]");
    if (linkA) {
      const href = linkA.getAttribute("href") || "";
      if (/^https?:\/\//i.test(href) || href.startsWith("mailto:")) return;
      e.preventDefault();
      if (href.startsWith("#")) {
        const id = href.slice(1);
        if (id) {
          const sel = window.CSS && CSS.escape ? "#" + CSS.escape(id) : "#" + id;
          const el = document.getElementById(id) || deps.preview.querySelector(sel);
          if (el && el.scrollIntoView) el.scrollIntoView({ block: "start" });
        }
        return;
      }
      deps.openLinkInNewTab(href);
      return;
    }
    if (t.closest("a, button, .tab-close")) return;
    const unit = t.closest("[data-src-offset]"); // 列表项/表格行优先（细粒度），否则块
    if (unit) {
      // 点击用"命中的具体单元"插值（li/tr/块），最准；不走向量级 previewYToOff
      const us = parseInt(unit.getAttribute("data-src-offset"), 10);
      const ue = parseInt(unit.getAttribute("data-src-end"), 10);
      let offset = us;
      if (ue > us) {
        const ur = unit.getBoundingClientRect();
        let ratio = ur.height > 0 ? (e.clientY - ur.top) / ur.height : 0;
        if (ratio < 0) ratio = 0; if (ratio > 1) ratio = 1;
        offset = Math.round(us + ratio * (ue - us));
      }
      if (offset >= 0) {
        const seq = ++locateSeq;                                    // 本次点击定位的代次：之后的每一步先核对它没被新手势作废
        deps.scrollSync.scrollSrc = "preview";
        // BUG-166w：锚定保持窗——点击后 editor 被滚到位，其余波 scroll 在 WKWebView 可延迟
        // >600ms，若落在 lastPreviewUser 时窗外会被判"用户滚编辑器"→ editor→preview 用编辑器
        // 侧映射重推 preview → 预览离开用户点击的位置（两向映射非完美互逆，重推必偏）——
        // 即"预览点击对不齐、编辑器点击对得齐"的不对称根因。1.3s 内 preview 保持锚。
        deps.scrollSync.pvAnchorUntil = performance.now() + T.clickAnchor;
        deps.scrollSync.lastPreviewUser = performance.now();
        // BUG-166w②：两段式深定位（顺序关键：粗滚【先于】focus）——
        // ① 直接 scrollIntoView 在 1.38MB 大文档上会把 editor 滚到文档末尾（CM 高度树深处
        //    未测量，scrollTarget 严重失真；实测 off=554876 一步滚到 562800=edMax）；
        // ② editor.focus() 的 CM 焦点恢复会快照并还原 scrollTop——若 focus 先行，粗滚会被
        //    焦点恢复用旧位置(测试初始的文档末尾)覆盖。故：粗滚 → focus → 350ms 精滚。
        const docLen = deps.editor.value.length;
        const maxEd0 = deps.editor.scrollHeight - deps.editor.clientHeight;
        if (docLen > 0 && maxEd0 > 0) deps.markEdProg(() => { deps.editor.scrollTop = (offset / docLen) * maxEd0; });
        deps.editor.focus();
        // 三段式：③ 居中微调——scrollIntoView 是"最小滚动"语义（目标在下方时只滚到视口
        // 下缘刚好可见），与反向（编辑器点击→预览中心对齐）几何不对称=用户感"位置贴近
        // 下边界"。精滚后目标行已在视口边缘（局部高度树已测量），把它挪到视口中心。
        setTimeout(() => {
          if (seq !== locateSeq) return;                            // 用户已在编辑器里发起新手势：本次定位作废
          deps.editor.setSelectionRange(offset, offset, true);
          deps.updateCursor();
          setTimeout(() => {
            if (seq !== locateSeq) return;
            try {
              const blk = deps.cm && deps.cm.lineBlockAt ? deps.cm.lineBlockAt(offset) : null;
              if (blk && isFinite(blk.top)) {
                const maxEd = deps.editor.scrollHeight - deps.editor.clientHeight;
                const want = Math.max(0, Math.min(maxEd, blk.top - deps.editor.clientHeight / 2));
                if (Math.abs(want - deps.editor.scrollTop) <= deps.editor.clientHeight) {  // 只容 ≤1 视口的微调（防树未收敛大跳）
                  deps.markEdProg(() => { deps.editor.scrollTop = want; });
                }
              }
            } catch (e) { swallow("toplevel#13", e); }
            // BUG-166x：④ 窗口跟随 + 收尾对齐——上面三段全是程序写入（markEdProg/dispatch），
            // 不带"用户输入"标记 → editor scroll handler 的 recenter/scheduleSync 全被闸 →
            // 预览懒解析窗口不换段（该句不在 vcontent，实测 not-in-window）→ 对齐只能用骨架
            // 估算，公式段（尤其 KaTeX 失败的红色短块 vs 估高）误差最大=用户看到"对不齐"。
            // 定位落定后：按编辑器位置换预览窗口，再以 editor 为锚终对齐（新窗口实测精确）。
            setTimeout(() => {
              if (seq !== locateSeq) return;
              deps.scrollSync.scrollSrc = "editor";
              deps.searchReplace.lastEditorUser = performance.now();
              if (deps.winStart >= 0 && deps.winSkel.length) {
                deps.renderWindowLazyAtEditor();
                // 换窗(~150ms) 后终对齐；连续重试至多 6 次直到窗口覆盖点击 off
                let n = 0;
                const align = () => {
                  if (seq !== locateSeq || ++n > 6) return;
                  const c2 = offset;
                  if (c2 >= deps.winStart && c2 <= deps.winEnd) {
                    deps.scrollSync.scrollSrc = "editor";
                    // BUG-166y：终对齐升级为【光标行贴预览中心】——syncAnchors 用编辑器视口
                    // 中心做映射，公式区两侧中心差可达半块(块高~200px)；点击语义下用户关心
                    // "点的那一行"，直接 previewOffsetToY(offset) 把该行贴到预览视口中心。
                    const y = deps.previewOffsetToY(c2);
                    if (y != null && isFinite(y) && y >= 0) {
                      const maxPv = deps.preview.scrollHeight - deps.preview.clientHeight;
                      const wantPv = Math.max(0, Math.min(maxPv, y - deps.preview.clientHeight / 2));
                      deps.setPvScroll(wantPv);
                    } else {
                      deps.syncAnchors(deps.editor, deps.preview);   // 回退：实测未命中时走中心映射
                    }
                  } else {
                    deps.renderWindowLazyAtEditor();
                    setTimeout(align, T.clickAlignRetry);
                  }
                };
                setTimeout(align, T.clickAlignFirst);
              } else {
                deps.syncAnchors(deps.editor, deps.preview);
              }
            }, 80);
          }, 60);
        }, 350);
        deps.navPush(); // 点击定位：记一条导航点（程序化 setSelectionRange 不触发 navOnEdit）
        return;
      }
    }
    // 回退：点击落在块间隙/容器空白（unit=null）——旧按 Y 比例换算极粗（预览↔编辑高度
    // 非线性，深处可偏几十屏=用户感"对不齐"）。改用 previewYToOffDom 同款几何插值
    //（含间隙上下块跨段线性插值，永不落空）；定位与主分支同款两段式+锚定窗。
    const rect = deps.preview.getBoundingClientRect();
    const y = e.clientY - rect.top + deps.preview.scrollTop;
    const off2 = deps.previewYToOffDom(y);
    const epos = off2 >= 0 ? Math.round(off2) : Math.round((y / (deps.preview.scrollHeight || 1)) * deps.editor.value.length);
    const seq = ++locateSeq;                                        // 同主分支
    deps.scrollSync.scrollSrc = "preview";
    deps.scrollSync.pvAnchorUntil = performance.now() + T.clickAnchor;   // BUG-166w：锚定窗（同主分支）
    deps.scrollSync.lastPreviewUser = performance.now();
    // BUG-166w②：两段式深定位（同主分支：粗滚→focus→精滚+居中微调）
    const docLen2 = deps.editor.value.length;
    const maxEd2 = deps.editor.scrollHeight - deps.editor.clientHeight;
    if (docLen2 > 0 && maxEd2 > 0) deps.markEdProg(() => { deps.editor.scrollTop = (epos / docLen2) * maxEd2; });
    deps.editor.focus();
    setTimeout(() => {
      if (seq !== locateSeq) return;
      deps.editor.setSelectionRange(epos, epos, true);
      deps.updateCursor();
      setTimeout(() => {   // ③ 居中微调（同主分支）
        if (seq !== locateSeq) return;
        try {
          const blk2 = deps.cm && deps.cm.lineBlockAt ? deps.cm.lineBlockAt(epos) : null;
          if (blk2 && isFinite(blk2.top)) {
            const maxEd3 = deps.editor.scrollHeight - deps.editor.clientHeight;
            const want2 = Math.max(0, Math.min(maxEd3, blk2.top - deps.editor.clientHeight / 2));
            if (Math.abs(want2 - deps.editor.scrollTop) <= deps.editor.clientHeight) {
              deps.markEdProg(() => { deps.editor.scrollTop = want2; });
            }
          }
        } catch (e) { swallow("toplevel#14", e); }
      }, 60);
    }, 350);
  });

  return { closeCiteJump, get liveViewers() { return liveViewers; }, set liveViewers(v) { liveViewers = v; }, syncViewerWindows };
}
