// SPDX-License-Identifier: Apache-2.0
//
// 窗口化全文 spacer 骨架（大文档预览连续滚到文末，Phase1 MVP）----------
// 窗口化(>200KB)原本只挂编辑器中心窗口的块、preview 无全文高度 → 滚动条只覆盖窗口、滚不到文末。
// 这里给窗口化加 previewVirtualization.vSpacerTop+previewVirtualization.vContent+previewVirtualization.vSpacerBottom 三段（复用虚拟化的 spacer 变量），previewVirtualization.vContent 只挂
// 当前窗口已 parse 块（保留窗口化性能），spacer 用全文骨架 winSkel/winPrefix 撑起。骨架 MVP 按 \n\n
// 切块 + estBlockByRaw 估高（零 lexer 成本，规避 BUG-141 全文 parse 慢）。全程 if(winSkel.length) 守卫。 */
//
// 从 src/app.js 抽出的模块（改造路线 reports/06 阶段 1.5）。整段声明搬进工厂函数，对外用到的函数由工厂 return。
// 依赖全部显式列出，并一律经 deps.x 惰性访问（不在创建时求值）：可变状态（renderTimer, srcBlockOffsets, winStart, winEnd, winRenderActive, winSkel, winPrefix, winSkelDocLen, winLazyRaf，段内会写）不会在创建时被固化，
// 也不依赖各段的抽取顺序。
import { $ } from "../ui/dom.mjs";
import { swallow } from "../ui/swallow.mjs";
import { t } from "../i18n/index.mjs";
import { syncPolicy } from "../sync/policy.mjs";
import { scrollAnchoringOff } from "./anchoring.mjs";

