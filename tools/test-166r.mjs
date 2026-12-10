// BUG-166r/s 回归：拖滚动条场景的巨大选区 + 失控自动滚动。
// 三用例：
//  A. mouseSelectionStyle 保险丝：mousedown 落内容区→视口被搬 3 行+→get() 返回折叠 cursor(anchor)，
//     巨大选区不再产生（正常小拖选不受影响）。
//  B. 50ms 循环看门狗：触发边缘自动滚动后停止 mousemove >300ms → 循环自停（scrollTop 不再增长）。
//  C. 正常拖选不受影响：无滚动搬动时 select 范围=拖过字符数。
import { webkit } from 'playwright-core';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');   // 由文件位置推导，不依赖启动时的工作目录
const MD = await readFile(join(ROOT, 'example/Quantum_Many-Particle_Systems_Negele_Orland_1998.md'), 'utf8');
const APP = 'file://' + join(ROOT, 'dist/index.html');
const log = (...a) => console.log('[166r]', ...a);
let fail = 0;

// 打开页面并灌入 1.38MB 文档：走 CM dispatch（与其余 e2e 一致）。旧写法用 Playwright 的键盘输入法通道灌入整本书，
// 在 WebKit 下直接挂死——脚本零输出直到被杀（BUG-176）。各用例自己派发鼠标事件，不依赖键盘路径。
async function openDocPage(browser) {
  const p = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  p.on('pageerror', e => { log('PAGEERROR:', e.message.slice(0, 300)); fail++; });
  await p.goto(APP);
  await p.waitForSelector('.cm-editor');
  await p.evaluate((md) => {
    window.__cm.dispatch({ changes: { from: 0, to: window.__cm.state.doc.length, insert: md } });
  }, MD);
  await p.waitForTimeout(3000);   // 等首次窗口渲染（>200KB 走 renderWindow 异步）
  return p;
}

const browser = await webkit.launch();
const page = await openDocPage(browser);
const info = await page.evaluate(() => ({
  hasCm: !!window.__cm, len: window.__cm?.state.doc.length || 0,
  // 保险丝注册在编辑器实例的 state 上（app.js 经 CM.EditorView.mouseSelectionStyle.of 注入）。
  // 不能查 window.CM.mouseSelectionStyle 独立导出——@codemirror/view 6.36+ 无此命名导出，
  // 它只是 EditorView 的静态 Facet（用例 A-F 也全是行为断言，依赖的是注册结果而非导出）。
  hasFacet: (() => {
    try { return (window.__cm.state.facet(window.CM.EditorView.mouseSelectionStyle) || []).length > 0; }
    catch (_) { return false; }
  })(),
}));
log('doc:', info);
if (!info.hasCm || info.len < 500000 || !info.hasFacet) { log('FATAL: preconditions failed'); await browser.close(); process.exit(1); }

// ---------- 用例 A：保险丝 ----------
// mousedown 落在内容区中部（可见视口坐标）→ 程序搬视口 500px（模拟失控滚动）→ mousemove → mouseup
const a = await page.evaluate(() => {
  const v = window.__cm;
  const sd = v.scrollDOM;
  const sr = sd.getBoundingClientRect(); // 可视区（不是 contentDOM——滚动后其 top 为负）
  const down = { x: sr.left + 300, y: sr.top + 200 };
  v.contentDOM.dispatchEvent(new MouseEvent('mousedown', {
    bubbles: true, cancelable: true, button: 0, buttons: 1, clientX: down.x, clientY: down.y, view: window,
  }));
  sd.scrollTop += 500; // 模拟 50ms 循环失控滚动（>3 行）
  document.dispatchEvent(new MouseEvent('mousemove', { bubbles: true, button: 0, buttons: 1, clientX: down.x, clientY: down.y + 50, view: window }));
  const selDuring = { from: v.state.selection.main.from, to: v.state.selection.main.to };
  document.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, button: 0, clientX: down.x, clientY: down.y + 50, view: window }));
  const selAfter = { from: v.state.selection.main.from, to: v.state.selection.main.to };
  return { selDuring, selAfter, span: selAfter.to - selAfter.from };
});
log('A: after viewport heist + mousemove, sel span =', a.span);
if (a.span > 20000) { log('FAIL A: 巨大选区未拦截（span>20000）'); fail++; } else log('PASS A: 选区被保险丝折叠/限制');

