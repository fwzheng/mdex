// SPDX-License-Identifier: Apache-2.0
//
// 同步滚动状态机（src/sync/policy.mjs）的纯逻辑回归测试。
// 状态机不碰 DOM、不设定时器，时间由调用方传入——所以这里用虚拟时钟把真实出过问题的序列逐个回放：
// 每个用例对应一条 bug 的决策链（时间与位移取自 trace 实测），断言的是"这一次 scroll 归为哪类来源、是否暂停、锚在哪侧、
// 该不该触发懒解析 / 对齐"。e2e（tools/test-*-scroll*.mjs、test-realdoc.mjs）验证的是接线和真实浏览器时序，这里是规则本身。
//
// 运行：node tools/test-sync-policy.mjs（npm test 会带上）
// 退出码：全过 0，有失败 1。
import { createSyncPolicy } from "../src/sync/policy.mjs";
import { SYNC_TIMING as T } from "../src/sync/timing.mjs";

// ---- 极简断言（与 tools/test-pure.mjs 同款）----
let passed = 0, failed = 0;
function eq(actual, expected, label) {
  const ok = actual === expected;
  console.log(`${ok ? "✓" : "✗"} ${label}${ok ? "" : `\n    期望 ${JSON.stringify(expected)}\n    实际 ${JSON.stringify(actual)}`}`);
  ok ? passed++ : failed++;
}
function ok(v, label) {
  console.log(`${v ? "✓" : "✗"} ${label}`);
  v ? passed++ : failed++;
}

// ---- 驱动器：一行一个事件；dt 是距上一事件的毫秒数 ----
// 时钟从 10s 起：避开载入宽限期（userAt 初值 0 → 前 600ms 两侧都算"有用户输入"），该宽限期单独测。
function rig() {
  const p = createSyncPolicy();
  let t = 10000;
  return {
    p, get now() { return t; },
    user(side, dt = 0) { t += dt; p.native(side, t); },            // 原生输入：wheel / touchstart / pointerdown / keydown
    prog(side, top, dt = 0) { t += dt; p.program(side, t, top); }, // 我们写该侧 scrollTop（markPvProg / markEdProg / setPvScroll）
    swap(dt = 0) { t += dt; p.swap(t); },                          // 预览换窗 / spacer 变化
    scroll(side, top, dt = 0) { t += dt; return p.scroll(side, t, top); },
    settle(side, covered, dt = 0) { t += dt; return p.settle(side, t, { covered }); },
  };
}

// ---- BUG-178：编辑器大步跳动 → 换窗位移 → 假暂停 → 预览侧懒解析把窗口挪走 → 不对齐 ----
{
  console.log("\n—— BUG-178：换窗位移不算用户大步，锚留在编辑器 ——");
  const r = rig();
  r.scroll("ed", 7321); r.scroll("pv", 7416);                     // 此前两侧都滚过（lastRaw 有值），当前空闲
  r.user("ed", 500);                                             // 滚轮
  let d = r.scroll("ed", 11276);                                 // 一步 3955px（test-realdoc 的模拟方式）
  eq(d.cls, "user", "编辑器大步：近 600ms 内有原生输入 → user");
  ok(d.entered && d.paused && d.anchor === "ed", "进入暂停，锚 = 编辑器");
  ok(!d.drive && !d.recenter, "暂停期编辑器侧零程序写入（不推预览、不 recenter）");
  r.swap(70);                                                    // 按编辑器中心换窗解析完成 → 替换 vContent
  d = r.scroll("pv", 11906, 2);                                  // 浏览器滚动锚定让预览跳了 4490px
  eq(d.cls, "swap", "换窗后 2ms 的预览位移 → swap");
  ok(!d.entered && d.anchor === "ed", "没有假暂停、锚没被换走");
  eq(d.lazyPv, false, "锚在编辑器 → 不跑预览侧懒解析（窗口不会被挪到预览跑偏的位置）");
  ok(!d.drive, "swap 位移不驱动 preview→editor");
  const s = r.settle("ed", true, 228);                           // 编辑器静置 300ms：窗口仍覆盖编辑器中心
  ok(s.unpause && s.align === "ed>pv", "编辑器 settle：解除暂停 + 以编辑器为锚对齐预览");
  r.prog("pv", 32548);                                           // 对齐写预览
  d = r.scroll("pv", 32548, 16);
  eq(d.cls, "echo", "对齐写入的回声 → echo");
  ok(!d.paused && !d.entered, "回声不再置暂停（旧实现在这里会再暂停一次）");
}

