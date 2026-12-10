// SPDX-License-Identifier: Apache-2.0
//
// 同步滚动策略：显式状态机。纯逻辑——不碰 DOM、不设定时器、不读全局；时间一律由调用方传入（performance.now()），
// 所以能在 node 里直接单测（tools/test-sync-policy.mjs）。定时器（settle、scrollend 复位、rAF 合并）和真正的
// 滚动写入留在调用方（src/sync/index.mjs、src/editor/search.mjs），这里只回答"这个事件意味着什么、接下来做什么"。
//
// 为什么要有它（BUG-178 / BUG-180，同一机制）：旧实现靠「单步滚动 > 800px」判定用户在大步拖动并进入暂停，
// 但完全不看这一步的来源。预览换窗（替换 vContent / 改 spacer 高度）后浏览器的滚动锚定会让预览跳一下（trace 实测
// 4490px），我们自己的程序写入（同步推动、点击定位）的回声也可以很大——这些都被当成「用户大步拖动」：
//   (a) 假暂停；(b) 因为「暂停中」触发了本不该跑的预览侧懒解析，把窗口从编辑器所在位置挪走 → 静置对齐时
//   covered:false → 不对齐；连续采样时还会正反馈成「预览一路跑到文末」。
//
// 现在每个 scroll 事件先归类来源（原生输入是"用户在滚"的确证，优先；其余取最近的起因）：
//   user     该侧近 userFresh 内有原生输入（wheel / touchstart / pointerdown / keydown），且其后没有更晚的程序写入
//   echo     我们自己的程序写入的回声：写入后 echoWindow 内（回声到位后只再留 echoTail），或位置仍是写入目标
//   swap     预览换窗 / spacer 变化后 swapWindow 内的位移（浏览器滚动锚定造成，不是任何人滚的）
//   foreign  都不是：原生滚动条拖动、惯性尾巴、未标记的布局变化
// 只有 user / foreign 的大步才进入暂停；echo / swap 永不暂停，也不驱动同步。
// 暂停记录锚侧（pauseSide = 用户拖的那侧）：预览侧懒解析只在锚是预览（或预览侧有新鲜用户输入）时跑，
// 静置对齐只以锚侧为准去拉对侧。其余规则（新鲜度窗口、settle 判据、scrollSrc 方向标记、点击锚定窗、
// 自绘滚动条契约）逐条保留，只是改由这里的状态对象承载。
import { SYNC_TIMING as T } from "./timing.mjs";

const NEVER = -1e9;

/**
 * @typedef {"ed" | "pv"} Side
 * @typedef {"user" | "echo" | "swap" | "foreign"} SrcClass
 * @typedef {Record<Side, number>} SideNum
 * @typedef {{ paused: boolean, pauseSide: Side | null, pauseBy: SrcClass | "drag" | null, src: "editor" | "preview" | null, anchorUntil: number,
 *             userAt: SideNum, progAt: SideNum, progTop: SideNum, doneAt: SideNum, swapAt: number, lastRaw: SideNum, shift: SideNum, dragging: boolean }} SyncState
 * @typedef {{ side: Side, cls: SrcClass, first: boolean, step: number, big: boolean, paused: boolean, anchor: Side | null,
 *             entered: boolean, reanchored: boolean, drive: boolean, recenter: boolean, lazyPv: boolean }} ScrollDecision
 * @typedef {{ side: Side, unpause: boolean, align: "pv>ed" | "ed>pv" | null, why: string, userish: boolean, progQuiet: boolean,
 *             anchor: Side | null, paused: boolean, src: string | null }} SettleDecision
 */