// ---------- 用例 B：50ms 循环看门狗 ----------
const b = await page.evaluate(async () => {
  const v = window.__cm;
  const sd = v.scrollDOM;
  const sr = sd.getBoundingClientRect(); // 可见视口坐标
  const down = { x: sr.left + 100, y: sr.top + 150 };
  v.contentDOM.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true, button: 0, clientX: down.x, clientY: down.y, view: window }));
  const vpBot = sr.top + sr.height; // scrollParents.y rect bottom ≈ scroller bottom
  document.dispatchEvent(new MouseEvent('mousemove', { bubbles: true, button: 0, buttons: 1, clientX: down.x, clientY: vpBot - 2, view: window }));
  await new Promise(rs => setTimeout(rs, 100)); // 循环已启动
  const t1 = sd.scrollTop;
  await new Promise(rs => setTimeout(rs, 600)); // >300ms 无 mousemove → 看门狗应停
  const t2 = sd.scrollTop;
  document.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, button: 0, clientX: down.x, clientY: vpBot - 2, view: window }));
  return { t1, t2, drifted: t2 - t1 };
});
log('B: watchdog drift after 600ms no-move =', b.drifted, 'px');
if (b.drifted > 60) { log('FAIL B: 50ms 循环未在看门狗处停止（漂移>60px）'); fail++; } else log('PASS B: 循环已停');

// ---------- 用例 C：正常拖选不受影响 ----------
const c = await page.evaluate(() => {
  const v = window.__cm;
  const sr = v.scrollDOM.getBoundingClientRect(); // 可见视口坐标（不受滚动影响）
  const y = sr.top + 250;
  v.contentDOM.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true, button: 0, clientX: sr.left + 100, clientY: y, view: window }));
  document.dispatchEvent(new MouseEvent('mousemove', { bubbles: true, button: 0, buttons: 1, clientX: sr.left + 300, clientY: y + 30, view: window }));
  document.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, button: 0, clientX: sr.left + 300, clientY: y + 30, view: window }));
  const m = v.state.selection.main;
  return { from: m.from, to: m.to, span: m.to - m.from };
});
log('C: normal drag span =', c.span);
if (c.span === 0) { log('WARN C: 拖选被折叠成光标（可能误杀）'); fail++; }
else if (c.span > 30000) { log('FAIL C: 正常拖选产生异常大跨度', c.span); fail++; }
else log('PASS C: 正常拖选保留');

await browser.close();