// ---- 失控链：换窗 → 位移 → 假暂停 → 预览侧换窗 → 再位移……预览一路跑到文末 ----
{
  console.log("\n—— 失控链：连续 8 次换窗位移都不换锚、不触发预览侧懒解析 ——");
  const r = rig();
  r.scroll("ed", 1000); r.scroll("pv", 1000);
  r.user("ed"); r.scroll("ed", 5000);
  let allSwap = true, anchorHeld = true, noLazy = true, neverDrove = true, stayedUnpaused = true;
  const round = (i) => {
    r.swap(70);
    const d = r.scroll("pv", 1000 + i * 6000, 2);                 // 每次位移约 6000px
    const d2 = r.scroll("pv", 1000 + i * 6000 + 40, 16);          // spacer 更新后的第二帧余波
    allSwap = allSwap && d.cls === "swap" && d2.cls === "swap";
    anchorHeld = anchorHeld && d.anchor === "ed" && d2.anchor === "ed" && !d.entered && !d2.entered;
    noLazy = noLazy && !d.lazyPv && !d2.lazyPv;
    neverDrove = neverDrove && !d.drive && !d2.drive;
  };
  for (let i = 0; i < 3; i++) round(i);                           // 编辑器静置 300ms 内就发生 3 轮
  const anchorHeldWhilePaused = anchorHeld;
  ok(allSwap && anchorHeld && noLazy && neverDrove, "前 3 轮：全部归类 swap、锚在编辑器、不跑预览侧懒解析、不驱动");
  const s = r.settle("ed", true, 36);                             // 编辑器静置 300ms：窗口没被挪走 → 覆盖
  ok(s.unpause && s.align === "ed>pv", "编辑器 settle：解除暂停 + 对齐（旧实现此时 covered:false）");
  for (let i = 3; i < 8; i++) {                                   // 之后还有换窗位移
    round(i);
    const last = r.p.snapshot();
    stayedUnpaused = stayedUnpaused && !last.paused && last.pauseSide === null;
  }
  ok(allSwap, "8 轮位移全部归类 swap");
  ok(anchorHeldWhilePaused, "暂停期间锚始终是编辑器");
  ok(noLazy, "预览侧懒解析一次都没跑（正反馈被切断）");
  ok(neverDrove, "位移从未驱动 preview→editor");
  ok(stayedUnpaused, "settle 之后的位移也不再进入暂停");
}

// ---- 空闲时的换窗位移：不进入暂停 ----
{
  console.log("\n—— 空闲时的换窗位移 ——");
  const r = rig();
  r.scroll("pv", 1000);
  r.swap(); const d = r.scroll("pv", 9000, 30);
  ok(d.cls === "swap" && !d.paused && !d.lazyPv, "swap 归类、不暂停、不触发预览侧懒解析");
  r.swap(); const d2 = r.scroll("pv", 12000, T.swapWindow + 50);  // 超出 swapWindow 的晚到位移
  ok(d2.cls === "foreign" && d2.paused && d2.anchor === "pv", "超出 swapWindow 的位移按 foreign 处理（进入暂停，锚 = 预览）");
}

// ---- BUG-180 / BUG-166：预览原生滚动条拖动（零 web 事件）+ settle 后对齐回声不再暂停 ----
{
  console.log("\n—— 预览原生滚动条拖动 + settle 后的回声 ——");
  const r = rig();
  r.scroll("pv", 1000); r.scroll("ed", 500);
  let d = r.scroll("pv", 2500, 1000);                             // 拖动：只有 scroll，步长 1500
  eq(d.cls, "foreign", "没有原生输入、不是回声、没换窗 → foreign");
  ok(d.entered && d.anchor === "pv", "foreign 大步 → 暂停，锚 = 预览");
  eq(d.lazyPv, true, "锚在预览 → 预览侧懒解析照常挂内容");
  d = r.scroll("pv", 2700, 30);                                   // 慢速拖动的小步
  ok(d.cls === "foreign" && d.paused && d.anchor === "pv" && d.lazyPv, "暂停中继续挂内容");
  const s = r.settle("pv", true, T.settle);                       // 松手静置；期间零程序写入 → progQuiet
  ok(s.unpause && s.align === "pv>ed", "预览 settle：解除暂停 + 以预览为锚拉编辑器（BUG-166j / 166y）");
  r.prog("ed", 3500);                                             // 对齐把编辑器推了 3000px
  d = r.scroll("ed", 3500, 16);
  eq(d.cls, "echo", "对齐写入的回声 → echo（步长 3000 也不算大步拖动）");
  ok(!d.paused && !d.entered, "BUG-180：回声不再置暂停");
  ok(!d.drive && !d.recenter, "回声不触发 editor→preview（BUG-148 反馈死锁的入口被关上）");
}

