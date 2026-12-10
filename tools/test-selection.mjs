// SPDX-License-Identifier: Apache-2.0
//
// 文字选区必须在松开鼠标后保留——用户真机反馈"编辑器和预览都是选中后一松手就没了，没法复制"。
// 用【真实鼠标】（page.mouse）拖选，不派发合成事件：选区是浏览器的原生行为，合成事件测不出焦点与选区的互动。
// 两个机制（webkit 与 chromium 都复现）：
//   A. 预览：浏览器对"按下—拖动—松开"同样派发 click。点击定位处理器无条件执行，editor.focus() 把焦点拿走，
//      预览里刚选中的文字立刻被清掉（实测拖动中选区 20 字符，松手后 0）。
//   B. 编辑器：点击定位分几步延时完成（350ms 设光标 → 60ms 居中 → 80ms 换窗对齐）。用户点一下预览后马上去编辑器
//      拖选，迟到的 setSelectionRange 把刚选好的文字清掉（实测松手时 151 字符，1.5 秒后 0）。
// 同时守住点击定位本身不被误伤：纯点击（mousedown 已把选区折叠成光标）照旧定位。
//
// 运行：node tools/test-selection.mjs（npm run test:e2e 会带上；BROWSER=webkit 换引擎）
// 退出码：全过 0，有失败 1。
import { launch, BROWSER } from './e2e-browser.mjs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, '..');
const HTML = process.argv[2] || 'dist/index.html';
const fileUrl = 'file://' + join(ROOT, HTML);

// 60 段短文（段间空行）：预览里每段一个 <p data-src-offset>，编辑器里隔行是空行——取行时要挑有字的
const DOC = Array.from({ length: 60 }, (_, i) => `第 ${i + 1} 段：这是一段用来测试文字选择的示例文字，包含 enough English words to select ${i + 1}。\n`).join('\n');

const browser = await launch();
const page = await browser.newPage({ viewport: { width: 1200, height: 750 } });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message.slice(0, 160)));
page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|Not allowed to load local resource/.test(m.text())) errors.push(m.text().slice(0, 160)); });
await page.goto(fileUrl);
await page.waitForSelector('.cm-editor');
await page.evaluate((md) => {
  window.__cm.dispatch({ changes: { from: 0, to: window.__cm.state.doc.length, insert: md } });
}, DOC);
await page.waitForTimeout(900);

let fail = 0;
function check(ok, label, info) {
  console.log(`  ${ok ? '✓' : '✗'} ${label}${!ok && info !== undefined ? '  ← ' + JSON.stringify(info).slice(0, 300) : ''}`);
  if (!ok) fail++;
}
/** 选区快照：页面 DOM 选区长度、CodeMirror 主选区 [from, to]、焦点元素、编辑器 scrollTop */
const selState = () => page.evaluate(() => {
  const m = window.__cm.state.selection.main;
  const ae = document.activeElement;
  return { dom: String(getSelection()).length, cm: [m.from, m.to], active: ae ? (ae.className || ae.id || ae.tagName).slice(0, 24) : "", edSt: Math.round(window.__cm.scrollDOM.scrollTop) };
});
/** 真实鼠标拖选：按下 → 分 10 步移动 → （可选停留）→ 松开；返回松开前的选区快照 */
async function drag(x0, y0, x1, y1, holdMs = 0) {
  await page.mouse.move(x0, y0);
  await page.mouse.down();
  for (let i = 1; i <= 10; i++) { await page.mouse.move(x0 + (x1 - x0) * i / 10, y0 + (y1 - y0) * i / 10); await page.waitForTimeout(16); }
  if (holdMs) await page.waitForTimeout(holdMs);
  const during = await selState();
  await page.mouse.up();
  return during;
}
/** 预览第 idx 段里的一条拖选线段（确保在视口内） */
const previewSeg = (idx, len) => page.evaluate(([i, L]) => {
  const el = document.querySelectorAll('#preview p[data-src-offset]')[i];
  el.scrollIntoView({ block: 'center' });
  const r = el.getBoundingClientRect();
  return { x0: r.left + 4, y: r.top + 14, x1: r.left + Math.min(r.width - 8, L), us: +el.getAttribute('data-src-offset'), ue: +el.getAttribute('data-src-end') };
}, [idx, len]);
/** 编辑器里第一条【有字且在编辑器可视范围内】的行上的拖选线段（CM 会在视口外多渲染几行，那些行的坐标在页面外，拖不到） */
const editorSeg = (idx, len) => page.evaluate(([i, L]) => {
  const sd = window.__cm.scrollDOM.getBoundingClientRect();
  const vis = [...document.querySelectorAll('.cm-line')].filter((l) => { const r = l.getBoundingClientRect(); return l.textContent.trim() && r.top >= sd.top + 12 && r.bottom <= sd.bottom - 12; });
  const el = vis[Math.min(i, vis.length - 1)];
  const r = el.getBoundingClientRect();
  return { x0: r.left + 10, y: r.top + r.height / 2, x1: r.left + Math.min(r.width - 10, L) };
}, [idx, len]);