// ---------- 用例 D：自绘滚动条（166v）----------
const d = await (async () => {
  const browser2 = await webkit.launch();
  let fail2 = 0;
  try {
    const page2 = await openDocPage(browser2);
    const info = await page2.evaluate(() => ({
      bar: !!document.querySelector('.mdex-sb'),
      thumb: !!document.querySelector('.mdex-sb-thumb'),
      visible: document.querySelector('.mdex-sb')?.style.display !== 'none',
      nativeHidden: false,
    }));
    console.log('[166r] D: bar/thumb exist =', info.bar, info.thumb, 'visible =', info.visible);
    if (!info.bar || !info.thumb || !info.visible) { console.log('FAIL D1: 自绘滚动条未挂载/未显示'); fail2++; }
    // D2：拖动 thumb 到 60% 深度 → scrollTop 应同步、探针无 ED 跳变行（无原生条）
    const box = await page2.locator('.mdex-sb').boundingBox();
    const thumbTop = await page2.evaluate(() => {
      const t = document.querySelector('.mdex-sb-thumb');
      return t ? t.getBoundingClientRect().top : 0;
    });
    await page2.mouse.move(box.x + 5, thumbTop + 5);
    await page2.mouse.down();
    await page2.mouse.move(box.x + 5, box.y + box.height * 0.6, { steps: 10 });
    await page2.waitForTimeout(120);
    const st1 = await page2.evaluate(() => window.__cm.scrollDOM.scrollTop);
    await page2.mouse.move(box.x + 5, box.y + box.height * 0.6, { steps: 2 });
    await page2.waitForTimeout(120);
    const st2 = await page2.evaluate(() => window.__cm.scrollDOM.scrollTop);
    await page2.mouse.up();
    await page2.waitForTimeout(400);
    const after = await page2.evaluate(() => ({
      st: window.__cm.scrollDOM.scrollTop,
      sel: window.__cm.state.selection.main.to - window.__cm.state.selection.main.from,
      paused: undefined,
    }));
    console.log('[166r] D2: drag mid → scrollTop', Math.round(st1), '→', Math.round(st2), '→ after up:', Math.round(after.st), 'sel span =', after.sel);
    const total = await page2.evaluate(() => window.__cm.scrollDOM.scrollHeight - window.__cm.scrollDOM.clientHeight);
    const frac = after.st / total;
    if (frac < 0.3 || frac > 0.9) { console.log('FAIL D2: 拖到 60% 但落点', (frac * 100).toFixed(1) + '%'); fail2++; }
    if (after.sel > 100) { console.log('FAIL D2: 拖动产生选区 span=' + after.sel); fail2++; }
    // D3：拖动后点击编辑区 → 光标应落在视口内行（不跳远处）
    await page2.mouse.click(400, 450);
    await page2.waitForTimeout(300);
    const clickPos = await page2.evaluate(() => {
      const v = window.__cm, m = v.state.selection.main;
      const blk = v.lineBlockAt(m.head);
      return { head: m.head, top: blk.top, st: v.scrollDOM.scrollTop, ch: v.scrollDOM.clientHeight };
    });
    const inVp = clickPos.top >= clickPos.st - 100 && clickPos.top <= clickPos.st + clickPos.ch + 100;
    console.log('[166r] D3: click after drag → head', clickPos.head, 'block top', Math.round(clickPos.top), 'viewport', Math.round(clickPos.st), '-', Math.round(clickPos.st + clickPos.ch), inVp ? '(in viewport ✓)' : '(OUT OF VIEWPORT ✗)');
    if (!inVp) fail2++;
    // D4：轨道空白点击 = 翻页
    const before = await page2.evaluate(() => window.__cm.scrollDOM.scrollTop);
    const box2 = await page2.locator('.mdex-sb').boundingBox();
    await page2.mouse.click(box2.x + 5, box2.y + box2.height * 0.8);
    await page2.waitForTimeout(200);
    const paged = await page2.evaluate(() => window.__cm.scrollDOM.scrollTop);
    console.log('[166r] D4: track click paged', Math.round(before), '→', Math.round(paged), '(Δ' + Math.round(paged - before) + ')');
    if (paged - before < 100) { console.log('FAIL D4: 轨道点击未翻页'); fail2++; }
  } catch (err) {
    console.log('[166r] D ERROR:', err.message); fail2++;
  }
  await browser2.close();
  return fail2;
})();
if (d > 0) { log('❌ D 组 ' + d + ' 项失败'); fail += d; } else log('PASS D: 自绘滚动条 拖动/点击/翻页 全通过');

