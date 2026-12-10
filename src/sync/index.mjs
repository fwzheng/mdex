// SPDX-License-Identifier: Apache-2.0
//
// 同步滚动：策略的接线（两个滚动处理器、锚点式同步 syncAnchors 与它的各道闸、静置对齐、自绘滚动条钩子、trace）。
//
// 从 src/app.js 抽出的模块（改造路线 reports/06 阶段 1.5）。依赖全部显式列出，并一律经 deps.x 惰性访问（不在创建时求值）：
// 可变状态不会在创建时被固化，也不依赖各段的抽取顺序。
// 规则本身在 src/sync/policy.mjs（纯逻辑状态机），几何映射（Y ↔ 源偏移）在 src/sync/geometry.mjs——同一个 deps 对象两边共用，
// 对外的函数名经本模块原样转出，调用方（app.js 及各模块的 deps）不必知道拆分。
import { swallow } from "../ui/swallow.mjs";
import { t } from "../i18n/index.mjs";
import { SYNC_TIMING as T } from "./timing.mjs";
import { syncPolicy as P } from "./policy.mjs";
import { createSyncGeometry } from "./geometry.mjs";

export function createScrollSync(deps) {
  const G = createSyncGeometry(deps); // 几何映射：previewOffsetToY / previewYToOffDom / editorYToOff / offToEditorY / buildPreviewBlockY …
  let scrollReset; // scrollend 之后复位方向标记的定时器。方向标记本身、暂停 / 锚侧、各侧用户输入与程序写入的时间戳都在状态机 P 里（src/sync/policy.mjs）
  // BUG-166w：预览点击定位后 preview 保持锚定直至 editor 的余波 scroll 全部落定。
  // editor 的 scroll 可能延迟 >600ms（WKWebView 平滑滚动），期间绝不用 editor→preview
  // 重推 preview（映射非完美互逆，重推必离开用户点击处）。pvAnchorUntil 之后恢复常规。
  // pvAnchorUntil（锚定窗截止时刻）= P.anchorUntil。
  let lastPvSnapSt = -1; // syncAnchors 预览驱动方向感知防抖：上次 preview 中心(判断前进/后退)
  let lastPreviewH = 0; // 上次预览 scrollHeight；图片/mermaid 等异步渲染改变高度会使 Y 缓存过期 → syncAnchors 检测变化则重测
  let imgLoadT = 0; // 图片 load 后重测 Y 缓存的防抖定时器
  // 锚点式滚动同步（替换原全局比例）：以各自中线偏移互映射；无锚点时回退比例
  let sbSyncRaf = 0, sbAligning = false; // 拖动中标志 = P.dragging（BUG-166v 自绘滚动条拖动）
  // ---- 同步滚动 trace（诊断面，标签 "sync"，默认关闭）----
  // 打开：window.__mdex.debug.enable("sync")（或 localStorage["md-debug"]="sync"）；导出：window.__mdex.dumpLog()。
  // 每个同步决策记一行：谁驱动、输入位置、映射结果、被哪道闸拦下。关闭时只有一次 Set.has；
  // 消息体是惰性函数，只有真要记录时才求值，且【只记此刻已经算好的数值、不做任何 DOM 测量】——
  // 滚动热路径里测量布局会触发 reflow 并反过来扰动同步（BUG-062/104 的老坑）。BUG-175 就是靠它定位的。
  const syncLog = MDEX_LOG.tag("sync");
  const tr = (ev, f) => syncLog.debug(() => ev + (f ? " " + JSON.stringify(MDEX_LOG.meta(f())) : ""));
  const dir = (src) => (src === deps.editor ? "ed>pv" : "pv>ed");
  function syncAnchors(src, dst) {
    const stop = (why, f) => tr("sync-stop " + dir(src) + " " + why, f);   // 每个提前 return 都带原因码，trace 里一眼看出被谁拦下
    if (!deps.syncScroll) return;
    // BUG-166v 豁免：自绘滚动条拖动中（sbDragging），editor 是用户手里拖着的锚——
    // editor→preview 方向放行（实时跟随）；其余方向仍守暂停契约（尤其 preview→editor 反向必须挡）。
    if (P.paused && !(P.dragging && src === deps.editor && dst === deps.preview)) return stop("drag-paused", () => ({ st: src.scrollTop })); // BUG-166j：惯性拖动暂停期零程序写入（settle 收尾先解除暂停再调）
    // BUG-166l（第9份日志 ED -102547）：用户拖【编辑器】后，懒解析已把预览内容换到编辑器所在段
    // 但预览【没滚】（契约不动它）——其视口显示的内容不再代表任何用户位置。此时任何途径的
    // preview→editor 都会把 editor 对到"预览视口正显示的内容"= 拉回。根治：preview→editor 方向
    // 只在【用户最近确实在操作预览】（lastPreviewUser 新鲜）时合法；预览静置超时后该方向彻底沉默。
    // （用户拖预览的收尾 pvSettleT 自己在新鲜窗口内先跑，不受影响。）
    if (src === deps.preview && dst === deps.editor && performance.now() - P.userAt.pv > T.pvStale) return stop("pv-user-stale", () => ({ age: Math.round(performance.now() - P.userAt.pv) }));
    if (deps.winRenderActive > 0 && src === deps.editor) return stop("win-render", () => ({ active: deps.winRenderActive })); // 窗口重渲期间冻结 editor→preview：replace vContent 时 previewOffsetToY 用半换 DOM 会错。preview→editor 不冻结：用 G.previewYToOffDom(实时旧 vContent DOM)+CM lineBlockAt，不依赖 preview 缓存；旧冻结致 renderWindowLazy async parse(~150ms)期间 editor 卡住不跟、preview 继续滚→parse 完成 curOff 大跳→editor 一次性追上=用户感"卡后大跳"。
    // 图片/mermaid/KaTeX 等异步渲染会撑高预览 → fineYCache/previewBlockY 过期（预览偏上、越往后越偏）→ 检测 scrollHeight 变化则重测
    if (deps.preview.scrollHeight !== lastPreviewH) { G.buildPreviewBlockY(); lastPreviewH = deps.preview.scrollHeight; }
    if (!G.pbyLen() && !deps.winSkel.length) { // 仅非窗口化且无块才比例回退；窗口化(winSkel 有)走下方锚点同步(vContent 未覆盖 eOff 则不推，绝不回退骨架/比例——否则把视口推到空白 spacer)
      const r = src.scrollTop / (src.scrollHeight - src.clientHeight || 1);
      const tgt = r * (dst.scrollHeight - dst.clientHeight);
      tr("sync-ratio " + dir(src), () => ({ tgt: Math.round(tgt) }));
      if (dst === deps.preview) markPvProg(() => { dst.scrollTop = tgt; }, tgt);   // BUG-166b：程序推 preview 须标记（带目标位置，其回声据此识别）
      else deps.markEdProg(() => { dst.scrollTop = tgt; }, tgt);               // BUG-166：程序推 editor 须标记
      return;
    }
    const center = src.scrollTop + src.clientHeight / 2;
    let y = null, eOff = null;
    if (src === deps.editor) {
      eOff = G.editorYToOff(center); if (eOff < 0) return stop("eOff<0", () => ({ center: Math.round(center) }));
      // BUG-166v：拖滑块实时跟随的覆盖闸——快速拖动时预览懒解析(~150ms/窗)跟不上，eOff 落在
      // 已挂窗口外；此时 previewOffsetToY 无覆盖元素会回退骨架估算(公式/代码段误差可达 24%)
      // → 一把推到底(pvMax)。未覆盖→跳过本帧（预览保持原位）+ 立刻按【编辑器中心】换窗解析
      //（旧 scheduleWindowLazyParse 按 preview 当前位选段——preview 还没被推、停在旧段，会
      // 反复解析旧段永远追不上），解析完成后续帧精确推——拖动中预览"分段跳跟"而非乱推。
      if (P.dragging && deps.winStart >= 0 && deps.winSkel.length && (eOff < deps.winStart || eOff > deps.winEnd)) {
        tr("sync-stop ed>pv sb-uncovered", () => ({ eOff, winStart: deps.winStart, winEnd: deps.winEnd }));
        deps.renderWindowLazyAtEditor();
        return;
      }
      // posAtCoords 异常校验：cm.lineBlockAtHeight 算视口真实行偏移范围(基于行块树，不依赖 hit-test，比 posAtCoords/
      // coordsAtPos 稳定——后两者 WKWebView 下都走 hit-test，深处可能同时异常使 coordsAtPos 守卫失效)。
      // eOff 出范围(±1 视口余量)→posAtCoords 把中段错映射成偏前/开头 off→previewOffsetToY 命中偏前块→预览跳开头→跳过本帧。
      if (deps.cm && deps.cm.lineBlockAtHeight) {
        const topOff = deps.cm.lineBlockAtHeight(deps.editor.scrollTop).from;
        const botOff = deps.cm.lineBlockAtHeight(deps.editor.scrollTop + deps.editor.clientHeight).from;
        if (eOff < topOff - deps.editor.clientHeight || eOff > botOff + deps.editor.clientHeight) return stop("pos-out-of-range", () => ({ eOff, topOff, botOff }));
      }
      y = G.previewOffsetToY(eOff);
    } // 用实时 DOM 实测（同点击路径），而非缓存插值 offToPreviewY（滚动/换窗口期间会失真）
    else {
      // 预览驱动→编辑器：优先实测 DOM 命中(previewYToOffDom，elementFromPoint 精确，不受骨架估高/缓存影响)，回退 G.previewYToOff(fineYCache/骨架)。
      // 骨架 winYToOff 在 content 大段(纯文本合并 <p>)估高偏差 + winMeasuresFill 把 lexer 切的"部分实测高"错回填给 \n\n 全块→偏→editor 跟到偏前位置被拉回(用户感"跳回")。
      let off = G.previewYToOffDom(center);
      if (off < 0) {
        if (deps.winRenderActive > 0) return stop("win-render"); // 重渲期间滚出旧 vContent→G.previewYToOff(fineYCache)可能 stale→跳过(editor 保持，下帧 vContent 更新后跟)，不卡后大跳
        off = G.previewYToOff(center);
      }
      // BUG-166k（第8份日志 ED -247962）：预览停在旧段（用户拖的是编辑器，懒解析没跟预览侧）
      // 时，任何途径触发的 preview→editor 都在用【旧段映射】反推 editor 位置，把用户刚拖好的
      // 编辑器一步拉回。覆盖闸：实测 off 必须落在已挂载窗口 [winStart,winEnd] 内才允许写
      // editor——旧段/未覆盖时跳过本帧（editor 保持，懒解析对准后自然恢复）。
      if (deps.winStart >= 0 && deps.winSkel.length && (off < deps.winStart || off > deps.winEnd)) return stop("pv-uncovered", () => ({ off, winStart: deps.winStart, winEnd: deps.winEnd }));
      y = G.offToEditorY(off);
      // offToEditorY：视口内 coordsAtPos 精确；屏外回退 cm.lineBlockAt(高度树，单调稳定)→ editor 始终跟随 preview，不卡。
      // 安全：preview 驱动 scrollSrc="preview" 阻断 editor→preview 反拉；editor 跟到≈preview off，renderWindow 即便 reset 也居中同 off、preview 不错位。
    }
    if (y == null || !isFinite(y) || y < 0) return stop("y-invalid", () => ({ y: String(y), eOff }));
    const max = dst.scrollHeight - dst.clientHeight;
    // 预览驱动→编辑器 方向感知防抖：preview 单向滚动时 editor 目标应同向；深度滚动测量(previewYToOffDom/coordsAtPos)
    // 偶发非单调 glitch / 平滑滚动追上后过冲→editor 跳动。记 preview 方向，目标相对 editor【实际位】反向>80px 判 glitch 跳过
    // (吸收抖动、editor 单调跟)；比 lastEdSnapSt(上次目标)更准——editor 实际位可能因平滑滚动偏离目标，比实际位才能捕真实回拉。
    // 真换向(用户反向滚)首帧 lastDir 仍同向→判 glitch 跳过一帧、次帧 lastDir 更新后放行(代价:反向起步延迟1帧，可接受)。
    if (src === deps.preview && dst === deps.editor) {
      const adv = lastPvSnapSt < 0 || center >= lastPvSnapSt - T.glitchTolerance; // preview 前进/静止(容 2px)
      const want = Math.max(0, Math.min(max || 0, y - dst.clientHeight / 2));
      const curEd = dst.scrollTop; // editor 实际当前位(可能因平滑滚动偏离上次目标)
      if (adv && want < curEd - T.glitch) { lastPvSnapSt = center; return stop("glitch-back", () => ({ want: Math.round(want), curEd: Math.round(curEd) })); }
      if (!adv && want > curEd + T.glitch) { lastPvSnapSt = center; return stop("glitch-fwd", () => ({ want: Math.round(want), curEd: Math.round(curEd) })); }
      // BUG-166f：真机日志 ED -173616——快速拖动中 renderWindowLazy 的旧段偏移把 editor 反向
      // 大步拉回。80px 防抖挡不住 stale 大步（平滑滚动中 editor 实际位落后目标很多，curEd
      // 判据失真）。硬上限：与 preview 前进方向相反、超过 1 视口的 editor 位移一律放弃本帧。
      // 正常跟随时 editor 与 preview 同向单调；反向 >1 视口只可能是 stale 目标或用户反向起步
      // （后者首帧跳过后下一帧 lastPvSnapSt 更新即放行，代价一帧延迟）。
      if (adv && want < curEd - dst.clientHeight) { lastPvSnapSt = center; return stop("glitch-big-back", () => ({ want: Math.round(want), curEd: Math.round(curEd) })); }
      if (!adv && want > curEd + dst.clientHeight) { lastPvSnapSt = center; return stop("glitch-big-fwd", () => ({ want: Math.round(want), curEd: Math.round(curEd) })); }
      lastPvSnapSt = center;
      tr("sync-push pv>ed", () => ({ y: Math.round(y), want: Math.round(want) }));
      deps.markEdProg(() => { dst.scrollTop = want; }, want); // BUG-166：程序推 editor 须标记，防其 scroll 被当用户驱动
      return;
    }
    if (dst === deps.preview) P.src = "editor"; // editor→preview 推预览前标记 editor 驱动：syncAnchors 设 preview.scrollTop 会触发 preview scroll 事件，若此时 scrollSrc 已被 scrollend(120ms)重置为 null，preview scroll 监工会误判"用户拖 preview"→设 scrollSrc="preview"→scheduleSync(preview,editor)→把 editor 拉回 preview 位置→editor scroll 守卫(scrollSrc!=="preview")无法恢复"editor"→死锁→editor 卡 content 被反复拉回(用户感"跳回开头")。positionWindow/renderWindowLazy/img load 推 preview 前都已标，唯独 syncAnchors 漏。
    // BUG-166x：isFinite 防护——y 为 NaN/Infinity 时 Math.max/min 原样传播，写 NaN 污染布局
    if (dst === deps.preview) {
      const want = y - dst.clientHeight / 2;
      if (isFinite(want)) { const target = Math.max(0, Math.min(max || 0, want)); tr("sync-push ed>pv", () => ({ eOff, y: Math.round(y), want: Math.round(target) })); markPvProg(() => { dst.scrollTop = target; }, target); } // BUG-166b：程序推 preview 须标记
    } else {
      const want2 = y - dst.clientHeight / 2;
      if (isFinite(want2)) { const target = Math.max(0, Math.min(max || 0, want2)); deps.markEdProg(() => { dst.scrollTop = target; }, target); }
    }
  }
  // 滚动同步用 requestAnimationFrame 合并（每帧最多一次），避免滚动卡顿
  let syncRaf = 0, syncDir = null;
  function scheduleSync(src, dst) {
    syncDir = { src, dst };
    if (syncRaf) return;
    syncRaf = requestAnimationFrame(() => { syncRaf = 0; if (syncDir) { const d = syncDir; syncDir = null; syncAnchors(d.src, d.dst); } });
  }
  // 用户直接操作 preview(wheel/触控/拖滚动条 pointerdown)的最近时间戳：区分"用户拖 preview"vs"程序推 preview 的余波 scroll"。
  // 仅前者应触发 preview→editor。后者(editor 驱动时 syncAnchors/positionWindow 推 preview，其 scroll 事件在 WKWebView 下可能延迟到
  // scrollSrc 被 scrollend 重置为 null 后才到达)若误判为用户拖→preview→editor 把 editor 拉回 preview 位置→editor scroll 守卫(scrollSrc!=="preview")
  // 无法恢复"editor"→死锁→editor 卡 content 区被反复拉回(用户感"跳回开头")。scrollSrc 时序判断不可靠，故用用户交互时间戳兜底。
  // lastPreviewUser / pvProgAt 两个时间戳在状态机里（P.userAt.pv / P.program）；下面几段注释是它们存在的理由，逐条保留。
  // BUG-166b（镜像 166）：预览侧同样问题——原生滚动条拖动只产生 scroll（无 wheel/pointerdown 持续流），
  // pointerdown 仅按下瞬间更新一次 lastPreviewUser，拖动 >600ms 后窗口过期 → 后续 scroll 全被当程序
  // 余波 → 同步停摆 → editor 大额欠账（实测拖 1s editor 纹丝不动）→ 点击/反向滚时一次还账=大跳。
  // 修（对称）：程序推 preview 设 scrollTop 前记 pvProgAt 时间戳；其 120ms 窗外的 scroll = 用户驱动
  // （滚动条拖动的持续 scroll 流、惯性滚动的连发 scroll 都算）。
  // top = 这次写入的目标位置（已知时传）：之后落在目标上的 scroll 就是这次写入的回声。
  const markPvProg = (fn, top) => { P.program("pv", performance.now(), top); try { fn(); } catch (e) { swallow("toplevel#9", e); } };
  // BUG-166x：NaN 防护——公式段骨架/实测映射偶发算出 NaN/Infinity（winOffToY 骨架边、
  // KaTeX 失败块高度 0 等），直接写 scrollTop=NaN 会污染 WebKit 布局（后续 elementFromPoint
  // 全抛 non-finite）。非有限值直接丢弃（预览保持原位，下帧重算）。
  const setPvScroll = (y) => { if (!isFinite(y)) return; const top = Math.max(0, y); markPvProg(() => { deps.preview.scrollTop = top; }, top); };
  deps.preview.addEventListener("wheel", () => { P.native("pv", performance.now()); }, { passive: true });
  deps.preview.addEventListener("touchstart", () => { P.native("pv", performance.now()); }, { passive: true });
  deps.preview.addEventListener("pointerdown", () => { P.native("pv", performance.now()); });
  let pvSettleT = 0;
  // BUG-166j（第6份真机日志后的方向性重构）：此前 10 层守卫都在修"快拖中保持同步准确"——
  // 这条路本身走不通：大文档预览窗口化，窗口外高度是骨架估算（公式/代码段低估 24%），
  // 快拖时估算与实测必然脱节，基于它的任何 off↔像素换算都可能是错值；守卫越多共享
  // 状态越多，真机总能组合出新竞态（ED 拉回拖动前位置 + PV 推向另一头同毫秒出现）。
  // 改交互契约（Xcode/BBEdit 同款）：【惯性拖动中不同步，静置后一次对齐】。
  // 判定：单步滚动 >800px = 滑块拖动/深惯性（滚轮每步仅 50-120px）→ 进入 syncDragPaused，
  // 期间【零程序写入】两侧滚动位置（懒解析照常挂内容，但不定位）；静置 300ms 后
  // 以实测位置做一次对齐（settle 收尾）。拖动中用户只看拖动侧，另一侧不动无损失。
  // syncDragPaused / pvLastRaw / edLastRaw 在状态机里（P.paused / 暂停契约的步长判定）。
  // BUG-166v：自绘滚动条拖动的同步控制中心（createCMEditor 早于此声明执行，经全局句柄挂钩）。
  // 契约：拖动期间【editor 实时驱动 preview】——scrollSrc="editor" + rAF 节流 scheduleSync
  //（syncAnchors 的 syncDragPaused 闸对 editor→preview 方向豁免：用户拖的是 editor，
  //  它是锚，实时拉 preview 不会反馈拉回自己）；松手立即终对齐 + 刷新 lastEditorUser。
  window.__setSyncDragPaused = (v) => {
    P.drag(v, performance.now());    // 暂停 / 锚侧 = editor / 方向标记 = editor / 编辑器用户时间戳，一并更新
    if (!v) {
      if (sbSyncRaf) { cancelAnimationFrame(sbSyncRaf); sbSyncRaf = 0; }
      scheduleSync(deps.editor, deps.preview);
      setTimeout(sbFinishAlign, T.finishAlignDelay); // 主推一帧后跑覆盖重试链（懒解析未跟上时按编辑器位换窗再推）
    }
  };
  // 拖动中每次 scrollTop 写入后调（pointermove 内）：rAF 合并的实时跟随
  window.__sbDragTick = () => {
    if (!P.dragging) return;
    P.native("ed", performance.now());
    if (sbSyncRaf) return;
    sbSyncRaf = requestAnimationFrame(() => {
      sbSyncRaf = 0;
      if (!P.dragging) return;
      P.src = "editor";
      scheduleSync(deps.editor, deps.preview);
    });
  };
  // BUG-166v：editor 为锚的【收尾对齐 + 覆盖重试】共享链——松手终对齐与点击编辑区对齐共用。
  // 快速拖动后懒解析可能仍未覆盖编辑器位置：未覆盖则按编辑器中心换窗解析、150ms 后重试
  //（上限 ~1.2s，超时放弃由后续滚轮兜底）。sbAligning 期间豁免 166k 覆盖闸（那是防
  // preview→editor 旧段拉回的，本方向 editor→preview 需要"未覆盖即解析"而非跳过）。
  function sbFinishAlign() {
    if (P.dragging || sbAligning) return;
    sbAligning = true;
    P.src = "editor";
    P.native("ed", performance.now());
    let tries = 0;
    const attempt = () => {
      if (P.dragging) { sbAligning = false; return; }
      // BUG-166y：锚=【光标行】优先（点击语义：用户点的那行贴预览中心），回退视口中心。
      // syncAnchors 的中心映射在公式区两侧中心差可达半块（~200px 块高）。
      const main = deps.cm && deps.cm.state ? deps.cm.state.selection.main : null;
      const head = main ? main.head : -1;
      // 有选区 = 这次 mouseup 是拖选的收尾，不是"点击"：不把选区末端贴到预览中心（用户在选字，不是在导航），
      // 改按编辑器视口中心对齐——即用户正看着的位置。
      const useHead = !!main && main.from === main.to && head >= 0 && head >= deps.winStart && head <= deps.winEnd;
      const anchor = useHead ? head : G.editorYToOff(deps.editor.scrollTop + deps.editor.clientHeight / 2);
      const covered = anchor >= 0 && (deps.winStart < 0 || !deps.winSkel.length || (anchor >= deps.winStart && anchor <= deps.winEnd));
      if (covered && useHead) {
        const y = G.previewOffsetToY(anchor);
        if (y != null && isFinite(y) && y >= 0) {
          const maxPv = deps.preview.scrollHeight - deps.preview.clientHeight;
          setPvScroll(Math.max(0, Math.min(maxPv, y - deps.preview.clientHeight / 2)));
        } else {
          syncAnchors(deps.editor, deps.preview);
        }
      } else {
        syncAnchors(deps.editor, deps.preview);             // 回退：中心映射（未覆盖时内部闸跳过）
      }
      if (covered || ++tries > T.finishAlignTries) { sbAligning = false; return; }
      deps.renderWindowLazyAtEditor();                 // 按【编辑器中心】换窗解析（非 preview 当前位）
      setTimeout(attempt, T.finishAlignRetry);                   // 解析 ~150ms/次，重试直到覆盖
    };
    attempt();
  }
  window.__sbClickAlign = sbFinishAlign;
  deps.preview.addEventListener("scroll", () => {
    // 来源分类、暂停契约、预览是否驱动、要不要跑预览侧懒解析——都由状态机判定（src/sync/policy.mjs）。
    // BUG-178 / BUG-180：旧实现只看"单步 >800px"就暂停、不看来源——预览换窗后浏览器滚动锚定造成的位移、
    // 我们自己程序写入的回声都被当成"用户大步拖动"：假暂停；还因为"暂停中"触发了预览侧懒解析，把窗口从
    // 编辑器所在位置挪走。现在只有用户 / 外来滚动的大步才暂停，预览侧懒解析只在锚是预览时跑。
    // BUG-166n：不从 scroll 推断"用户"——真实用户预览滚动都有原生事件（wheel / touchstart / pointerdown），
    // 滑块拖动由大步检测接管；WKWebView 平滑滚动余波延迟可达 1s+，按时间窗推断必然误判 → 反向同步把刚拖好的 editor 拉回。
    const st = deps.preview.scrollTop;
    const d = P.scroll("pv", performance.now(), st);
    tr("pv-scroll", () => ({ st: Math.round(st), d: d.first ? -1 : Math.round(d.step), cls: d.cls, paused: d.paused, anchor: d.anchor }));
    if (d.entered || d.reanchored) tr("pv-pause", () => ({ by: d.cls, entered: d.entered, st: Math.round(st), d: Math.round(d.step), anchor: d.anchor, progAge: Math.round(performance.now() - P.progAt.pv), userAge: Math.round(performance.now() - P.userAt.pv) }));
    if (d.drive) scheduleSync(deps.preview, deps.editor);                 // 用户在滚预览 → editor 跟随
    if (deps.winSkel.length && d.lazyPv) deps.scheduleWindowLazyParse(); // 窗口化：锚在预览（或用户正在滚预览）→ 懒解析只挂内容不定位
    if (deps.vblocks.length) deps.scheduleRenderVisible(); // 虚拟化：滚动时按需切换可见块
    // BUG-166d：拖滑块期间 editor 每帧只跟一步（rAF 合并 + 大文档懒解析），停下后剩余欠账
    // 无帧可推 → 永久滞留（实测 pv=500000 时 ed=365629 不补）→ 下次任何交互触发 syncAnchors
    // 一步补 13 万 px = "点击后大跳"。滚动静置后统一对齐（BUG-166j 契约的收尾）。
    clearTimeout(pvSettleT);
    pvSettleT = setTimeout(() => {
      // BUG-166y：原生滚动条拖动零事件（不设 lastPreviewUser）、程序按 off 定位也不设；若只认 lastPreviewUser，
      // 暂停后窗口虽已换段但【重定位永不发生】。但也不能无条件放行：载入 / 初始化时同样会有大步，
      // 若放行会在临时 DOM 上对齐把预览一步推到底（实测 pv 693010=底部）。
      // 判据（P.settle）：暂停由预览侧的大步引起（锚 = 预览），且（用户输入 900ms 内，或距上次程序写预览 >1.5s）。
      // 【锚定规则】（第7份日志教训）：用户拖的是哪侧，那侧就是锚，只拉对侧——锚在编辑器时这里不插手，
      // 编辑器的收尾在 editor scroll handler 的 edSettleT（对称）。对齐前验证覆盖：previewYToOffDom 命中须在
      // 已挂窗口内，否则只解除暂停、不对齐（等懒解析，无跳）。
      const s = P.settle("pv", performance.now(), { covered: () => {
        const off = G.previewYToOffDom(deps.preview.scrollTop + deps.preview.clientHeight / 2);
        return off >= 0 && off >= deps.winStart && off <= deps.winEnd;
      } });
      tr("pv-settle", () => ({ pvUserish: s.userish, progQuiet: s.progQuiet, unpause: s.unpause, align: s.align, why: s.why, anchor: s.anchor, src: P.src, st: Math.round(deps.preview.scrollTop), winStart: deps.winStart, winEnd: deps.winEnd }));
      if (s.align) syncAnchors(deps.preview, deps.editor);
    }, T.settle);
  });
  // 图片异步加载会撑高预览，使 fineYCache/previewBlockY 过期（图片后内容偏上、文档后半部分累积偏差），
  // 且加载后预览内容位移、原本对齐错位 → img load 后防抖重测缓存，再以编辑区当前中心为准重新定位预览。
  deps.preview.addEventListener("load", (e) => {
    const t = /** @type {Element|null} */ (e.target);
    if (t && t.tagName === "IMG") {
      clearTimeout(imgLoadT);
      imgLoadT = setTimeout(() => {
        G.buildPreviewBlockY();
        lastPreviewH = deps.preview.scrollHeight;
        // 编辑区为锚（scrollSrc≠preview 时）→ 重定位预览到编辑区中心对应位置，消除图片加载造成的位移错位。
        // 标 scrollSrc="editor" 防止重定位触发 preview scroll → preview→editor 反馈。
        if (P.src !== "preview") { P.src = "editor"; syncAnchors(deps.editor, deps.preview); }
      }, T.imgLoadRebuild);
    }
  }, true);
  [deps.editor, deps.preview].forEach((el) => el.addEventListener("scrollend", () => {
    clearTimeout(scrollReset); scrollReset = setTimeout(() => (P.src = null), T.srcReset);
  }));
  // 编辑器尺寸变化（窗口缩放 / 分栏拖拽 / 视图切换）→ 每行字符数变 → 重算折行映射，否则滑动同步会偏
  if (window.ResizeObserver) {
    let mapRaf = 0;
    new ResizeObserver(() => { clearTimeout(mapRaf); mapRaf = setTimeout(G.computeEditorMap, T.mapRecompute); }).observe(deps.editor);
  }
  window.addEventListener("resize", () => { if (deps.vblocks.length) deps.scheduleRenderVisible(); });

  return { get scrollSrc() { return P.src; }, set scrollSrc(v) { P.src = v; }, get scrollReset() { return scrollReset; }, set scrollReset(v) { scrollReset = v; }, get pvAnchorUntil() { return P.anchorUntil; }, set pvAnchorUntil(v) { P.anchorUntil = v; },
    get editorLineStarts() { return G.editorLineStarts; }, set editorLineStarts(v) { G.editorLineStarts = v; }, get editorLH() { return G.editorLH; }, set editorLH(v) { G.editorLH = v; },
    measureEditorFont: G.measureEditorFont, computeEditorMap: G.computeEditorMap, buildPreviewBlockY: G.buildPreviewBlockY, pbyLen: G.pbyLen, previewOffsetToY: G.previewOffsetToY, previewYToOffDom: G.previewYToOffDom, editorYToOff: G.editorYToOff, offToEditorY: G.offToEditorY,
    tr, dir, syncAnchors, scheduleSync, get lastPreviewUser() { return P.userAt.pv; }, set lastPreviewUser(v) { P.native("pv", v); }, markPvProg, setPvScroll, get syncDragPaused() { return P.paused; }, get pauseSide() { return P.pauseSide; } };
}