// ---- BUG-166y：暂停不是用户拖动引起、且我们自己刚推过预览 → 不在临时位置上对齐 ----
{
  console.log("\n—— progQuiet：刚推过预览后的外来大步不在临时位置上对齐 ——");
  const r = rig();
  r.scroll("pv", 1000);
  r.prog("pv", 2000); r.scroll("pv", 2000, 16);                   // 我们推了预览，回声到位
  let d = r.scroll("pv", 4000, 200);                              // 之后一次未标记的大步（如载入期的布局变化）
  ok(d.cls === "foreign" && d.entered && d.anchor === "pv", "回声到位 80ms 后，新的大步算 foreign");
  const s = r.settle("pv", true, T.settle);                       // 距上次程序写预览 ~516ms < progQuiet，且无用户输入
  ok(!s.unpause && s.align === null, "不放行：不在临时 DOM 上对齐把预览一步推到底");
  eq(s.why, "not-user", "原因码");
  // 用户随后滚预览 → 有用户证据 → 正常收尾
  r.user("pv"); d = r.scroll("pv", 4100, 10);
  ok(d.cls === "user" && d.paused && d.anchor === "pv" && d.lazyPv, "用户接手：仍在暂停、锚 = 预览、挂内容");
  const s2 = r.settle("pv", true, T.settle);
  ok(s2.unpause && s2.align === "pv>ed", "用户输入 900ms 内 → 解除暂停 + 对齐");
}

// ---- BUG-148 反馈死锁：预览驱动 → 编辑器回声不得反推预览 ----
{
  console.log("\n—— BUG-148：编辑器回声不反向驱动 ——");
  const r = rig();
  r.scroll("pv", 1000); r.scroll("ed", 0);
  r.user("pv"); let d = r.scroll("pv", 1100);
  eq(d.cls, "user", "用户滚预览 → user");
  ok(d.drive, "预览驱动 → scheduleSync(preview, editor)");
  eq(r.p.src, "preview", "方向标记 = preview");
  r.prog("ed", 4400, 16); d = r.scroll("ed", 4400, 4);            // 我们把编辑器推到位
  eq(d.cls, "echo", "编辑器 scroll 是回声");
  ok(!d.drive && !d.recenter && !d.paused, "回声不推预览、不 recenter、不暂停");
  r.p.src = null;                                                 // scrollend 之后方向标记清空
  d = r.scroll("ed", 4404, 700);                                  // WKWebView：余波 700ms 后才到，位置差 4px
  ok(!d.drive && !d.recenter && !d.paused, "晚到的余波同样不推预览（没有用户输入就不是用户在滚编辑器）");
  d = r.scroll("ed", 5600, 700);                                  // 更晚的大步（1200px）：foreign → 暂停但锚在编辑器
  ok(d.paused && d.anchor === "ed" && !d.drive, "无任何输入证据的大步：暂停（锚 = 编辑器），零程序写入");
}