// ---------- 用例 E：拖动实时同步 + 点击对齐（166v 补）----------
const e = await (async () => {
  const b3 = await webkit.launch();
  let f3 = 0;
  try {
    const p3 = await openDocPage(b3);
    // E1: 拖动过程中预览应实时跟随（拖到 50% 中途采样，preview scrollTop 应已明显离开起点比例）
    const box = await p3.locator('.mdex-sb').boundingBox();
    const thumbTop = await p3.evaluate(() => document.querySelector('.mdex-sb-thumb').getBoundingClientRect().top);
    await p3.mouse.move(box.x + 5, thumbTop + 5);
    await p3.mouse.down();
    await p3.mouse.move(box.x + 5, box.y + box.height * 0.5, { steps: 8 });
    // 预览跟上需要两步：编辑器中心落在已挂窗口外时，拖动的每一拍只是"按编辑器中心换窗解析"（1.38MB 文档一窗
    // ~100–300ms，机器负载高时更久）；解析完成后的【下一拍】才真正推预览。所以固定等 300ms 会误报——
    // 快速拖到位后 8 步都在解析完成前走完、再没有新的一拍（实测约 15 次里 1 次，只在负载高时出现）。
    // 真实拖动时手一直在微动；这里同样每 100ms 轻推一点（鼠标仍按着），最多等 1.5s，采样预览第一次跟上的时刻。
    const sample = () => p3.evaluate(() => ({
      ed: window.__cm.scrollDOM.scrollTop,
      edMax: window.__cm.scrollDOM.scrollHeight - window.__cm.scrollDOM.clientHeight,
      pv: document.getElementById('preview').scrollTop,
      pvMax: document.getElementById('preview').scrollHeight - document.getElementById('preview').clientHeight,
    }));
    let mid = await sample(), waited = 0;
    for (let i = 0; i < 15 && mid.pv / (mid.pvMax || 1) < 0.05; i++) {
      await p3.waitForTimeout(100); waited += 100;
      await p3.mouse.move(box.x + 5, box.y + box.height * (0.5 + 0.003 * (i + 1)));   // 仍按着：模拟手的小幅移动
      await p3.waitForTimeout(80); waited += 80;
      mid = await sample();
    }
    console.log('[166r] E1: 拖到 50% 后预览', mid.pv / (mid.pvMax || 1) < 0.05 ? '1.5s 内仍未跟上' : '跟上用了 ~' + waited + 'ms');
    const rEdM = mid.ed / mid.edMax, rPvM = mid.pv / (mid.pvMax || 1);
    console.log('[166r] E1: mid-drag ed ratio', rEdM.toFixed(2), 'pv ratio', rPvM.toFixed(2));
    if (rEdM > 0.2 && rPvM < 0.05) { console.log('FAIL E1: 拖动中预览未跟随'); f3++; }
    // 拖到 50%：编辑器自己就该在 ~50%。以前滑块几何不随文档刷新（BUG-195），一拖先跳到文档末尾（比例 1.00），
    // 预览跟着跑到末尾——这条断言以前没有，所以一直没发现。
    if (rEdM < 0.35 || rEdM > 0.65) { console.log('FAIL E1b: 拖到 50% 时编辑器落在 ' + rEdM.toFixed(2) + '（滑块几何不对）'); f3++; }
    if (rEdM > 0.2 && Math.abs(rPvM - rEdM) > 0.15) { console.log('FAIL E1c: 拖动中预览比例 ' + rPvM.toFixed(2) + ' 与编辑器 ' + rEdM.toFixed(2) + ' 不一致'); f3++; }
    // E2: 松手后（不滚轮）预览应已对齐
    await p3.mouse.move(box.x + 5, box.y + box.height * 0.55, { steps: 4 });
    await p3.mouse.up();
    await p3.waitForTimeout(500);
    const afterUp = await p3.evaluate(() => ({
      ed: window.__cm.scrollDOM.scrollTop,
      pv: document.getElementById('preview').scrollTop,
      edMax: window.__cm.scrollDOM.scrollHeight - window.__cm.scrollDOM.clientHeight,
      pvMax: document.getElementById('preview').scrollHeight - document.getElementById('preview').clientHeight,
    }));
    const rEd = afterUp.ed / afterUp.edMax, rPv = afterUp.pv / (afterUp.pvMax || 1);
    console.log('[166r] E2: after release ed ratio', rEd.toFixed(2), 'pv ratio', rPv.toFixed(2));
    if (Math.abs(rEd - rPv) > 0.15) { console.log('FAIL E2: 松手后预览未对齐'); f3++; }
    // E3: 点击编辑区（无滚动）→ 预览对齐保持（不再需要滚轮唤醒）
    await p3.mouse.click(400, 450);
    await p3.waitForTimeout(400);
    const afterClick = await p3.evaluate(() => ({
      ed: window.__cm.scrollDOM.scrollTop,
      pv: document.getElementById('preview').scrollTop,
      edMax: window.__cm.scrollDOM.scrollHeight - window.__cm.scrollDOM.clientHeight,
      pvMax: document.getElementById('preview').scrollHeight - document.getElementById('preview').clientHeight,
    }));
    const rEd2 = afterClick.ed / afterClick.edMax, rPv2 = afterClick.pv / (afterClick.pvMax || 1);
    console.log('[166r] E3: after click ed ratio', rEd2.toFixed(2), 'pv ratio', rPv2.toFixed(2));
    if (Math.abs(rEd2 - rPv2) > 0.15) { console.log('FAIL E3: 点击后预览失步'); f3++; }
  } catch (err) { console.log('[166r] E ERROR:', err.message); f3++; }
  await b3.close();
  return f3;
})();
if (e > 0) { log('❌ E 组 ' + e + ' 项失败'); fail += e; } else log('PASS E: 拖动实时跟随 + 松手/点击对齐 全通过');