console.log(`文字选区（${BROWSER}，真实鼠标拖选）`);
// 1) 预览拖选：松开后选区仍在，焦点没有跑到编辑器
{
  const s = await previewSeg(2, 160);
  await page.waitForTimeout(150);
  const during = await drag(s.x0, s.y, s.x1, s.y);
  await page.waitForTimeout(700);
  const after = await selState();
  check(during.dom > 0 && after.dom === during.dom && !/cm-content/.test(after.active), '预览：拖选的文字在松开鼠标后仍然选中，焦点留在预览', { during, after });
}
// 2) 点击定位不受影响：单击（非拖选）预览某段中部 → 编辑器光标落到该段范围内
{
  const s = await previewSeg(3, 0);
  await page.waitForTimeout(150);
  const mid = await page.evaluate((i) => { const el = document.querySelectorAll('#preview p[data-src-offset]')[i]; const r = el.getBoundingClientRect(); return { x: r.left + r.width * 0.5, y: r.top + r.height / 2 }; }, 3);
  await page.mouse.click(mid.x, mid.y);
  await page.waitForTimeout(800);
  const st = await selState();
  check(st.cm[0] === st.cm[1] && st.cm[0] >= s.us && st.cm[0] < s.ue, '预览：纯点击仍然定位编辑器光标（落在被点的段落范围内）', { cm: st.cm, range: [s.us, s.ue] });
}
// 3) 编辑器拖选：松开后选区仍在
{
  const s = await editorSeg(4, 220);
  const during = await drag(s.x0, s.y, s.x1, s.y);
  await page.waitForTimeout(300);
  const after = await selState();
  const len = after.cm[1] - after.cm[0];
  check(during.dom > 0 && len > 0 && after.dom === len, '编辑器：拖选的文字在松开鼠标后仍然选中', { during, after });
}
// 4) 点预览后马上在编辑器拖选：迟到的定位步骤不得清掉选区
{
  const s = await previewSeg(5, 0);
  await page.waitForTimeout(150);
  const mid = await page.evaluate((i) => { const el = document.querySelectorAll('#preview p[data-src-offset]')[i]; const r = el.getBoundingClientRect(); return { x: r.left + r.width * 0.5, y: r.top + r.height / 2 }; }, 5);
  await page.mouse.click(mid.x, mid.y);
  await page.waitForTimeout(200);
  const e = await editorSeg(2, 220);
  const during = await drag(e.x0, e.y, e.x1, e.y);
  const t0 = await selState();
  await page.waitForTimeout(1500);
  const t1 = await selState();
  const len = t1.cm[1] - t1.cm[0];
  check(during.dom > 0 && len === during.dom && t0.cm[1] - t0.cm[0] === len, '编辑器：点一下预览后立刻拖选，选区不会被迟到的点击定位清掉（1.5 秒后仍在）', { during, t0, t1 });
}
check(errors.length === 0, '全程无脚本错误', errors);

await browser.close();
console.log(fail === 0 ? '✅ 全部通过' : `❌ ${fail} 项失败`);
process.exit(fail === 0 ? 0 : 1);