// ---- 自绘滚动条拖动（BUG-166v）：拖动期间 editor 是用户手里拖着的锚 ----
{
  console.log("\n—— 自绘滚动条拖动 ——");
  const r = rig();
  r.scroll("ed", 1000); r.scroll("pv", 1000);
  r.p.drag(true, r.now);                                          // __setSyncDragPaused(true)
  ok(r.p.paused && r.p.pauseSide === "ed" && r.p.src === "editor", "拖动开始：暂停、锚 = 编辑器、editor 驱动");
  r.user("ed"); let d = r.scroll("ed", 6000, 16);                 // widget 写 scrollTop，__sbDragTick 刷新 lastEditorUser
  ok(d.cls === "user" && d.paused && d.anchor === "ed" && !d.entered, "编辑器大步：仍是 editor 锚");
  r.prog("pv", 20000, 10); d = r.scroll("pv", 20000, 6);          // 我们按编辑器位置推预览，回声也是大步
  ok(d.cls === "echo" && !d.entered && d.anchor === "ed", "预览回声：不换锚");
  eq(d.lazyPv, false, "拖动中不跑预览侧懒解析（换窗由编辑器侧 renderWindowLazyAtEditor 负责）");
  r.swap(); d = r.scroll("pv", 26000, T.swapWindow + 250);        // 拖动中换窗，位移晚到（超出 swapWindow）
  ok(d.cls === "foreign" && d.anchor === "ed" && !d.reanchored && d.lazyPv === false, "拖动期间暂停状态钉在 editor，不被外来位移改写");
  r.p.drag(false, r.now);                                         // 松手
  ok(!r.p.paused && r.p.pauseSide === null && r.p.src === "editor", "拖动结束：解除暂停，仍以 editor 为锚收尾");
  r.prog("pv", 27000); d = r.scroll("pv", 27000, 16);
  ok(d.cls === "echo" && !d.paused, "收尾对齐的回声 → echo，不暂停");
}

// ---- 暂停中锚跟人走 ----
{
  console.log("\n—— 暂停中锚跟人走 ——");
  const r = rig();
  r.scroll("pv", 1000); r.scroll("ed", 1000);
  r.scroll("pv", 3000, 1000);                                     // 预览原生滚动条拖动 → 暂停（锚 = 预览）
  r.user("ed", 200); let d = r.scroll("ed", 1050, 10);            // 用户改滚编辑器（滚轮小步）
  ok(d.cls === "user" && d.reanchored && d.anchor === "ed", "另一侧有原生输入 → 锚跟到编辑器");
  d = r.scroll("pv", 3060, 50);                                   // 预览侧小步外来位移（如图片加载的布局变化）
  ok(d.cls === "foreign" && d.anchor === "ed" && !d.reanchored && !d.lazyPv, "小步外来位移不换锚（settle 会以编辑器为准纠正它）");
  const s = r.settle("ed", true, T.settle);
  ok(s.unpause && s.align === "ed>pv", "编辑器 settle 以编辑器为锚收尾");
  // 对照：锚在编辑器时预览侧来了大步外来滚动 → 多半是用户改拖预览的原生滚动条 → 换锚
  const r2 = rig();
  r2.scroll("ed", 1000); r2.scroll("pv", 1000);
  r2.user("ed"); r2.scroll("ed", 5000);
  d = r2.scroll("pv", 9000, 100);
  ok(d.cls === "foreign" && d.reanchored && d.anchor === "pv" && d.lazyPv, "暂停中预览侧大步外来滚动 → 锚换到预览、挂内容");
}

// ---- 来源判定的边界：用户输入晚于程序写入、无操作写入、载入宽限期 ----
{
  console.log("\n—— 来源判定的边界 ——");
  const r = rig();
  r.scroll("pv", 1000);
  r.prog("pv", 2000); r.scroll("pv", 2000, 16);                   // 回声到位
  r.user("pv", 100); const d = r.scroll("pv", 2600, 16);
  eq(d.cls, "user", "程序写入之后用户又滚了 → 之后的 scroll 以用户为准");
  const r2 = rig();
  r2.scroll("pv", 500);
  r2.prog("pv", 500);                                             // 写入目标 = 当前位置（无操作，不会有回声来到位）
  const d2 = r2.scroll("pv", 2000, 200);
  ok(d2.cls === "foreign" && d2.paused, "无操作写入不留 1.2s 的回声盲区：200ms 后的大步照常识别为外来滚动");
  const p = createSyncPolicy();
  ok(p.userFresh("pv", 300) && p.userFresh("ed", 300), "载入后首个 userFresh 内两侧都算有用户输入（保留旧实现初值 0 的载入宽限期）");
  p.src = "editor"; p.program("pv", 400, 0);                      // positionWindow：先标 editor 驱动，再推预览
  const d3 = p.scroll("pv", 400, 416);
  ok(d3.cls === "echo" && d3.first && !d3.big, "载入期程序写入的回声：echo；首个 scroll 事件不判大步");
  ok(!d3.drive, "载入期 positionWindow 已标 editor 驱动 → 预览回声不驱动 preview→editor");
}