// ---------- 用例 F：预览点击定位对称性（166w）----------
const f = await (async () => {
  const b4 = await webkit.launch();
  let f4 = 0;
  try {
    const p4 = await openDocPage(b4);
    // 先滚预览到中部（滑预览 = 用户语义），停稳。
    // 必须带滚轮事件：只赋值 scrollTop 没有任何用户输入 → 预览侧懒解析不触发 → 视口停在空白 spacer 上，
    // 点击落在空白处，测的就不是"点击定位对称性"（BUG-179 的假阳性就是这么来的）。
    await p4.evaluate(() => {
      const pv = document.getElementById('preview');
      pv.dispatchEvent(new WheelEvent('wheel', { deltaY: 100, bubbles: true, cancelable: true }));
      pv.scrollTop = (pv.scrollHeight - pv.clientHeight) * 0.4;
    });
    // 等视口中心被已挂块覆盖（懒解析 + 换窗归位），最多 3s
    const centerCovered = () => p4.evaluate(() => {
      const pv = document.getElementById('preview'), pr = pv.getBoundingClientRect();
      const el = document.elementFromPoint(pr.left + pr.width / 2, pr.top + pv.clientHeight / 2);
      return !!(el && el.closest('[data-src-offset]'));
    });
    let covered = false;
    for (let i = 0; i < 30 && !covered; i++) { await p4.waitForTimeout(100); covered = await centerCovered(); }
    if (!covered) { console.log('FAIL F0: 预览滚到中部后视口中心仍是空白 spacer（懒解析 / 换窗归位没有把内容挂上来）'); f4++; }
    // 点预览中部某内容块；记下点中的单元与其源偏移（块内按像素比例，同 click.mjs 的算法）
    const pvBox = await p4.locator('#preview').boundingBox();
    const clickOff = await p4.evaluate(() => {
      const pv = document.getElementById('preview'), pr = pv.getBoundingClientRect();
      const y = pr.top + pv.clientHeight / 2;
      const el = document.elementFromPoint(pr.left + pr.width / 2, y);
      const unit = el && el.closest('[data-src-offset]');
      if (!unit) return -1;
      const us = parseInt(unit.getAttribute('data-src-offset'), 10), ue = parseInt(unit.getAttribute('data-src-end'), 10);
      const ur = unit.getBoundingClientRect();
      const ratio = ur.height > 0 ? Math.max(0, Math.min(1, (y - ur.top) / ur.height)) : 0;
      return ue > us ? Math.round(us + ratio * (ue - us)) : us;
    });
    await p4.mouse.click(pvBox.x + pvBox.width / 2, pvBox.y + pvBox.height / 2);
    await p4.waitForTimeout(1200); // 等 editor 滚动+锚定窗
    const r = await p4.evaluate(() => {
      const v = window.__cm, pv = document.getElementById('preview');
      // 点击的预览中心 Y 对应源 off：读预览中心块
      const pr = pv.getBoundingClientRect();
      const midAbs = pr.top + pv.clientHeight / 2;
      const vc = pv.querySelector('.vcontent') || pv;
      // 块内像素插值：目录区单个块可跨数万字符，只拿块【起点】当"预览中心偏移"会粗到误判对齐失败。
// 预览中心落在块内 (midAbs - top) / 高度 的位置 → 按比例映射到 [data-src-offset, data-src-end]。无 data-src-end 时退回块起点。
      // 只在视口中心【确实落在这个块里】时才插值：落在块外（空白 spacer）不能外推——旧写法把 40% 处的空白
      // 外推出 414074，编辑器其实老实停在了被点位置（BUG-179 的假阳性）。
      let pOff = -1;
      for (const k of vc.children) {
        const rr = k.getBoundingClientRect();
        if (rr.top > midAbs) break;
        if (!(midAbs >= rr.top && midAbs < rr.bottom)) continue;
        const s0 = parseInt(k.getAttribute('data-src-offset') || '', 10);
        const s1 = parseInt(k.getAttribute('data-src-end') || '', 10);
        pOff = (isFinite(s1) && s1 > s0 && s1 - s0 < 20000 && rr.bottom > rr.top) ? s0 + ((midAbs - rr.top) / (rr.bottom - rr.top)) * (s1 - s0) : s0;   // 巨型块不插值
      }
      // editor 视口中心对应源 off
      const sd = v.scrollDOM;
      const sr = sd.getBoundingClientRect();
      const eOff = v.posAtCoords({ x: sr.left + 30, y: sr.top + sd.clientHeight / 2 }) ?? -1;
      return { pOff, eOff, edSt: Math.round(sd.scrollTop), pvSt: Math.round(pv.scrollTop) };
    });
    // 166w③：居中验证——视口中心源 off 与点击 off 差（金标准，下面 F 主断言）。
    // 注：lineBlockAt/coordsAtPos 在 1.38MB 未收敛区都测出过 -125% 假阴性，不可用作
    // 贴边探针；"视口中心=点击位置"即等价于"点击内容居中"（视口中心对着它）。
    const diff = Math.abs(r.pOff - r.eOff);
    console.log('[166r] F: 点击 off=' + clickOff + ' | 预览点击后 中心 off: pv=' + r.pOff + ' ed=' + r.eOff + ' |Δ|=' + diff + (diff < 4000 ? ' ✓' : ' ✗ 不齐'));
    if (diff >= 4000) f4++;
    // 编辑器中心应落在点中的内容上（点击定位的本体；上面那条是"预览仍显示同一处"的对称性）
    if (clickOff >= 0 && r.eOff >= 0) {
      const d2 = Math.abs(clickOff - r.eOff);
      console.log('[166r] F2: 编辑器中心 vs 点击 off |Δ|=' + d2 + (d2 < 4000 ? ' ✓' : ' ✗ 编辑器没对到点击处'));
      if (d2 >= 4000) f4++;
    }
  } catch (err) { console.log('[166r] F ERROR:', err.message); f4++; }
  await b4.close();
  return f4;
})();
if (f > 0) { log('❌ F 组 ' + f + ' 项失败'); fail += f; } else log('PASS F: 预览点击定位与编辑器中心对齐（对称）');