export function createSyncPolicy() {
  // 同步滚动的全部可变状态都在这一个对象里（snapshot() 供 trace / 调试）。
  /** @type {SyncState} */
  const S = {
    // —— 暂停契约（BUG-166j）：大步滚动期间零程序写入，静置后一次对齐 ——
    paused: false,
    pauseSide: null,        // 锚侧：这次暂停是谁的大步引起的；暂停中用户改滚另一侧时跟人走
    pauseBy: null,          // 由何种来源进入："user" | "foreign" | "drag"
    // —— 方向标记 scrollSrc（"editor" | "preview" | null）：scrollend 后 srcReset 毫秒清空，点击定位另有 clickSrcReset ——
    src: null,
    anchorUntil: 0,         // 预览点击后的锚定窗（BUG-166w）：窗内 editor→preview 沉默
    // —— 各侧最近一次原生输入的时间戳 ——
    // 初值 0 是有意保留的：载入后的首个 userFresh 内两侧都算"有用户输入"，初始化期间程序写入的回声因此不会
    // 互相推动（旧实现靠初值 0 无意形成的载入宽限期，实测挡住了 BUG-166y 的"载入期对齐把预览推到底"）。
    userAt: { ed: 0, pv: 0 },
    // —— 各侧最近一次程序写入：时间、写入的目标位置、回声到位的时刻 ——
    progAt: { ed: NEVER, pv: NEVER },
    progTop: { ed: NaN, pv: NaN },
    doneAt: { ed: NEVER, pv: NEVER },
    // —— 预览内容换窗 / spacer 变化的最近时刻 ——
    swapAt: NEVER,
    // —— 各侧上一次 scroll 事件的位置（-1 = 还没滚过；首个事件不判大步）——
    lastRaw: { ed: -1, pv: -1 },
    // —— 各侧自上次 takeShift 以来，用户滚过的净距离（只累计 user 类的带符号步长；换窗位移、回声、外来滚动不算）——
    shift: { ed: 0, pv: 0 },
    // —— 自绘滚动条拖动中（BUG-166v）：editor 是用户手里拖着的锚 ——
    dragging: false,
  };

  /** @param {number} a @param {number} b */
  const near = (a, b) => isFinite(b) && Math.abs(a - b) <= 1;
  /** 该侧是否"用户正在滚"（只认原生输入时间戳，BUG-148） */
  /** @param {Side} side @param {number} now @param {number} [win] */
  const userFresh = (side, now, win = T.userFresh) => now - S.userAt[side] < win;

  /** @param {Side} side @returns {ScrollDecision} */
  function blank(side) {
    return { side, cls: "foreign", first: false, step: 0, big: false, paused: S.paused, anchor: S.pauseSide, entered: false, reanchored: false, drive: false, recenter: false, lazyPv: false };
  }

  /** 原生输入（wheel / touchstart / pointerdown / keydown；点击定位流程也直接刷新它） */
  /** @param {Side} side @param {number} now */
  function native(side, now) { S.userAt[side] = now; }

  /**
   * 程序写入该侧滚动位置之前调（markPvProg / markEdProg / setPvScroll）。top 传写入的目标位置（已知时）：
   * 之后落在目标上的 scroll 就是这次写入的回声；不知道就省略，只靠时间窗识别。
   */
  /** @param {Side} side @param {number} now @param {number} [top] */
  function program(side, now, top) {
    S.progAt[side] = now; S.progTop[side] = top == null ? NaN : top; S.doneAt[side] = NEVER;
    // 写入目标就是当前位置 → 不会有 scroll 事件来"到位"，直接视为已到位，回声窗按 echoTail 收口
    if (top != null && S.lastRaw[side] >= 0 && near(top, S.lastRaw[side])) S.doneAt[side] = now;
  }

  /** 预览内容换窗 / spacer 高度变化之后调（src/render/skeleton.mjs、windowed.mjs） */
  /** @param {number} now */
  function swap(now) { S.swapAt = now; }

  /** 自绘滚动条拖动开始 / 结束（BUG-166v）：拖动期间 editor 是锚，暂停状态钉在 editor 上不受其它事件改写 */
  /** @param {boolean} active @param {number} now */
  function drag(active, now) {
    S.dragging = active;
    S.userAt.ed = now;                // 拖动期间 editor 恒为驱动侧
    S.src = "editor";                 // preview scroll 余波不反向拉 editor
    S.paused = active; S.pauseSide = active ? "ed" : null; S.pauseBy = active ? "drag" : null;
  }

  /**
   * 此刻能否由预览侧负责挂内容（换窗后下一帧的复查用，见 src/render/skeleton.mjs 的 renderWindowLazy）：
   * 编辑器不是锚才行——自绘滚动条拖动中、暂停的锚在编辑器、或用户正在滚编辑器时，预览的窗口必须跟着编辑器走。
   * 未暂停且两侧都没有新鲜输入（空闲）时允许：把一个停在空白 spacer 上的视口补上内容不会移动编辑器。
   */
  /** @param {number} now @returns {boolean} */
  function pvLazyAllowed(now) {
    if (S.dragging) return false;
    if (S.paused) return S.pauseSide === "pv";
    return userFresh("pv", now) || !userFresh("ed", now);
  }

  /**
   * 取走并清零该侧自上次调用以来用户滚过的净距离（px，向下为正）。预览换窗后的"内容归位"用它把用户在解析
   * 期间滚过的距离加回去——位置按"内容相对视口"还原，而不是回到解析前的绝对位置。
   */
  /** @param {Side} side @returns {number} */
  function takeShift(side) { const v = S.shift[side]; S.shift[side] = 0; return v; }

  /**
   * scroll 事件来源分类（纯读）。优先级：
   *   1. user：该侧近 userFresh 内有原生输入，且没有更晚的程序写入。原生输入是"用户在滚"的确证——滚轮 / 触控板的
   *      scroll 事件本来就比 wheel 晚到（平滑滚动可达 100–200ms），其间完全可能夹着一次换窗标记，所以不能让
   *      换窗标记把它抢走（否则用户的滚动不驱动同步、不计入用户位移，换窗归位还会把用户刚滚过的那段拉回去）。
   *   2. echo：我们自己的程序写入的回声（写入后窗口期内，或位置仍是写入目标）；用户输入更晚时让位给 user。
   *   3. swap：预览换窗后 swapWindow 内的位移（换窗期间已关掉浏览器滚动锚定，这只是兜底）。
   *   4. foreign：都不是。
   */
  /** @param {Side} side @param {number} now @param {number} top @returns {SrcClass} */
  function classify(side, now, top) {
    const u = S.userAt[side], p = S.progAt[side];
    const userActive = now - u < T.userFresh;
    // 回声窗：写入后 echoWindow 内；一旦有事件落在写入目标上（回声到位），只再留 echoTail
    const echoEnd = S.doneAt[side] >= p ? S.doneAt[side] + T.echoTail : p + T.echoWindow;     // doneAt 只在本次写入之后才会 ≥ progAt
    const echoActive = p > NEVER && (now < echoEnd || near(top, S.progTop[side]));
    if (userActive && (!echoActive || u >= p)) return "user";
    if (echoActive) return "echo";
    if (side === "pv" && now - S.swapAt < T.swapWindow) return "swap";
    return "foreign";
  }

  /**
   * 某侧来了一次 scroll 事件。调用方据此执行：paused → 编辑器侧懒解析 + 武装 settle；drive → scheduleSync；
   * recenter → scheduleWindowRecenter；lazyPv → scheduleWindowLazyParse。
   * @param {Side} side @param {number} now @param {number} top @returns {ScrollDecision}
   */
  function scroll(side, now, top) {
    const d = blank(side);
    const prev = S.lastRaw[side];
    d.first = prev < 0;
    d.step = d.first ? 0 : Math.abs(top - prev);
    d.big = !d.first && d.step > T.bigStep;
    S.lastRaw[side] = top;
    d.cls = classify(side, now, top);
    if (d.cls === "echo" && near(top, S.progTop[side]) && S.doneAt[side] < S.progAt[side]) S.doneAt[side] = now;
    if (d.cls === "user" && !d.first) S.shift[side] += top - prev;
    // —— 暂停契约：只有 user / foreign 的大步才进入暂停；拖动中暂停状态钉在 editor 上 ——
    if (!S.dragging) {
      if (d.big && (d.cls === "user" || d.cls === "foreign")) {
        d.entered = !S.paused;
        // 暂停中另一侧来了大步：多半是用户改拖那一侧（原生滚动条拖动零事件，只能靠大步识别）→ 锚跟人走。
        // 换窗位移在 swapWindow 内已归为 swap，不会走到这里。
        d.reanchored = S.paused && S.pauseSide !== side;
        S.paused = true; S.pauseSide = side; S.pauseBy = d.cls;
      } else if (S.paused && d.cls === "user" && S.pauseSide !== side) {
        d.reanchored = true;            // 暂停中用户在另一侧滚轮 / 按键（原生输入是确证）→ 锚跟人走
        S.pauseSide = side; S.pauseBy = d.cls;
      }
    }
    d.paused = S.paused; d.anchor = S.pauseSide;
    if (side === "pv") {
      // BUG-166e：方向标记 !== "editor" 不可依赖为"预览可接管"——img load 等程序路径会把 src 设成 "editor" 且无人复位，
      // 冷启动后用户第一次滚预览会被永久 gate（同步 + 懒解析全不跑，实测拖 30 步 editor 纹丝不动）。
      // 改为：新鲜的用户预览滚动 > 陈旧的方向标记——editor 侧用户输入新鲜（用户刚在编辑器滚 / 点）才尊重 'editor' 方向。
      const edDriving = S.src === "editor" && userFresh("ed", now);
      // 换窗位移不是任何人滚出来的：既不暂停（见上），也不驱动 preview→editor——此刻视口里可能还是空白 spacer，
      // 推 editor 只会把它推到窗口边缘（实测把编辑器从 41 万字符处拉到 1.6 万）。
      if (!S.paused && d.cls !== "swap" && userFresh("pv", now) && !edDriving) { S.src = "preview"; d.drive = true; }
      // 预览侧懒解析（只挂内容、围绕预览当前位置换窗）：只在锚是预览时跑。
      // 旧写法是 paused || 用户新鲜——锚在编辑器时，预览的换窗位移也会触发它，把窗口从编辑器所在位置挪走（BUG-178）。
      d.lazyPv = S.paused ? S.pauseSide === "pv" : userFresh("pv", now);
      return d;
    }
    // —— 编辑器侧 ——
    if (S.paused) return d;             // 暂停期零程序写入：recenter 与双向同步都让位，静置后 settle 统一收尾（BUG-166j）
    const userEditor = userFresh("ed", now);
    // 编辑区滚动 → 预览跟随：只在"近期有 editor 用户输入"且非 preview 驱动时触发；preview 推 editor 的余波 scroll
    //（无用户输入）被 gate。src 在 scrollend 后会被复位 null——拖滑块久于 srcReset 时判空失效，被推 editor 的余波
    // 会反向设 src = "editor" 打断 preview 驱动链（拖动中 editor 永停 0 实测）→ 用预览侧用户时间戳兜底。
    const pvDriving = S.src === "preview" || userFresh("pv", now);   // 预览驱动期（含 scrollend 已复位 null 的间隙）
    // 窗口 recenter 在预览驱动期跳过：此时 editor 被同步推着跟随 preview，若触发 renderWindow reset 会以"进入时 editor off"
    // 为中心【异步】重 parse——await 期间 preview 继续滚 → vContent 落在 stale off ≠ 当前 preview → 错位 / 回跳。
    // 预览驱动的 vContent 重 parse 专由 renderWindowLazy（围绕 preview 实测 off）负责，renderWindow 仅服务 editor 驱动。
    d.recenter = S.src !== "preview" && userEditor && !pvDriving;
    d.drive = d.recenter && now >= S.anchorUntil;                    // BUG-166w：预览点击锚定窗内 editor→preview 沉默
    if (d.drive) S.src = "editor";
    return d;
  }

  /**
   * 某侧静置 settle 毫秒后的收尾判定（定时器由调用方持有）。info.covered：锚侧视口中心的源偏移是否落在已挂窗口内
   * （调用方用实测算；可以传函数——只在真要对齐时才求值，DOM 测量不进滚动热路径）。
   * @returns {SettleDecision}
   */
  /** @param {Side} side @param {number} now @param {{ covered?: boolean | (() => boolean) }} [info] @returns {SettleDecision} */
  function settle(side, now, info) {
    const cv = info && info.covered;
    const covered = typeof cv === "function" ? !!cv() : !!cv;      // 传函数时惰性求值：被更早的闸拦下就不必测 DOM
    /** @type {SettleDecision} */
    const r = { side, unpause: false, align: null, why: "", userish: false, progQuiet: false, anchor: S.pauseSide, paused: S.paused, src: S.src };
    if (side === "pv") {
      r.progQuiet = now - S.progAt.pv > T.progQuiet;
      if (!S.paused) r.userish = now - S.userAt.pv < T.pvSettleUser;                     // BUG-166d：拖动中每帧只跟一步，停下后补齐欠账
      else if (S.pauseSide === "pv") r.userish = now - S.userAt.pv < T.pvSettleUser || r.progQuiet;   // BUG-166j / 166y：原生滚动条拖动零事件，靠 progQuiet 放行
      else { r.why = "anchor:" + S.pauseSide; return r; }                                // 锚在编辑器：由编辑器侧 settle 收尾
      if (!r.userish) { r.why = "not-user"; return r; }
      if (S.src === "editor") { r.why = "ed-driving"; return r; }
    } else {
      // 编辑器侧 settle 只在暂停期武装。【锚定规则】用户拖的是编辑器 → editor 是锚，只拉 preview
      if (!S.paused) { r.why = "not-paused"; return r; }
      if (S.pauseSide !== "ed") { r.why = "anchor:" + S.pauseSide; return r; }
      r.userish = now - S.userAt.ed < T.edSettleUser && !(now - S.userAt.pv < T.userFresh);
      if (!r.userish) { r.why = "not-user"; return r; }
    }
    if (S.paused) { S.paused = false; S.pauseSide = null; S.pauseBy = null; r.unpause = true; }
    if (covered) { S.src = side === "pv" ? "preview" : "editor"; r.align = side === "pv" ? "pv>ed" : "ed>pv"; }
    else r.why = "uncovered";      // 未覆盖：只解除暂停、不对齐（绝不用旧段映射拉对侧）
    r.paused = S.paused; r.anchor = S.pauseSide; r.src = S.src;
    return r;
  }

  /** 调试 / trace 用的状态快照（只读副本） */
  function snapshot() {
    return { paused: S.paused, pauseSide: S.pauseSide, pauseBy: S.pauseBy, src: S.src, dragging: S.dragging,
      userAge: { ed: Math.round(S.userAt.ed), pv: Math.round(S.userAt.pv) }, progAge: { ed: Math.round(S.progAt.ed), pv: Math.round(S.progAt.pv) }, swapAt: Math.round(S.swapAt), lastRaw: { ed: S.lastRaw.ed, pv: S.lastRaw.pv } };
  }

  return {
    native, program, swap, drag, scroll, settle, classify, userFresh, pvLazyAllowed, takeShift, snapshot,
    get paused() { return S.paused; }, get pauseSide() { return S.pauseSide; }, get dragging() { return S.dragging; },
    get src() { return S.src; }, set src(v) { S.src = v; },
    get anchorUntil() { return S.anchorUntil; }, set anchorUntil(v) { S.anchorUntil = v; },
    /** 各侧原生输入 / 程序写入的时间戳。只读使用（trace、判据）；写入一律走 native / program */
    userAt: S.userAt, progAt: S.progAt,
  };
}

/** 应用里唯一的状态机实例（多个模块都往同一个状态机喂事件，故做成模块级单例；单测用 createSyncPolicy() 另起实例） */
export const syncPolicy = createSyncPolicy();