// ---- settle 判据逐条保留 ----
{
  console.log("\n—— settle 判据 ——");
  const a = rig(); a.scroll("pv", 1000);                          // 未暂停 + 预览用户输入 900ms 内 → 补齐欠账（BUG-166d）
  a.user("pv");
  let s = a.settle("pv", true, 700);
  ok(!s.unpause && s.align === "pv>ed", "未暂停、用户 700ms 前滚过预览：对齐（BUG-166d 补齐欠账）");
  s = a.settle("pv", true, 300);
  ok(!s.unpause && s.align === null && s.why === "not-user", "超过 900ms：不再对齐");
  const b = rig(); b.scroll("pv", 1000); b.user("pv"); b.p.src = "editor";
  s = b.settle("pv", true, 100);
  ok(!s.unpause && s.align === null && s.why === "ed-driving", "editor 正在驱动：预览 settle 不抢方向");
  const c = rig(); c.scroll("pv", 1000); c.scroll("pv", 3000, 1000); // foreign 暂停
  s = c.settle("pv", false, T.settle);
  ok(s.unpause && s.align === null && s.why === "uncovered", "未覆盖：只解除暂停、不对齐（绝不用旧段映射拉编辑器）");
  ok(!c.p.paused && c.p.pauseSide === null, "状态已复位");
  const d = rig(); d.scroll("pv", 1000); d.scroll("pv", 3000, 1000); // 锚 = 预览
  s = d.settle("ed", true, 100);
  ok(!s.unpause && s.align === null && s.why === "anchor:pv", "锚在预览：编辑器 settle 不插手");
  const e = rig(); e.scroll("ed", 1000); e.scroll("ed", 5000, 1000); // 锚 = 编辑器，但没有任何用户输入证据
  s = e.settle("ed", true, T.settle);
  ok(!s.unpause && s.align === null && s.why === "not-user", "锚在编辑器但编辑器用户输入已过期（>900ms）：不解除暂停");
  e.user("ed");                                                   // 用户滚了编辑器
  e.scroll("ed", 5050, 10);
  s = e.settle("ed", false, T.settle);
  ok(s.unpause && s.align === null && s.why === "uncovered" && e.p.paused === false, "有用户证据但未覆盖：只解除暂停");
  const f = rig(); f.scroll("ed", 1000); f.scroll("ed", 5000, 1000);
  f.user("ed"); f.scroll("ed", 5050, 10); f.user("pv", 100);      // 用户随后滚的是预览
  s = f.settle("ed", true, T.settle);
  ok(!s.unpause && s.align === null && s.why === "not-user", "用户最近在操作预览（600ms 内）→ 编辑器 settle 沉默");
  const g = rig(); g.scroll("ed", 1000);                          // 未暂停时编辑器 settle 不做事
  s = g.settle("ed", true, 10);
  ok(!s.unpause && s.align === null && s.why === "not-paused", "未暂停：编辑器 settle 无事可做");
}

// ---- 编辑器侧常规规则：滚轮驱动 / 预览驱动期不抢 / 点击锚定窗 ----
{
  console.log("\n—— 编辑器侧常规规则 ——");
  const r = rig();
  r.scroll("ed", 1000); r.scroll("pv", 1000);
  r.user("ed"); let d = r.scroll("ed", 1120);                     // 滚轮一步 120px
  ok(d.cls === "user" && !d.paused && d.recenter && d.drive, "用户滚编辑器 → recenter + editor→preview");
  eq(r.p.src, "editor", "方向标记 = editor");
  r.user("pv", 100); d = r.scroll("ed", 1130, 10);                // 用户刚滚了预览：预览驱动期
  ok(!d.recenter && !d.drive, "预览驱动期编辑器不抢方向");
  const r2 = rig(); r2.scroll("ed", 1000); r2.scroll("pv", 1000);
  r2.p.anchorUntil = r2.now + T.clickAnchor;                      // 预览点击后的锚定窗（BUG-166w）
  r2.user("ed"); d = r2.scroll("ed", 1120);
  ok(d.recenter && !d.drive, "锚定窗内：窗口照常跟随，editor→preview 沉默");
  r2.user("ed", T.clickAnchor); d = r2.scroll("ed", 1250);        // 用户仍在滚编辑器
  ok(d.recenter && d.drive, "锚定窗过后恢复");
  const r3 = rig(); r3.scroll("pv", 1000); r3.scroll("ed", 1000);
  r3.prog("ed", 3000); d = r3.scroll("ed", 3000, 16);             // 程序跳转（导航历史 / 恢复标签页）
  ok(d.cls === "echo" && !d.paused && !d.drive && !d.recenter, "程序跳转的回声：不暂停、不触发同步（跳转流程自己负责预览）");
}