// ---------- 用例 G：自绘滚动条滑块几何随文档刷新（换了文档、没滚动也要刷新；BUG-195）----------
const g = await (async () => {
  const b5 = await webkit.launch();
  let f5 = 0;
  try {
    const p5 = await openDocPage(b5);
    const geo = await p5.evaluate(() => { const sd = window.__cm.scrollDOM, th = document.querySelector('.mdex-sb-thumb'); return { ch: sd.clientHeight, sh: sd.scrollHeight, thumbH: th.getBoundingClientRect().height }; });
    const want = Math.max(28, geo.ch * geo.ch / geo.sh);
    console.log('[166r] G: 滑块长度', Math.round(geo.thumbH), '期望', Math.round(want), '（1.38MB 文档，没滚动过）');
    if (Math.abs(geo.thumbH - want) > 2) { console.log('FAIL G1: 换文档后没滚动，滑块长度没刷新'); f5++; }
    // 刚打开就拖到轨道 50%：编辑器应落在 ~50%，而不是文档末尾
    const box = await p5.locator('.mdex-sb').boundingBox();
    const thumbTop = await p5.evaluate(() => document.querySelector('.mdex-sb-thumb').getBoundingClientRect().top);
    await p5.mouse.move(box.x + 5, thumbTop + 5);
    await p5.mouse.down();
    await p5.mouse.move(box.x + 5, box.y + box.height * 0.5, { steps: 8 });
    const r = await p5.evaluate(() => { const sd = window.__cm.scrollDOM; return sd.scrollTop / (sd.scrollHeight - sd.clientHeight); });
    await p5.mouse.up();
    console.log('[166r] G: 刚打开就拖到 50% → 编辑器比例', r.toFixed(2));
    if (r < 0.35 || r > 0.65) { console.log('FAIL G2: 拖到 50% 却落在 ' + r.toFixed(2)); f5++; }
  } catch (err) { console.log('[166r] G ERROR:', err.message); f5++; }
  await b5.close();
  return f5;
})();
if (g > 0) { log('❌ G 组 ' + g + ' 项失败'); fail += g; } else log('PASS G: 自绘滚动条滑块几何随文档刷新');

log(fail === 0 ? '✅ 全部通过' : `❌ ${fail} 项失败`);
process.exit(fail === 0 ? 0 : 1);
