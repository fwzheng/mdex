// SPDX-License-Identifier: Apache-2.0
//
// 渲染后处理：KaTeX 长公式折行 + 代码块懒高亮
//
// 从 src/app.js 抽出的模块（改造路线 reports/06 阶段 1.5）。整段声明搬进工厂函数，对外用到的函数由工厂 return。
// 依赖全部显式列出，并一律经 deps.x 惰性访问（不在创建时求值）：可变状态不会在创建时被固化，
// 也不依赖各段的抽取顺序。
import { $ } from "../ui/dom.mjs";
import { swallow } from "../ui/swallow.mjs";
import { t } from "../i18n/index.mjs";

export function createRenderPostprocess(deps) {
  // 代码块懒高亮：IntersectionObserver 只对进入视口(含 200px 预判区)的 pre code 调 hljs。
  // 大文件含上千代码块时，避免一次性同步高亮导致打开/编辑卡顿数秒。
  let hljsObserver = null;
  // 超长 display 公式按 font-size 等比缩小到容器宽度内（KaTeX 用 em 单位，缩 font-size 即整体等比）。
  // 数学公式无法像文字自动换行，故用缩放保证整式可见、右侧不被裁切。
  // 超长 display 公式：优先按顶层运算符(= + -)折行重渲为多行 gathered，把溢出部分放到下一行；
  // 无法断行(如纯长分数)才回退到等比缩小。数学公式本身不能像文字自动换行，此处按运算符断点近似折行。
  function fitOne(kd) {
    const natural = kd.scrollWidth, visible = kd.clientWidth;
    if (natural <= visible + 1) return;
    const base = parseFloat(getComputedStyle(kd).fontSize) || 16;
    kd.style.fontSize = Math.max(8, base * (visible / natural) * 0.98) + "px";
  }
  // 贪心：把 tex 在顶层运算符处切成段，逐段累加，超宽即断行，生成 gathered 多行 tex。
  function wrapTexToFit(tex, maxWidth, measure) {
    const ops = [];
    let depth = 0;
    for (let i = 0; i < tex.length; i++) {
      const c = tex[i];
      if (c === "{") depth++;
      else if (c === "}") depth--;
      else if (depth === 0 && (c === "=" || c === "+" || c === "-")) ops.push(i);
    }
    if (!ops.length) return null;
    const segs = [];
    let last = 0;
    for (const op of ops) { segs.push(tex.slice(last, op)); last = op; }
    segs.push(tex.slice(last));
    const widthOf = (t) => {
      try {
        measure.innerHTML = "";
        katex.render(t, measure, { displayMode: true, throwOnError: false });
        const k = measure.querySelector(".katex");
        return k ? k.scrollWidth : maxWidth + 1;
      } catch (e) { return maxWidth + 1; }
    };
    const lines = [];
    let cur = "";
    for (const seg of segs) {
      const trial = cur + seg;
      if (!cur || widthOf(trial) <= maxWidth) cur = trial;
      else { lines.push(cur); cur = seg; }
    }
    if (cur) lines.push(cur);
    if (lines.length <= 1) return null;
    return "\\begin{gathered} " + lines.map((l) => l.trim()).filter(Boolean).join(" \\\\ ") + " \\end{gathered}";
  }
  // 多行环境(align/gather 类，按 \\ 分行)逐行折行：对超宽行在其 & 之后的顶层 +/- 处折成续行。
  // align 用 "& op 续行" 对齐到等号列；gather 直接续行。cases/matrix/array 等结构不适合，返回 null。
  // 按 depth-0 的 \\ 拆行（避开 \\[ \\] 与 \begin/\end 内部）
  function splitTexLines(body) {
    const lines = [];
    let depth = 0, cur = "", i = 0;
    while (i < body.length) {
      const c = body[i];
      if (c === "{") { depth++; cur += c; i++; }
      else if (c === "}") { depth--; cur += c; i++; }
      else if (c === "\\" && body[i + 1] === "\\" && depth === 0) {
        const nx = body[i + 2];
        if (nx === "[" || nx === "]") { cur += "\\\\"; i += 2; }
        else { lines.push(cur); cur = ""; i += 2; }
      } else { cur += c; i++; }
    }
    if (cur.trim()) lines.push(cur);
    return lines;
  }
  // 单行(含 & 对齐点)折行：在第一个 & 之后的顶层 +/- 处切，续行 "& op seg"(useAmp) 或 "op seg"
  function breakOneLine(line, maxWidth, widthOf, useAmp) {
    let amp = -1, depth = 0;
    for (let i = 0; i < line.length; i++) {
      const c = line[i];
      if (c === "{") depth++;
      else if (c === "}") depth--;
      else if (depth === 0 && c === "&") { amp = i; break; }
    }
    const prefix = amp >= 0 ? line.slice(0, amp + 1) : "";
    const rest = amp >= 0 ? line.slice(amp + 1) : line;
    const ops = [];
    depth = 0;
    for (let i = 0; i < rest.length; i++) {
      const c = rest[i];
      if (c === "{") depth++;
      else if (c === "}") depth--;
      else if (depth === 0 && (c === "+" || c === "-")) ops.push(i);
    }
    if (!ops.length) return null;
    const segs = [];
    let last = 0;
    for (const op of ops) { segs.push(rest.slice(last, op)); last = op; }
    segs.push(rest.slice(last));
    const rows = [];
    let cur = prefix + segs[0];
    for (let i = 1; i < segs.length; i++) {
      const seg = segs[i];
      if (widthOf(cur + seg) <= maxWidth) cur += seg;
      else { rows.push(cur); cur = (useAmp ? "& " : "") + seg.replace(/^\s+/, ""); }
    }
    if (cur) rows.push(cur);
    // 续行(折出来的)加 \notag 抑制编号：align 不带星号每行自动编号，折行不该给每段都加编号，
    // 只保留原始逻辑行的编号(rows[0])，续行 \notag 不编号。
    return rows.length > 1 ? rows.map((r, i) => (i === 0 ? r : "\\notag " + r)).join(" \\\\ ") : null;
  }
  // align/gather 类多行环境逐行折行；其他环境或无可折行点返回 null（交 fitOne 等比缩小）
  function wrapMultiLineToFit(tex, maxWidth, measure) {
    const m = tex.match(/\\begin\s*\{([a-zA-Z]+\*?)\}([\s\S]*?)\\end\s*\{\1\}/);
    if (!m) return null;
    const env = m[1];
    if (!/^(align|gather)\*?$/.test(env)) return null;
    const wrapPrefix = tex.slice(0, m.index); // \begin 前内容
    const wrapSuffix = tex.slice(m.index + m[0].length); // \end 后内容（如 \tag{a}，须保留）
    const useAmp = /^align\*?$/.test(env);
    const lines = splitTexLines(m[2]);
    const widthOf = (t) => {
      try {
        measure.innerHTML = "";
        katex.render("\\begin{aligned} " + t + " \\end{aligned}", measure, { displayMode: true, throwOnError: false });
        const k = measure.querySelector(".katex");
        return k ? k.scrollWidth : maxWidth + 1;
      } catch (e) { return maxWidth + 1; }
    };
    let changed = false;
    const out = [];
    for (const line of lines) {
      const tr = line.trim();
      if (!tr) { out.push(line); continue; }
      if (widthOf(tr) <= maxWidth) { out.push(line); continue; }
      const broken = breakOneLine(tr, maxWidth, widthOf, useAmp);
      if (broken) { out.push(broken); changed = true; } else out.push(line);
    }
    if (!changed) return null;
    return wrapPrefix + "\\begin{" + env + "} " + out.map((l) => l.trim()).filter(Boolean).join(" \\\\ ") + " \\end{" + env + "}" + wrapSuffix;
  }
  function wrapDisplayMath(root) {
    if (!window.katex) return;
    // 离屏测宽元素（继承 root 字号），仅对溢出公式启用，用完即删
    let measure = null;
    const ensureMeasure = () => {
      if (measure) return measure;
      measure = document.createElement("span");
      measure.style.cssText = "position:absolute;left:-99999px;top:0;visibility:hidden;white-space:nowrap;";
      root.appendChild(measure);
      return measure;
    };
    root.querySelectorAll(".mdmath").forEach((md) => {
      const tex = decodeURIComponent(md.getAttribute("data-tex") || "");
      let kd = md.querySelector(".katex-display");
      if (!kd) return;
      kd.style.fontSize = ""; // 清除之前的缩放
      // 先恢复原始 tex 再评估：resize 重跑时 kd 可能是上次折行/缩放后的状态，不能基于它判定，
      // 必须从原始按当前容器宽重新决定 单行/折行/缩放（否则拉宽后仍停在旧折行不重排）。
      if (tex) {
        try { katex.render(tex, md, { displayMode: true, throwOnError: false }); } catch (e) { return; }
        kd = md.querySelector(".katex-display");
      }
      if (!kd) return;
      // 编号环境(align/gather/equation 不带星号)右侧空编号占位列使 scrollWidth 恒≈client+2，
      // 属子像素假溢出：≤4px 不处理（.katex-display overflow-x:hidden，2px 被裁视觉无感）。
      if (kd.scrollWidth - kd.clientWidth <= 4) return;
      // 真·超宽。多行环境(含 \begin{env})：wrapTexToFit 顶层盲切会破坏 &/\\，改用 wrapMultiLineToFit
      // 逐行折行(align/gather 类，align 保留 = 对齐)；单行公式走 wrapTexToFit。
      // widthOf 量宽(同环境)与实际渲染有~2px 子像素差异，maxWidth 留 8px 安全边距，
      // 确保折行后整体(含编号 .tag)在容器内、不被推出右边界。
      if (tex) {
        const isMultiLineEnv = /\\begin\s*\{/.test(tex);
        // widthOf(离屏 aligned 量)比实际渲染窄(~16px)，单次折行后第一行仍可能越过右侧编号。
        // 迭代实测：折行→渲染→量第一行内容右边界(叶子元素,排除 .tag)vs tag 左，仍重叠就收窄重折。
        const tagEl0 = kd.querySelector(".tag");
        const tagW0 = tagEl0 ? tagEl0.offsetWidth : 0;
        const firstRowFits = () => {
          const tag = kd.querySelector(".tag");
          if (!tag) return true;
          const db = kd.getBoundingClientRect();
          const tg = tag.getBoundingClientRect();
          let rr = 0;
          kd.querySelectorAll(".katex-html *").forEach((el) => {
            if (el.children.length > 0 || el.closest(".tag")) return;
            const r = el.getBoundingClientRect();
            if (r.width > 0 && Math.abs((r.top - db.top) - (tg.top - db.top)) < 12) rr = Math.max(rr, r.right - db.left);
          });
          return rr <= tg.left - db.left - 2; // 多留 2px，避免边界子像素重叠
        };
        let maxW = kd.clientWidth - tagW0 - 12;
        for (let attempt = 0; attempt < 12; attempt++) {
          const broken = isMultiLineEnv
            ? wrapMultiLineToFit(tex, maxW, ensureMeasure())
            : wrapTexToFit(tex, maxW, ensureMeasure());
          if (!broken) break;
          try {
            katex.render(broken, md, { displayMode: true, throwOnError: false });
            kd = md.querySelector(".katex-display");
            if (firstRowFits()) return; // 第一行 ≤ 编号左，不重叠
          } catch (e) { break; }
          maxW -= 16; // 仍越，收窄重折
        }
      }
      // 逐行/单行折行失败(cases/matrix 或无可折行点) / 仍溢出：等比缩小到容器内（无横向滚动条）
      kd = md.querySelector(".katex-display");
      if (kd) fitOne(kd);
    });
    if (measure) measure.remove();
  }
  // 渲染栏宽度变化时(拉宽/缩窄窗口、调分栏)实时重排：debounce 重跑 wrapDisplayMath，
  // 公式按新宽度重新折行/缩放（折行位置需重新触发计算，渲染栏宽变不会自动重排）。
  let wrapResizeObs = null;
  function watchWrapResize() {
    if (wrapResizeObs || typeof ResizeObserver === "undefined" || !deps.preview) return;
    let tid = null;
    wrapResizeObs = new ResizeObserver(() => {
      clearTimeout(tid);
      tid = setTimeout(() => wrapDisplayMath(deps.preview), 150);
    });
    wrapResizeObs.observe(deps.preview);
  }
  watchWrapResize();
  function highlightCodeLazy() {
    if (!window.hljs) return;
    if (hljsObserver) hljsObserver.disconnect();
    const blocks = deps.preview.querySelectorAll("pre code:not([data-hl])");
    if (!blocks.length) return;
    if (!hljsObserver) {
      hljsObserver = new IntersectionObserver((entries) => {
        for (const e of entries) {
          if (e.isIntersecting) {
            const el = e.target;
            el.setAttribute("data-hl", "1");
            try { hljs.highlightElement(el); } catch (e) { swallow("highlightCodeLazy#1", e); }
            hljsObserver.unobserve(el);
          }
        }
      }, { root: deps.preview, rootMargin: "200px 0px" });
    }
    blocks.forEach((el) => hljsObserver.observe(el));
  }

  return { get hljsObserver() { return hljsObserver; }, set hljsObserver(v) { hljsObserver = v; }, wrapDisplayMath, highlightCodeLazy };
}