// ---- 换窗位移不驱动同步；用户净位移；谁负责挂内容（配合 src/render/skeleton.mjs 的换窗归位）----
{
  console.log("\n—— 换窗位移：不驱动、不计入用户位移；预览侧何时负责挂内容 ——");
  const r = rig();
  r.scroll("pv", 1000);
  r.user("pv"); let d = r.scroll("pv", 1100);                       // 用户滚预览
  ok(d.drive, "用户滚动驱动 preview→editor");
  d = r.scroll("pv", 1250, 16);
  ok(d.drive, "仍是用户滚动");
  r.swap(); d = r.scroll("pv", 4500, 16);                           // 用户输入仍新鲜时来了一个大步
  ok(d.cls === "user", "用户输入新鲜时换窗标记抢不走它（滚轮的 scroll 本来就比 wheel 晚到，其间会夹着换窗标记）");
  ok(d.paused && d.anchor === "pv", "无法与用户的大步区分 → 按用户大步处理：暂停，锚 = 预览");
  const s = r.settle("pv", true, 300);                              // 静置收尾（用户输入 900ms 内）
  ok(s.unpause && s.align === "pv>ed", "预览 settle 解除暂停并对齐");
  r.swap(300); d = r.scroll("pv", 4700, 100);                      // 用户已 600ms+ 没碰（惯性早结束）；换窗 100ms 后的位移
  ok(d.cls === "swap" && !d.paused && !d.drive, "用户不新鲜时的换窗位移：不暂停，也不驱动 preview→editor");
  r.user("pv", 50); r.prog("pv", 2750, 30); d = r.scroll("pv", 2750, 16); // 用户又开始滚 → 换窗归位的程序写入
  ok(d.cls === "echo" && d.drive, "归位写入的回声驱动 editor 跟随到归位后的内容");
  eq(r.p.takeShift("pv"), 3500, "用户净位移 = 150 + 100 + 3250（swap 位移与回声不计）");
  eq(r.p.takeShift("pv"), 0, "takeShift 取走后清零");
  ok(r.p.pvLazyAllowed(r.now), "未暂停、用户刚滚过预览 → 预览侧负责挂内容");
  const r2 = rig(); r2.scroll("ed", 1000);
  r2.user("ed"); r2.scroll("ed", 1100);
  ok(!r2.p.pvLazyAllowed(r2.now), "用户正在滚编辑器 → 预览的窗口必须跟着编辑器走");
  ok(r2.p.pvLazyAllowed(r2.now + 700), "两侧都静下来之后 → 允许（给空白视口补内容不会移动编辑器）");
  const r3 = rig(); r3.scroll("ed", 1000); r3.scroll("pv", 1000);
  r3.user("ed"); r3.scroll("ed", 5000);                             // 暂停，锚 = 编辑器
  ok(!r3.p.pvLazyAllowed(r3.now), "暂停且锚在编辑器 → 不行");
  r3.user("pv"); r3.scroll("pv", 1050, 10);                         // 用户改滚预览 → 锚跟到预览
  ok(r3.p.pvLazyAllowed(r3.now), "暂停且锚在预览 → 可以");
  const r4 = rig(); r4.p.drag(true, r4.now);
  ok(!r4.p.pvLazyAllowed(r4.now), "自绘滚动条拖动中 → 不行");
}

// ---- 汇总 ----
console.log(`\n${failed === 0 ? "✅ 全部通过" : "✗ 有失败"}：${passed} 通过，${failed} 失败`);
process.exit(failed === 0 ? 0 : 1);
