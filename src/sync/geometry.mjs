// SPDX-License-Identifier: Apache-2.0
//
// 同步滚动用到的几何映射：预览 Y ↔ 源偏移、编辑器 Y ↔ 源偏移，以及它们的缓存（预览块顶 Y、细粒度 Y 缓存、
// 源码行表、编辑器行高）。
//
// 从 src/sync/index.mjs 抽出（改造路线 reports/06 阶段 3.5），函数体逐字未改。index.mjs 留下"什么时候同步、被哪道闸
// 拦下"（策略与接线），src/sync/policy.mjs 是纯逻辑状态机，这里只有"某个屏幕位置对应哪个源偏移 / 某个源偏移在屏幕
// 的哪里"（几何）。全部依赖 DOM / CodeMirror 实测，不是纯逻辑，不能在 node 里单测。
// 依赖全部显式列出（与 index.mjs 共用同一个 deps 对象），并一律经 deps.x 惰性访问（不在创建时求值）。
import { $ } from "../ui/dom.mjs";

export function createSyncGeometry(deps) {
  /* ---- 编辑↔预览 双向定位（点击 + 滚动同步）----
     预览侧用"块顶 Y"：非虚拟化时每次渲染测一次缓存（buildPreviewBlockY）；虚拟化时直接用 vprefix
     （虚拟化自维护、滚动时自动校正）。滚动只查缓存、零 DOM 测量 → 丝滑。代码块按行插值。 */
  let previewBlockY = [];
  let fineYCache = []; // 渲染时测的细粒度（块+li/tr）Y 缓存；滚动查它、零 DOM 测量（避免反馈，见 bug 2）
  let editorLineStarts = [0];   // 每个源码行的起始偏移（renderWindow 窗口边界 / lineOfOffset / updateWindowPos 用）
  let editorLH = 23.8;          // 编辑器实际行高（px，renderWindow 算可见行数用）
  let editorFontMeasured = false;
  // 量编辑器行高（隐藏 span，供 renderWindow 算可见行数/窗口大小）。字号取 #editor 当前计算值。
  function measureEditorFont() {
    let m = $("editor-measure");
    const fs = getComputedStyle(deps.editor).fontSize || "14px";
    if (!m) {
      m = document.createElement("span"); m.id = "editor-measure";
      m.style.cssText = "position:absolute;left:-9999px;top:0;visibility:hidden;white-space:pre;font-family:var(--mono);line-height:1.7;";
      document.body.appendChild(m);
    }
    m.style.fontSize = fs;
    m.textContent = Array(11).join("M\n"); editorLH = m.getBoundingClientRect().height / 10 || 23.8;
  }
  // 源码行起始偏移 + 每行折行数（等宽字体确定性：视觉行数=ceil(字数/每行字符数)）
  // 编辑器源码行起点偏移表（供 renderWindow 窗口边界 / lineOfOffset / updateWindowPos 用）。
  // CM 下像素↔偏移由 cm.posAtCoords/coordsAtPos 直接给（editorYToOff/offToEditorY），无需折行估算，
  // 故本函数不再算 visLineStart/editorCharsPerRow 等（旧 textarea 折行估算已随 Phase 4 移除）。
  function computeEditorMap() {
    if (!editorFontMeasured) { measureEditorFont(); editorFontMeasured = true; }
    const v = deps.editor.value;
    const ls = [0]; let i = 0;
    while ((i = v.indexOf("\n", i)) !== -1) ls.push(++i);
    editorLineStarts = ls;
  }
  // 预览块顶 Y：虚拟化用 vprefix（虚拟化自维护），非虚拟化每次渲染测一次（滚动不重测 → 丝滑）
  function pby(i) { const a = deps.vblocks.length ? deps.vprefix : previewBlockY; return a ? (a[i] || 0) : 0; }
  function pbyLen() { const a = deps.vblocks.length ? deps.vprefix : previewBlockY; return a ? a.length : 0; }
  function buildPreviewBlockY() {
    if (deps.vblocks.length) { fineYCache = []; return; }   // 虚拟化：由 vprefix 提供，无需测
    if (deps.winSkel.length && deps.vContent) {                  // 窗口化：由 winPrefix 提供全文，fineYCache 重建自 vContent（含 spacer 偏移）
      deps.winMeasuresFill(); deps.updateWindowSpacers();
      const pvTop = deps.preview.getBoundingClientRect().top, sts = deps.preview.scrollTop, baseY = deps.winPrefixOf(deps.winStart);
      const fine = [];
      const all = deps.vContent.querySelectorAll("[data-src-offset]");
      for (let i = 0; i < all.length; i++) {
        const el = /** @type {HTMLElement} */ (all[i]);
        const o = parseInt(el.getAttribute("data-src-offset") || "", 10);
        if (isNaN(o)) continue;
        const en = parseInt(el.getAttribute("data-src-end") || "", 10);
        const r = el.getBoundingClientRect();
        fine.push({ off: o, end: isNaN(en) ? null : en, top: baseY + (r.top - pvTop + sts), h: r.height });
      }
      fineYCache = fine; previewBlockY = [];
      return;
    }
    if (!deps.srcBlockOffsets.length) { previewBlockY = []; fineYCache = []; return; }
    const pvTop = deps.preview.getBoundingClientRect().top, sts = deps.preview.scrollTop;
    const arr = [], kids = deps.preview.children;
    for (let i = 0; i < kids.length && i < deps.srcBlockOffsets.length; i++) {
      const r = kids[i].getBoundingClientRect();
      arr.push(r.top - pvTop + sts);
    }
    previewBlockY = arr;
    // 细粒度 Y 缓存：所有 data-src-offset 单元（块 + li/tr）的 (off,end,top,h)；滚动查它，零 DOM 测量
    const fine = [];
    const all = deps.preview.querySelectorAll("[data-src-offset]");
    for (let i = 0; i < all.length; i++) {
      const el = /** @type {HTMLElement} */ (all[i]);
      const o = parseInt(el.getAttribute("data-src-offset") || "", 10);
      if (isNaN(o)) continue;
      const en = parseInt(el.getAttribute("data-src-end") || "", 10);
      const r = el.getBoundingClientRect();
      fine.push({ off: o, end: isNaN(en) ? null : en, top: r.top - pvTop + sts, h: r.height });
    }
    fineYCache = fine;
  }
  function blockIsCode(bs) { return deps.editor.value.slice(bs, bs + 3) === "```"; }
  function previewYToOff(y) { // 预览内容 Y → 源偏移（优先 fineYCache 实测细粒度，回退块顶分段线性）
    if (fineYCache.length) {
      let best = null;
      for (let i = 0; i < fineYCache.length; i++) {
        const u = fineYCache[i];
        if (y >= u.top && y < u.top + u.h) {
          if (!best || u.off > best.off || (u.off === best.off && u.end != null && best.end == null)) best = u;
        }
      }
      if (best) {
        const frac = best.h > 0 ? Math.max(0, Math.min(1, (y - best.top) / best.h)) : 0;
        return best.end != null ? Math.round(best.off + frac * (best.end - best.off)) : best.off;
      }
    }
    if (deps.winSkel.length) return deps.winYToOff(y); // 窗口化：fineYCache 未覆盖（窗口外）→ 全文骨架映射
    const n = pbyLen(); if (!n || !deps.srcBlockOffsets.length) return -1;
    if (y <= pby(0)) return deps.srcBlockOffsets[0] || 0;
    if (y >= pby(n - 1)) return deps.srcBlockOffsets[deps.srcBlockOffsets.length - 1] || deps.editor.value.length;
    let lo = 0, hi = n - 1;
    while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (pby(mid) <= y) lo = mid; else hi = mid - 1; }
    const bi = lo, top = pby(bi), bot = bi + 1 < n ? pby(bi + 1) : top;
    const frac = bot > top ? (y - top) / (bot - top) : 0;
    const bs = deps.srcBlockOffsets[bi], be = bi + 1 < deps.srcBlockOffsets.length ? deps.srcBlockOffsets[bi + 1] : deps.editor.value.length;
    return Math.round(bs + frac * (be - bs));
  }
  function offToPreviewY(off) { // 源偏移 → 预览内容 Y（优先 fineYCache 实测细粒度，回退块顶+字符比/行比）
    if (deps.winSkel.length) { // 窗口化：窗口外钳到窗口内（vContent 覆盖，走下方 fineYCache/pby 实测），不回退骨架 winOffToY（否则视口落空白 spacer）
      if (off < deps.winStart) off = deps.winStart;
      else if (off > deps.winEnd) off = deps.winEnd;
    } else if (deps.winStart >= 0 && deps.srcBlockOffsets.length) {
      off = Math.max(deps.srcBlockOffsets[0], Math.min(deps.srcBlockOffsets[deps.srcBlockOffsets.length - 1], off)); // 旧窗口钳（无骨架时防越界）
    }
    if (fineYCache.length) {
      let best = null;
      for (let i = 0; i < fineYCache.length; i++) {
        const u = fineYCache[i];
        if (u.off <= off && (u.end == null || off < u.end)) {
          if (!best || u.off > best.off || (u.off === best.off && u.end != null && best.end == null)) best = u;
        }
      }
      if (best) {
        const frac = (best.end != null && best.end > best.off && best.h > 0) ? (off - best.off) / (best.end - best.off) : 0;
        return best.top + frac * best.h;
      }
    }
    const n = pbyLen(); if (!n || !deps.srcBlockOffsets.length) return null;
    let lo = 0, hi = deps.srcBlockOffsets.length;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (deps.srcBlockOffsets[mid] <= off) lo = mid + 1; else hi = mid; }
    const bi = Math.max(0, lo - 1);
    if (bi >= n) return pby(n - 1);
    const top = pby(bi), bot = bi + 1 < n ? pby(bi + 1) : top;
    const bs = deps.srcBlockOffsets[bi], be = bi + 1 < deps.srcBlockOffsets.length ? deps.srcBlockOffsets[bi + 1] : deps.editor.value.length;
    let frac;
    if (blockIsCode(bs)) {                     // 代码块行高均匀：按源码行号比例（精确到行）
      const tl = deps.editor.value.slice(bs, be).split("\n").length;
      const cl = deps.editor.value.slice(bs, off).split("\n").length;
      frac = tl > 1 ? (cl - 1) / (tl - 1) : 0;
    } else frac = be > bs ? (off - bs) / (be - bs) : 0;
    return top + frac * (bot - top);
  }
  // 编辑点击→预览：优先 DOM 实测（精确到 li/tr/块顶），回退 offToPreviewY（虚拟化未挂载）。
  // 复用 BUG-057 的 data-src-offset/data-src-end 标记；点击低频，querySelectorAll 一次可接受。
  function previewOffsetToY(off) {
    const all = deps.preview.querySelectorAll("[data-src-offset]");
    let best = null, bestSt = -1;
    for (let i = 0; i < all.length; i++) {
      const el = /** @type {HTMLElement} */ (all[i]);
      const st = parseInt(el.getAttribute("data-src-offset") || "", 10);
      if (isNaN(st) || st > off) continue;
      const en = parseInt(el.getAttribute("data-src-end") || "", 10);
      if (!isNaN(en) && off >= en) continue;
      if (st > bestSt) { bestSt = st; best = el; }   // st 最大 = 最细单元（li/tr 起点比父块靠后）
    }
    if (best) {
      const pvRect = deps.preview.getBoundingClientRect();
      const r = best.getBoundingClientRect();
      let y = r.top - pvRect.top + deps.preview.scrollTop;  // 单元顶的预览内容 Y
      const en = parseInt(best.getAttribute("data-src-end") || "", 10);
      if (!isNaN(en) && en > bestSt && r.height > 0) {  // li/tr：单元内字符比微调（小单元近似线性）
        y += ((off - bestSt) / (en - bestSt)) * r.height;
      }
      return y;
    }
    return offToPreviewY(off);
  }
  // 预览内容 Y → 源偏移（DOM 实测：elementFromPoint 命中该 Y 的最细单元；精确且 cheap）
  function previewYToOffDom(contentY) {
    const pvRect = deps.preview.getBoundingClientRect();
    const viewY = contentY - deps.preview.scrollTop + pvRect.top; // 内容 Y → 视口 Y
    // 水平多点探测：#preview 是 <article> 自带左右 padding，固定 left+8 落 padding → elementFromPoint 命中
    // #preview 自身(无 data-src-offset，closest 向上找祖先也无)→ 全程返 -1 → 回退 previewYToOff(骨架/fineYCache，
    // content 单大块估高抖动)→ editor 跳。改在中/1/4/3/4 探测，越过 padding 命中真实内容块；右 3/4 仍避滚动条。
    const xs = [pvRect.left + pvRect.width / 2, pvRect.left + pvRect.width * 0.25, pvRect.left + pvRect.width * 0.75];
    for (let xi = 0; xi < xs.length; xi++) {
      const el = document.elementFromPoint(xs[xi], viewY);
      if (!el) continue;
      const unit = el.closest("[data-src-offset]");
      if (unit && unit !== deps.preview && deps.preview.contains(unit)) {
        const r = unit.getBoundingClientRect();
        const st = parseInt(unit.getAttribute("data-src-offset") || "", 10);
        if (!isNaN(st)) {
          const en = parseInt(unit.getAttribute("data-src-end") || "", 10);
          const frac = r.height > 0 ? Math.max(0, Math.min(1, (viewY - r.top) / r.height)) : 0;
          return (!isNaN(en) && en > st) ? st + frac * (en - st) : st;
        }
      }
    }
    // 几何回退：块间隙(段落 margin)elementFromPoint 全落空 → 旧返 -1 回退骨架(估高抖→editor 跳)。
    // 实测各 [data-src-offset] 块 Y：含 viewY 的最细块内插值；间隙则上下块跨段线性插值。永不回退骨架，保证 off 单调。
    const all = deps.preview.querySelectorAll("[data-src-offset]");
    let hit = null, above = null, below = null;
    for (let i = 0; i < all.length; i++) {
      const r = all[i].getBoundingClientRect();
      if (r.height <= 0) continue;
      const st = parseInt(all[i].getAttribute("data-src-offset") || "", 10);
      if (isNaN(st)) continue;
      const enRaw = parseInt(all[i].getAttribute("data-src-end") || "", 10);
      const rec = { st, en: (!isNaN(enRaw) && enRaw > st) ? enRaw : null, top: r.top, bot: r.bottom, h: r.height };
      if (viewY >= r.top && viewY < r.bottom) { if (!hit || st > hit.st) hit = rec; }
      else if (r.top <= viewY) { if (!above || r.top > above.top) above = rec; }
      else { if (!below || r.top < below.top) below = rec; }
    }
    if (hit) { const f = hit.h > 0 ? (viewY - hit.top) / hit.h : 0; return hit.en != null ? hit.st + f * (hit.en - hit.st) : hit.st; }
    // 这个回退只为【块间隙】（段落 margin，几十像素）而设。视口中心离最近的已挂块超过半个视口 = 它落在空白
    // spacer 里（预览跳到了未挂载的区段），不是间隙：返 -1 交给调用方（同步走覆盖闸跳过、settle 判未覆盖、
    // renderWindowLazy 不重定位）。旧写法夹到最近块的边界——窗口边缘的偏移看上去"在窗口内"，于是 editor 被
    // 拉到窗口边缘（实测预览在 43% 夀、编辑器被拉到 1.2% 处），settle 也会拿这个假位置去对齐。
    const far = deps.preview.clientHeight / 2;
    if (above && below) {
      if (below.top - above.bot > far) return -1;
      const aEnd = above.en != null ? above.en : above.st; const span = below.top - above.bot; const f = span > 0 ? (viewY - above.bot) / span : 0; return aEnd + f * (below.st - aEnd);
    }
    if (above) return viewY - above.bot <= far ? (above.en != null ? above.en : above.st) : -1;
    if (below) return below.top - viewY <= far ? below.st : -1;
    return -1; // 无任何已挂载块（虚拟化未挂载/空预览）→ 调用方回退
  }
  function editorYToOff(y) { // 编辑器像素 Y → 源偏移（CM：posAtCoords 像素级精确）
    if (!deps.cm) return 0;
    const sd = deps.cm.scrollDOM, rect = sd.getBoundingClientRect();
    const vy = rect.top + (y - sd.scrollTop);
    let pos = deps.cm.posAtCoords({ x: rect.left + 8, y: vy });
    if (pos == null) pos = deps.cm.posAtCoords({ x: rect.left + 30, y: vy }); // 左 padding 内偶发 null -> 试文本区
    return pos == null ? -1 : pos;
  }
  function offToEditorY(off) { // 源偏移 -> 编辑器像素 Y
    if (!deps.cm) return 0;
    // BUG-184：previewYToOffDom 给的是小数偏移；小数部分一旦越过行尾，CM 内部按双向文本顺序查行会抛
    // "Index out of range"（未捕获，v3.0.0 的全局兜底会把它弹给用户）。CM 的接口只认整数位置：先取整。
    if (!isFinite(off)) return -1;
    const clamped = Math.max(0, Math.min(Math.round(off), deps.cm.state.doc.length));
    const sd = deps.cm.scrollDOM;
    // lineBlockAt 高度树 Y（单调稳定，已 webkit 实测；屏外也准）：用于交叉校验 coordsAtPos
    let yL = -1;
    if (deps.cm.lineBlockAt) {
      const blk = deps.cm.lineBlockAt(clamped);
      if (blk && isFinite(blk.top)) {
        const frac = (blk.to > blk.from && blk.height > 0) ? (clamped - blk.from) / (blk.to - blk.from) : 0;
        yL = blk.top + frac * blk.height;
      }
    }
    const c = deps.cm.coordsAtPos(clamped);
    if (c) {
      const yC = c.top - sd.getBoundingClientRect().top + sd.scrollTop;
      // coordsAtPos 视口边/行边界偶发非单调 glitch(跳邻行，实测中间帧 +469px=18行)→ editor 先被推高再拉回=跳动。
      // lineBlockAt 校验：偏差≥1 块高(coordsAtPos 落到别的块)取 lineBlockAt；<1 块高(块内一致)取 coordsAtPos 像素精确(保对齐)。
      if (yL >= 0 && Math.abs(yC - yL) >= (deps.cm.lineBlockAt(clamped).height || 26)) return yL;
      return yC;
    }
    // 屏外（coordsAtPos null，CM 仅渲染视口±边距行）：lineBlockAt。旧版返 -1→预览驱动 editor 卡住(BUG-149 过度权衡)。
    // 安全：preview 驱动 scrollSrc="preview" 阻断 editor→preview 反拉；editor 跟到≈preview off，renderWindow 即便 reset 也居中同 off、不错位。
    if (yL >= 0) return yL;
    return -1;
  }

  return {
    measureEditorFont, computeEditorMap, buildPreviewBlockY, pbyLen, previewYToOff, offToPreviewY, previewOffsetToY, previewYToOffDom, editorYToOff, offToEditorY,
    get editorLineStarts() { return editorLineStarts; }, set editorLineStarts(v) { editorLineStarts = v; },
    get editorLH() { return editorLH; }, set editorLH(v) { editorLH = v; },
  };
}