export function createWindowSkeleton(deps) {
  // 按源码 raw 文本估块高（不依赖 DOM，常量与 estimateFromNode 对齐）。供 buildWinSkelByLines 用。
  const estMathOkCache = new Map(); // BUG-166y：KaTeX 成败探测缓存（key=长度+首尾摘要）
  function estBlockByRaw(raw) {
    const s = raw.trim();
    if (!s) return 20;
    const lines = s.split("\n");
    if (/^# /.test(s)) return 52;
    if (/^## /.test(s)) return 42;
    if (/^### /.test(s)) return 34;
    if (/^#{4,6} /.test(s)) return 30;
    if (/^```|^~~~/.test(s)) {                       // 代码块：nl + CJK 折行（同 estimateFromNode PRE 分支）
      const nl = (s.match(/\n/g) || []).length;
      let extra = 0;
      for (const ln of lines) {
        const cjk = (ln.match(/[　-鿿가-힯＀-￯]/g) || []).length;
        const w = ln.length + cjk;
        if (w > 60) extra += Math.ceil(w / 60) - 1;
      }
      return 40 + (Math.max(1, nl) + extra) * 18;
    }
    if (/^\|.*\|/.test(s) && lines.length > 1) return 20 + Math.max(1, lines.length) * 30;  // 表格
    if (/^[ \t]*([-*+]|\d+\.)[ \t]/.test(s)) {       // 列表：项数×28
      const items = lines.filter((t) => /^[ \t]*([-*+]|\d+\.)[ \t]/.test(t)).length;
      return 20 + Math.max(1, items) * 28;
    }
    if (/^> /.test(s)) {                             // 引用
      const ps = Math.max(1, lines.filter((t) => t.trim()).length);
      return 36 + ps * 28;
    }
    if (/^!\[.*\]\(|<img/i.test(s)) return 312;      // 图片块：MVP 占位 300+margin，滚入实测回填修正
    if (/^!\[.*\]\(|<img/i.test(s)) return 312;      // 图片块：MVP 占位 300+margin，滚入实测回填修正
    // BUG-166y：display 公式块（$$...$$ 独立块）。旧按散文估高对 KaTeX 失败的公式严重高估：
    // 失败时 KaTeX 输出【红字源码文本】（等宽、按预览宽度折行）——源码 900 字符实际仅 ~130px，
    // 旧散文估算 ~514-700px，单块差 600px，窗口内多个坏公式累积数千 px → 编辑↔预览对不齐。
    // 方案：离屏同步试渲染（纯字符串，无 DOM 成本）判成败——
    //   失败 → 按红字源码显示宽度折行估高（与 KaTeX 实际输出同形态，实测误差 <15%）；
    //   成功 → 按环境行数估（array/aligned 行×46，单式 64），滚入视口后 winMeasuresFill 实测回填。
    if (/^\$\$[\s\S]*\$\$$/.test(s)) {
      const body = s.replace(/^\$\$/, "").replace(/\$\$$/, "").trim();
      // 成败探测（带 3 次缓存避免重复 parse）
      let ok = true;
      if (window.katex) {
        try {
          const key = "​K" + body.length + ":" + (body.slice(0, 40) + body.slice(-24));
          if (estMathOkCache.get(key) === undefined) {
            estMathOkCache.set(key, !!katex.renderToString(body, { throwOnError: true, strict: false, trust: false }));
          }
          ok = estMathOkCache.get(key);
        } catch (_) { ok = false; }
      }
      if (!ok) {
        // 失败：defunct 块（BUG-166y）——min-height = min(1600, 96+源码行数×24)，与渲染管线
        // 的 defunct 内联 min-height 同公式，骨架/实测一致 → 滚动同步不因坏公式漂移。
        const sl = body.split("\n").length + Math.floor(body.length / 90);
        const mh = Math.min(1600, 96 + sl * 24);
        // 红字实际折行高（可能超过 min-height）：等宽 12px≈91字符/行×18px
        const w = body.length + (body.match(/[　-鿿가-힯＀-￯]/g) || []).length;
        const rows = Math.max(1, Math.ceil(w / 91));
        return Math.max(mh, 16 + rows * 18 + 12);
      }
      const envRows = (body.match(/\\\\(?!\w)/g) || []).length;
      const rows2 = Math.max(1, envRows + 1);
      return 24 + rows2 * 46 + 12;
    }
    const tlen = s.length;                           // 散文：行数×26 + 长文补偿
    return 28 + Math.max(1, lines.length) * 26 + (tlen > 200 ? Math.floor((tlen - 200) / 40) * 24 : 0);
  }
  // 构建全文块骨架（MVP：按 \n\n 切块 + estBlockByRaw 估高）。切块基准与 runWindowPipeline split 兜底、
  // render 批化 split(/(\n\n+)/) 一致（绝对偏移）。注：窗口 parse 用 marked.lexer 切块可能比 \n\n 略细
  // （松散列表），故骨架块边界与窗口块非严格一一对应——仅影响 spacer 精度（滚入实测回填修正），不影响滚到文末。
  function buildWinSkelByLines() {
    const v = deps.editor.value;
    // 文档没变则复用骨架（保留 measured 实测值），避免连续滚动每次 reset 全文重算（1.2MB ~几百 ms，
    // 是超长文本连续滚动中段预览空白的瓶颈）。文档变（编辑/换文档）才重建。
    if (deps.winSkel.length && deps.winSkelDocLen === v.length) return;
    deps.winSkel = []; deps.winPrefix = [0];
    let pos = 0;
    for (const part of v.split(/(\n\n+)/)) {
      if (part.trim()) {
        const est = estBlockByRaw(part);
        deps.winSkel.push({ off: pos, end: pos + part.length, raw: part, est, measured: null });
      }
      pos += part.length;
    }
    for (let i = 0; i < deps.winSkel.length; i++) deps.winPrefix.push(deps.winPrefix[i] + (deps.winSkel[i].measured || deps.winSkel[i].est));
    deps.winSkelDocLen = v.length;
  }
  // 源偏移 off 所在骨架块的前缀高度（该块顶部在全文的 Y）。
  function winPrefixOf(off) {
    if (!deps.winSkel.length) return 0;
    let lo = 0, hi = deps.winSkel.length;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (deps.winSkel[mid].off <= off) lo = mid + 1; else hi = mid; }
    return deps.winPrefix[Math.max(0, lo - 1)] || 0;
  }
  // 全文 Y → 源偏移（预览驱动用；不依赖 posAtCoords，规避 BUG-144 "重置到开头"级联）。
  function winYToOff(y) {
    if (!deps.winSkel.length) return 0;
    let lo = 0, hi = deps.winSkel.length;
    while (lo < hi) { const mid = (lo + hi) >> 1; if ((deps.winPrefix[mid + 1] || deps.winPrefix[mid]) <= y) lo = mid + 1; else hi = mid; }
    const i = Math.max(0, Math.min(deps.winSkel.length - 1, lo));
    const b = deps.winSkel[i], top = deps.winPrefix[i], h = (b.measured || b.est) || 1;
    return Math.round(b.off + Math.max(0, Math.min(1, (y - top) / h)) * (b.end - b.off));
  }
  // 源偏移 → 全文 Y（编辑器驱动定位 spacer 下窗口 / spacer 高度计算用）。
  function winOffToY(off) {
    if (!deps.winSkel.length) return 0;
    let lo = 0, hi = deps.winSkel.length;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (deps.winSkel[mid].off <= off) lo = mid + 1; else hi = mid; }
    const i = Math.max(0, lo - 1);
    const b = deps.winSkel[i], top = deps.winPrefix[i], h = (b.measured || b.est) || 1;
    const frac = b.end > b.off ? Math.max(0, Math.min(1, (off - b.off) / (b.end - b.off))) : 0;
    return top + frac * h;
  }
  // 建窗口化 spacer 三段（复用虚拟化的 vSpacerTop/vContent/vSpacerBottom 变量，结构一致）。
  function winSetup() {
    deps.previewVirtualization.vSpacerTop = document.createElement("div");
    deps.previewVirtualization.vContent = document.createElement("div");
    deps.previewVirtualization.vContent.className = "vcontent";
    deps.previewVirtualization.vSpacerBottom = document.createElement("div");
    deps.preview.appendChild(deps.previewVirtualization.vSpacerTop);
    deps.preview.appendChild(deps.previewVirtualization.vContent);
    deps.preview.appendChild(deps.previewVirtualization.vSpacerBottom);
  }
  // 实测 vContent 内已挂块的渲染高度，回填 winSkel.measured，重算 winPrefix（修正 spacer 精度，仿
  // renderVisible offsetHeight 实测回填）。srcBlockOffsets（窗口内块偏移）与 vContent 子节点一一对应。
  function winMeasuresFill() {
    if (!deps.winSkel.length || !deps.previewVirtualization.vContent) return;
    const kids = deps.previewVirtualization.vContent.children;
    let changed = false;
    for (let k = 0; k < kids.length && k < deps.srcBlockOffsets.length; k++) {
      const so = deps.srcBlockOffsets[k];
      let lo = 0, hi = deps.winSkel.length;            // 二分找 off≤so 的骨架块（lexer vs \n\n 切块错位时取最近）
      while (lo < hi) { const mid = (lo + hi) >> 1; if (deps.winSkel[mid].off <= so) lo = mid + 1; else hi = mid; }
      const idx = Math.max(0, lo - 1);
      const h = kids[k].offsetHeight;
      if (h && Math.abs(h - (deps.winSkel[idx].measured || deps.winSkel[idx].est)) > 1) { deps.winSkel[idx].measured = h; changed = true; }
    }
    if (changed) { deps.winPrefix = [0]; for (let i = 0; i < deps.winSkel.length; i++) deps.winPrefix.push(deps.winPrefix[i] + (deps.winSkel[i].measured || deps.winSkel[i].est)); }
  }
  // 设窗口化三段 spacer 高度：top=窗口起点前缀；bottom=全文总高 - 窗口终点 Y（winEnd=文末时 bottom→0，能滚到文末）。
  function updateWindowSpacers() {
    if (!deps.winSkel.length || !deps.previewVirtualization.vSpacerTop) return;
    const total = deps.winPrefix[deps.winPrefix.length - 1] || 0;
    deps.previewVirtualization.vSpacerTop.style.height = (isFinite(winPrefixOf(deps.winStart)) ? winPrefixOf(deps.winStart) : 0) + "px"; // BUG-166x NaN 防护
    deps.previewVirtualization.vSpacerBottom.style.height = (isFinite(total - winOffToY(deps.winEnd)) ? Math.max(0, total - winOffToY(deps.winEnd)) : 0) + "px"; // BUG-166x
    syncPolicy.swap(performance.now()); // 内容 / spacer 变化会让浏览器的滚动锚定挪动预览位置：打上 swap 标记，随后 1–2 帧内的位移不会被当成用户大步拖动（BUG-178）
  }
  // 预览驱动：滚到未 parse 区时懒解析该段。是否需要解析以「视口中心是否已被 vContent 覆盖」为准
  // （DOM 实测，准），而非骨架 off 判断（累积误差会误判已在窗口内 → 视口停在空白 spacer）。
  // 替换 vContent 后用 previewOffsetToY 实测 Y 重定位（非骨架 winOffToY），保证视口对齐实际内容。
  async function renderWindowLazy() {
    if (!deps.winSkel.length || !deps.previewVirtualization.vContent) return;
    const ev = deps.editor.value, ls = deps.scrollSync.editorLineStarts;
    if (!ls.length) return;
    const ch = deps.preview.clientHeight || 600;
    const pvRect = deps.preview.getBoundingClientRect();
    const midAbs = pvRect.top + ch / 2;
    const inVc = centerInWindow(midAbs);
    // BUG-166y 补：视口中心虽被覆盖，但覆盖的是【骨架偏移前解析的旧段】（程序按 off 定位
    // 预览时，骨架 off→Y 与实际 DOM Y 偏差大，视口落在旧窗内容上=inVc 误判，永远不换段）。
    // 双保险：骨架目标 off 必须也落在当前窗口内才允许 early-return。
    const targetOff = winYToOff(deps.preview.scrollTop + ch / 2);
    // 换窗前视口中心【实际显示】的源偏移：换窗后把它放回视口中心（见 restoreAfterSwap）。有内容 = 命中块；
    // 块间隙 = 上下块插值；紧邻窗口边缘（半个视口内）= 边缘块的端点；再远才是空白 spacer（-1）。
    // 不能只在 inVc 时才取：块间隙里若退回骨架估算，归位会按估算值挪动视口（实测滚过标题间距时跳 78–151px）。
    const anchorOff = deps.previewYToOffDom(deps.preview.scrollTop + ch / 2);
    syncPolicy.takeShift("pv");                                   // 从此刻起累计用户滚过的距离
    if (inVc && !(deps.winStart >= 0 && (targetOff < deps.winStart - 500 || targetOff > deps.winEnd + 500))) { winLazyRetries = 0; deps.tr("lazy-skip", () => ({ targetOff, winStart: deps.winStart, winEnd: deps.winEnd, inVc })); return; } // 视口已有内容且骨架目标一致，无需懒解析
    if (inVc && deps.winStart >= 0 && (targetOff < deps.winStart - 500 || targetOff > deps.winEnd + 500)) {
      // 视口有内容但骨架说目标在窗外（骨架/实际错位）→ 主动按骨架目标换窗（去盖住目标）。换窗后照常归位：
      // 用户正在看的内容若也落在新区里就原样放回视口中心（这次换窗对用户不可见）。
      return renderWindowLazyAtOff(targetOff, () => restoreAfterSwap(anchorOff, targetOff));
    }
    const cLine = deps.lineOfOffset(targetOff);
    const visibleLines = Math.max(20, Math.round(ch / deps.scrollSync.editorLH));
    const halfWin = Math.min(200, Math.round(visibleLines * 2)); // 预览驱动用较小窗口(~4视口)：parse 快、拖动跟手少空白；编辑器驱动走 renderWindow 用 ~6 视口
    const a0 = ls[Math.max(0, cLine - halfWin)] || 0;
    const b0 = (cLine + halfWin + 1 < ls.length) ? ls[cLine + halfWin + 1] : ev.length;
    const wb = deps.expandToBlockBounds(ev, a0, b0);
    deps.winRenderActive++;
    try {
      const g = ++deps.renderPipeline.renderGen;
      const { html, offsets } = await deps.runWindowPipeline(ev, wb.start, wb.end);
      if (g !== deps.renderPipeline.renderGen) return;
      await scrollAnchoringOff(deps.preview, () => { // 换窗期间关掉浏览器的滚动锚定（否则视口会跟着 spacer 边缘走，见 anchoring.mjs）
        deps.winStart = wb.start; deps.winEnd = wb.end; deps.srcBlockOffsets = offsets;
        deps.previewVirtualization.vContent.innerHTML = "";
        deps.mountSliceBlocks(html, offsets, "append", wb.end); // 复用：标记+挂 vContent+实测回填+更新 spacer
        restoreAfterSwap(anchorOff, targetOff);                 // 同一个任务里归位：见函数注释
      });
      if (g !== deps.renderPipeline.renderGen) return;
      deps.scrollSync.scrollSrc = "preview"; // renderWindowLazy 只在 preview 驱动触发(preview scroll 监听 scrollSync.scrollSrc!=="editor")，须保持 preview 驱动状态：preview scroll→preview→editor(editor 跟重定位)，editor scroll→scrollSync.scrollSrc="preview"→不触发 editor→preview。旧设"editor"会让 editor(被 preview→editor 推着滚)的 scroll 事件触发 editor→preview，把 preview 反向拉回 editor 位置(content)=跳回。
      deps.updateWindowPos(cLine);
      deps.tr("lazy-mount", () => ({ anchorOff, targetOff, st: Math.round(deps.preview.scrollTop), winStart: deps.winStart, winEnd: deps.winEnd }));
    } catch (e) { console.log("renderWindowLazy", e); } finally { deps.winRenderActive--; }
  }
  // 视口中心是否落在已挂内容的范围里：首块顶到最后一块底之间。块间隙（标题前后的 margin，几十像素）也算——
  // 旧判定要求中心落在某个块的内部，滚过标题间距时就会被当成"空白"而重新换窗。
  function centerInWindow(midAbs) {
    const kids = deps.previewVirtualization.vContent ? deps.previewVirtualization.vContent.children : null;
    if (!kids || !kids.length) return false;
    const first = kids[0].getBoundingClientRect(), last = kids[kids.length - 1].getBoundingClientRect();
    return midAbs >= first.top && midAbs < last.bottom;
  }
  let winLazyRetries = 0; // 换窗后复查的连续重试次数（见 scheduleLazyRecheck）
  function scheduleWindowLazyParse(fromRecheck) {
    if (!fromRecheck) winLazyRetries = 0;     // 外部（滚动处理器 / 点击流程）主动要求 → 重新计数
    if (deps.winLazyRaf) return;
    deps.winLazyRaf = requestAnimationFrame(() => { deps.winLazyRaf = 0; renderWindowLazy(); });
  }
  // 换窗后的"内容归位"（只用于预览驱动的换窗；编辑器侧的换窗——暂停期懒解析、拖滑块、点击——照旧只挂内容不定位）。
  // 为什么需要：换窗 = 替换 vContent + 改 spacer 高度，新布局里"换窗前视口中心的那块内容"未必还在原来的 Y
  // （上方占位高度在骨架估高与实测之间变化，实测一次差 500 多像素）。关掉浏览器滚动锚定后 scrollTop 原地不动，
  // 于是视口里显示的内容会整体错开——用户看到的是"内容跳了一下"。旧实现对此无能为力：它按【换窗后】的视口中心
  // 重测再定位，等于原地不动；而浏览器锚定开着时更糟：视口落在 spacer 里就跟着窗口边缘走（trace 实测单次 3–6k px、
  // 可连续 4 次），换一次窗视口跑一次，跑出来的 scroll 事件再触发下一次换窗，级联成"预览一路跑偏 / 停在空白上"
  //（BUG-178 的失控链、BUG-180 都是它的化身），全靠假暂停"碰巧"续上懒解析。
  // 现在：换窗前记下视口中心实际显示的源偏移（空白时用骨架映射的目标偏移），挂完【在同一个任务里】把它放回视口
  // 中心，并加上用户在解析期间滚过的距离。必须在同一个任务里：此刻滚动锚定关着（不会与浏览器的补偿叠加）、新内容
  // 已经布局、还没到下一次绘制——不会出现"先按新布局画出一帧、下一帧再跳回去"的中间状态（隔两帧归位时实测被
  // 连续滚动测试采样到：内容先前进 700 字符再退回）。用户正在看的内容不动，挪动的只是骨架估高与实测之差
  //（表现为滚动条滑块跳一下）。暂停契约期间不定位（静置后 settle 统一对齐）。
  function restoreAfterSwap(anchorOff, fallbackOff) {
    const pv = deps.preview, ch = pv.clientHeight || 600;
    const off = anchorOff >= 0 ? anchorOff : fallbackOff;
    const s = syncPolicy.takeShift("pv");                   // 只认带原生输入的 scroll：回声 / 外来滚动不算
    const mayWrite = !syncPolicy.paused && !syncPolicy.dragging;
    const y = off >= 0 ? deps.previewOffsetToY(off) : null; // 实测 Y（off 已在窗口外时夹到窗口边缘的块）
    let wrote = false, want = null;
    if (mayWrite && y != null && isFinite(y)) {
      want = Math.max(0, y - ch / 2 + s);
      if (Math.abs(want - pv.scrollTop) > 1) { deps.setPvScroll(want); wrote = true; }
    }
    deps.tr("lazy-restore", () => ({ anchor: anchorOff >= 0 ? "hit" : (off >= 0 ? "skel" : "none"), off, userShift: Math.round(s), st: Math.round(pv.scrollTop), want: want == null ? null : Math.round(want), wrote, paused: syncPolicy.paused }));
    scheduleLazyRecheck(deps.renderPipeline.renderGen);
  }
  // 归位之后隔两帧复查：视口中心仍未被已挂块覆盖、且此刻仍该由预览侧负责挂内容（编辑器不是锚，见
  // syncPolicy.pvLazyAllowed）→ 围绕新位置再换一次窗。不等后续 scroll 事件来触发（回声事件未必再触发预览侧
  // 懒解析——BUG-178 之前这个级联靠假暂停"碰巧"续上）。上限 3 次：解析一窗 ~150ms；到顶仍不覆盖就停
  //（比如那一带根本没有块），由后续滚动兜底。
  function scheduleLazyRecheck(g) {
    requestAnimationFrame(() => requestAnimationFrame(() => {
      if (g !== deps.renderPipeline.renderGen) return;
      const pv = deps.preview, ch = pv.clientHeight || 600, mid = pv.getBoundingClientRect().top + ch / 2;
      if (centerInWindow(mid)) { winLazyRetries = 0; return; }
      if (!syncPolicy.pvLazyAllowed(performance.now()) || winLazyRetries >= 3) { deps.tr("lazy-recheck-stop", () => ({ tries: winLazyRetries })); return; }
      winLazyRetries++;
      deps.tr("lazy-recheck", () => ({ tries: winLazyRetries, st: Math.round(pv.scrollTop), winStart: deps.winStart, winEnd: deps.winEnd }));
      scheduleWindowLazyParse(true);
    }));
  }
  // BUG-166v：拖滑块（editor 驱动）时的懒解析——解析目标取【编辑器中心 off】而非 preview 当前位
  //（preview 还没被推、停在旧段，旧 renderWindowLazy 会反复解析旧段永远追不上）。解析完不定位
  // preview（推 preview 由 syncAnchors 的 editor→preview 精确路径负责），只换窗+更新 winStart/winEnd。
  async function renderWindowLazyAtEditor() {
    if (!deps.winSkel.length || !deps.previewVirtualization.vContent) return;
    const ls = deps.scrollSync.editorLineStarts;
    if (!ls.length) return;
    const center = deps.editor.scrollTop + deps.editor.clientHeight / 2;
    const off = deps.editorYToOff(center);
    if (off < 0) return;
    return renderWindowLazyAtOff(off);
  }
  // BUG-175：编辑器侧暂停期（大步跳动）的懒解析——按【编辑器中心】换窗，rAF 节流。
  // 不能用 scheduleWindowLazyParse（→ renderWindowLazy 以 preview 当前位选段）：大步跳动后 preview 仍停在上一跳的旧段、
  // 视口内容覆盖完好，renderWindowLazy 直接 lazy-skip，窗口永远追不上编辑器 → settle 的覆盖判定
  // edOff∈[winStart,winEnd] 永不成立 → 预览从此不再对齐（直到点击触发 sbFinishAlign 才恢复）。
  let winLazyEdRaf = 0;
  function scheduleEditorLazyParse() {
    if (winLazyEdRaf) return;
    winLazyEdRaf = requestAnimationFrame(() => { winLazyEdRaf = 0; renderWindowLazyAtEditor(); });
  }
  // BUG-166y：按【指定源 off】换窗（骨架估算的"比例落点"不准时，让窗口主动去盖住目标 off，
  // 而非等视口中心恰好落在旧窗内容上——renderWindowLazy 的 inVc 判定在骨架偏移后会误判
  // "已覆盖"而永远不换段）。renderWindowLazyAtEditor 与预览比例定位都走这里。
  async function renderWindowLazyAtOff(off, afterSwap) {
    if (!deps.winSkel.length || !deps.previewVirtualization.vContent) return;
    const ls = deps.scrollSync.editorLineStarts;
    if (!ls.length || off < 0) return;
    const cLine = deps.lineOfOffset(off);
    const ch = deps.preview.clientHeight || 600;
    const visibleLines = Math.max(20, Math.round(ch / deps.scrollSync.editorLH));
    const halfWin = Math.min(300, Math.round(visibleLines * 3));
    const ev = deps.editor.value;
    const a0 = ls[Math.max(0, cLine - halfWin)] || 0;
    const b0 = (cLine + halfWin + 1 < ls.length) ? ls[cLine + halfWin + 1] : ev.length;
    if (a0 <= deps.winStart && b0 >= deps.winEnd) { deps.tr("lazy-at-skip", () => ({ off, winStart: deps.winStart, winEnd: deps.winEnd })); return; } // 当前窗已覆盖，无需重解析
    deps.tr("lazy-at", () => ({ off, a0, b0 }));
    const wb = deps.expandToBlockBounds(ev, a0, b0);
    deps.winRenderActive++;
    try {
      const g = ++deps.renderPipeline.renderGen;
      const { html, offsets } = await deps.runWindowPipeline(ev, wb.start, wb.end);
      if (g !== deps.renderPipeline.renderGen) return;
      await scrollAnchoringOff(deps.preview, () => { // 同 renderWindowLazy：换窗期间关掉浏览器的滚动锚定
        deps.winStart = wb.start; deps.winEnd = wb.end; deps.srcBlockOffsets = offsets;
        deps.previewVirtualization.vContent.innerHTML = "";
        deps.mountSliceBlocks(html, offsets, "append", wb.end);
        if (afterSwap) afterSwap();  // 预览驱动的换窗：挂完在同一个任务里做内容归位（编辑器侧的调用方不传）
      });
      if (g !== deps.renderPipeline.renderGen) return;
      deps.updateWindowPos(cLine);
    } catch (e) { console.log("renderWindowLazyAtOff", e); } finally { deps.winRenderActive--; }
  }
  function renderVisible() {
    if (!deps.previewVirtualization.vblocks.length || !deps.previewVirtualization.vContent) return;
    const st = deps.preview.scrollTop;
    const ch = deps.preview.clientHeight || 600;
    const buf = 320;
    let s = 0;
    while (s < deps.previewVirtualization.vblocks.length && deps.previewVirtualization.vprefix[s + 1] <= st - buf) s++;
    let e = s;
    while (e < deps.previewVirtualization.vblocks.length && deps.previewVirtualization.vprefix[e] < st + ch + buf) e++;
    if (e <= s) e = Math.min(deps.previewVirtualization.vblocks.length, s + 1);
    if (s === deps.previewVirtualization.vRangeStart && e === deps.previewVirtualization.vRangeEnd) return;
    deps.previewVirtualization.vRangeStart = s; deps.previewVirtualization.vRangeEnd = e;
    scrollAnchoringOff(deps.preview, () => { // 换可见块 + 改 spacer = 换窗，关掉浏览器的滚动锚定（见 anchoring.mjs）
      deps.previewVirtualization.vSpacerTop.style.height = (isFinite(deps.previewVirtualization.vprefix[s]) ? deps.previewVirtualization.vprefix[s] : 0) + "px"; // BUG-166x
      deps.previewVirtualization.vContent.innerHTML = "";
      const frag = document.createDocumentFragment();
      for (let i = s; i < e; i++) frag.appendChild(deps.previewVirtualization.vblocks[i].cloneNode(true));
      deps.previewVirtualization.vContent.appendChild(frag);
      deps.previewVirtualization.vSpacerBottom.style.height = (isFinite(deps.previewVirtualization.vprefix[deps.previewVirtualization.vblocks.length] - deps.previewVirtualization.vprefix[e]) ? (deps.previewVirtualization.vprefix[deps.previewVirtualization.vblocks.length] - deps.previewVirtualization.vprefix[e]) : 0) + "px"; // BUG-166x
    });
    // 先缩放超长公式（会改变其高度），再实测块高度，避免高度缓存失真
    deps.wrapDisplayMath(deps.previewVirtualization.vContent);
    // 实测可见块高度并回填缓存，修正滚动条
    let changed = false;
    const kids = deps.previewVirtualization.vContent.children;
    for (let k = 0; k < kids.length; k++) {
      const idx = s + k;
      const h = kids[k].offsetHeight;
      if (h && Math.abs(h - deps.previewVirtualization.vheights[idx]) > 1) { deps.previewVirtualization.vheights[idx] = h; changed = true; }
    }
    if (changed) {
      deps.vRecomputePrefix();
      deps.previewVirtualization.vSpacerTop.style.height = (isFinite(deps.previewVirtualization.vprefix[s]) ? deps.previewVirtualization.vprefix[s] : 0) + "px"; // BUG-166x
      deps.previewVirtualization.vSpacerBottom.style.height = (isFinite(deps.previewVirtualization.vprefix[deps.previewVirtualization.vblocks.length] - deps.previewVirtualization.vprefix[e]) ? (deps.previewVirtualization.vprefix[deps.previewVirtualization.vblocks.length] - deps.previewVirtualization.vprefix[e]) : 0) + "px"; // BUG-166x
    }
    syncPolicy.swap(performance.now()); // 同 updateWindowSpacers：vContent / spacer 换过，随后的滚动锚定位移算 swap
    // 高亮可见代码块（已可见，无需懒加载）
    if (window.hljs) {
      deps.previewVirtualization.vContent.querySelectorAll("pre code:not([data-hl])").forEach((el) => {
        el.setAttribute("data-hl", "1");
        try { hljs.highlightElement(el); } catch (e) { swallow("renderVisible#1", e); }
      });
    }
    const at = deps.activeTab();
    // HTML 模式：渲染可见区的 $...$ 数学公式
    if (at && at.type === "html") deps.renderMathAuto(deps.previewVirtualization.vContent);
    if (deps.isTauri && at) resolveImages(deps.previewVirtualization.vContent, at.dir || "");
    deps.buildPreviewBlockY(); // 测预览块顶 Y（非虚拟化每次渲染测一次缓存；虚拟化用 vprefix，此处空操作）
    if (deps.searchBar && !deps.searchBar.hidden) deps.highlightPreview();
    deps.syncViewerWindows();   // mermaid 查看器 live update：推送对应块的新 SVG
  }
  function scheduleRenderVisible() {
    if (deps.previewVirtualization.vScrollRaf) return;
    deps.previewVirtualization.vScrollRaf = requestAnimationFrame(() => { deps.previewVirtualization.vScrollRaf = 0; renderVisible(); });
  }

  // 把容器内指向本地文件的 <img>（相对路径）按 .md 所在目录解析为 base64 data URL。
  function resolveImages(root, dir) {
    root.querySelectorAll("img").forEach((img) => {
      let src = img.getAttribute("src") || "";
      if (!src || /^(data:|https?:|blob:|asset:)/i.test(src)) return; // 已是可用源
      // marked 会把图片 URL 中的非 ASCII（如中文文件夹名 未命名_images）percent-encode 成 %E6%9C%AA…
      // 直接当 fs 路径读会与真实 UTF-8 文件名不匹配 → 读不到。先 decodeURIComponent 还原 UTF-8 再拼路径。
      try { src = decodeURIComponent(src); } catch (e) { swallow("resolveImages#1", e); }
      // 绝对路径（Unix / 开头 或 Windows 盘符 X:）直接用；相对路径按文档目录拼。
      // 草稿标签（未保存、dir 为空）拖入的图片是绝对路径，仍可读取渲染；
      // 此时相对路径无法解析则跳过，避免拼成 "/pic.png" 误读根路径（见 BUG-033）。
      const isAbs = src.charAt(0) === "/" || /^[A-Za-z]:[\\/]/.test(src);
      if (!isAbs && !dir) return;
      const abs = isAbs ? src : dir + "/" + src;
      // 前端扩展名白名单（S1，与后端 magic-byte 校验互为纵深防御）：
      // 非图片扩展名直接跳过，避免把 <img src="/etc/passwd"> 这类引用发给后端读取。
      if (!/\.(png|jpe?g|gif|webp|bmp|svg|ico|tiff?|avif|heic)$/i.test(abs)) return;
      // imgCache[abs] 缓存 Promise<dataURL|null>：首次 invoke 创建，后续 render 的 img 共享同一 Promise。
      // 用 Promise 而非 null 标记：双击打开等场景连触多次 render(loadTab 的 rAF + init 的 rAF/setTimeout),
      // innerHTML 替换使旧 img 脱离 DOM；旧 invoke 回调只设旧 img(无效)，新 img 因 null 标记被跳过 → 首次不显示(BUG-076)。
      // 改 Promise 后，每个 img 各自 .then 拿同一结果设自身 src(isConnected 守卫防脱离 DOM 的旧 img)。
      if (!deps.imgCache.has(abs)) {
        deps.imgCacheSet(abs, deps.invoke("read_image_data_url", { path: abs })
          .then((url) => {
            if (typeof url === "string" && url.indexOf("data:") === 0) return url;
            deps.imgCache.delete(abs); return null; // 失败/非图片：清缓存允许下次重试
          })
          .catch(() => { deps.imgCache.delete(abs); return null; }));
      }
      Promise.resolve(deps.imgCacheGet(abs)).then((url) => { if (url && img.isConnected) img.src = url; });
    });
  }

  function scheduleRender() {
    deps.markDirty();
    clearTimeout(deps.renderTimer);
    // 大文档全量解析较重，用更长防抖避免连击卡顿；小文档保持 120ms 灵敏。
    const delay = deps.editor.value.length > 60000 ? 450 : 120;
    deps.renderTimer = setTimeout(deps.render, delay);
    deps.saveDraft();
  }

  return { buildWinSkelByLines, winPrefixOf, winYToOff, winOffToY, winSetup, winMeasuresFill, updateWindowSpacers, scheduleWindowLazyParse, renderWindowLazyAtEditor, scheduleEditorLazyParse, renderVisible, scheduleRenderVisible, resolveImages, scheduleRender };
}
