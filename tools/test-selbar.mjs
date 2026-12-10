// SPDX-License-Identifier: Apache-2.0
//
// 选区工具条 + 右键还给系统菜单（用户反馈：有选区时右键只弹「AI 辅助」，把大家最常用的拷贝 / 粘贴 / 查询 / 翻译挡住了）。
// 网页引擎不开放"往系统右键菜单里加条目"的接口，所以做法是：右键不再拦截（仍是系统菜单），AI 入口改成鼠标选中
// 文字后浮现在选区上方的工具条。用【真实鼠标】验证（合成事件测不出拖选与焦点）：
//   A. 拖选 → 工具条出现在选区上方、靠近松开鼠标的那一端（反向拖选也是）
//   B. 有选区时右键：contextmenu 事件没有被 preventDefault（系统菜单得以出现），旧的单条目迷你菜单已不存在
//   C. 点工具条的 ✨：打开 AI 面板，面板里是刚选中的那段文字，编辑区选区没有被破坏
//   D. 收起：Esc、输入、滚动、点别处、选区消失；纯点击（没有选区）不显示；双击选词会显示
//
// 运行：node tools/test-selbar.mjs（npm run test:e2e 会带上；BROWSER=webkit 换引擎）
// 退出码：全过 0，有失败 1。
import { launch, BROWSER } from './e2e-browser.mjs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, '..');
const HTML = process.argv[2] || 'dist/index.html';
const fileUrl = 'file://' + join(ROOT, HTML);

const browser = await launch();
// 哑配置：只为通过 hasCfg() 让面板能打开，不会发起任何请求
const ctx = await browser.newContext({ viewport: { width: 1200, height: 750 } });
await ctx.addInitScript(() => {
  localStorage.setItem('md-ai-provider', 'openai');
  localStorage.setItem('md-ai-endpoint', 'https://example.invalid/v1');
  localStorage.setItem('md-ai-model', 'smoke-model');
  localStorage.setItem('md-ai-key', 'smoke-key');
});
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message.slice(0, 160)));
page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|Not allowed to load local resource/.test(m.text())) errors.push(m.text().slice(0, 160)); });
await page.goto(fileUrl);
await page.waitForSelector('.cm-editor');
await page.waitForTimeout(900);
// 每行控制在一屏宽以内（不折行）：折行后"行的竖直中点"落在第二行上，拖选的横向范围就不在文字里了
const DOC = Array.from({ length: 80 }, (_, i) => `第 ${i + 1} 段：选区工具条示例文字 words to select ${i + 1}。\n`).join('\n');
await page.evaluate((md) => { window.__cm.dispatch({ changes: { from: 0, to: window.__cm.state.doc.length, insert: md } }); }, DOC);
await page.waitForTimeout(900);
// 记录 contextmenu 事件是否被应用 preventDefault：这个监听器挂在 document 上（冒泡阶段，晚于应用挂在编辑区上的处理器）
await page.evaluate(() => { window.__ctx = []; document.addEventListener('contextmenu', (e) => { window.__ctx.push(e.defaultPrevented); }); });

let fail = 0;
function check(ok, label, info) {
  console.log(`  ${ok ? '✓' : '✗'} ${label}${!ok && info !== undefined ? '  ← ' + JSON.stringify(info).slice(0, 320) : ''}`);
  if (!ok) fail++;
}
/** 编辑器里第一条【有字且在编辑器可视范围内】的行 */
const textLine = () => page.evaluate(() => {
  const sd = window.__cm.scrollDOM.getBoundingClientRect();
  const vis = [...document.querySelectorAll('.cm-line')].filter((l) => { const r = l.getBoundingClientRect(); return l.textContent.trim() && r.top >= sd.top + 12 && r.bottom <= sd.bottom - 60; });
  const el = vis[4];
  const r = el.getBoundingClientRect();
  const range = document.createRange(); range.selectNodeContents(el);       // 文字本身的右边界（.cm-line 是块级，撑满整行宽）
  const textRight = range.getBoundingClientRect().right;
  return { x0: r.left + 10, x1: Math.min(textRight - 24, r.left + 300), y: r.top + r.height / 2, text: el.textContent };   // 不越过文字末尾（越过后选区停在行尾，"靠近松开点"的断言没有意义）
});
const bar = () => page.evaluate(() => { const b = document.getElementById('ai-selbar'); const r = b.getBoundingClientRect(); return { hidden: b.hidden, x: r.left, y: r.top, w: r.width, h: r.height, cx: r.left + r.width / 2, bottom: r.bottom }; });
const sel = () => page.evaluate(() => { const m = window.__cm.state.selection.main; return [m.from, m.to]; });
/** 真实鼠标拖选（反向时 from > to） */
async function drag(x0, x1, y) {
  await page.mouse.move(x0, y); await page.mouse.down();
  for (let i = 1; i <= 10; i++) { await page.mouse.move(x0 + (x1 - x0) * i / 10, y); await page.waitForTimeout(16); }
  await page.mouse.up();
  await page.waitForTimeout(150);
}
const selTop = () => page.evaluate(() => { const v = window.__cm, m = v.state.selection.main; const a = v.coordsAtPos(m.from), b = v.coordsAtPos(m.to); return Math.min(a.top, b.top); });

console.log(`选区工具条 / 右键（${BROWSER}，真实鼠标）`);
// ---- A. 正向拖选 ----
const L = await textLine();
await drag(L.x0, L.x1, L.y);
let sb = await bar();
check(!sb.hidden, '拖选文字后：选区上方浮现工具条', sb);
check(!sb.hidden && sb.bottom <= (await selTop()) + 2, '工具条在选区上方（不压住选中的文字）', { bar: sb, selTop: await selTop() });
check(!sb.hidden && Math.abs(sb.cx - L.x1) < sb.w, '工具条靠近松开鼠标的那一端', { barCx: sb.cx, mouseX: L.x1, w: sb.w });
const s1 = await sel();
// ---- A. 反向拖选（从右往左）----
await drag(L.x1, L.x0 + 40, L.y);
sb = await bar();
check(!sb.hidden && Math.abs(sb.cx - (L.x0 + 40)) < sb.w, '反向拖选（从右往左）：工具条仍靠近松开鼠标的那一端', { barCx: sb.cx, mouseX: L.x0 + 40, w: sb.w });
// ---- B. 有选区时右键：不再拦截 ----
await page.mouse.click(L.x0 + 120, L.y, { button: 'right' });
await page.waitForTimeout(200);
const ctxLog = await page.evaluate(() => window.__ctx.slice());
check(ctxLog.length > 0 && ctxLog.every((p) => p === false), '有选区时右键：contextmenu 事件没有被取消（系统菜单得以出现）', ctxLog);
check(await page.evaluate(() => !document.getElementById('ai-ctx')), '旧的"只有 AI 辅助"迷你菜单已不存在');
check(await page.evaluate(() => window.__mdex.errors().length === 0), '右键没有产生未捕获异常');
// ---- C. 点工具条打开 AI 面板 ----
await drag(L.x0, L.x1, L.y);
const before = await sel();
sb = await bar();
await page.mouse.click(sb.cx, sb.y + sb.h / 2);
await page.waitForTimeout(400);
const pop = await page.evaluate(() => ({ hidden: document.getElementById('ai-pop').hidden, text: document.getElementById('ai-pop').innerText.slice(0, 400), focus: (document.activeElement || {}).id || '' }));
const selectedText = await page.evaluate(([a, b]) => window.__cm.state.doc.toString().slice(a, b), before);
check(!pop.hidden && pop.text.includes(selectedText.trim().slice(0, 20)), '点工具条的 ✨：打开 AI 面板，面板里是刚选中的那段文字', { pop: pop.text.slice(0, 80), expected: selectedText.slice(0, 30) });
check((await bar()).hidden, '打开面板后工具条收起');
await page.keyboard.press('Escape'); await page.waitForTimeout(250);
check(await page.evaluate(() => document.getElementById('ai-pop').hidden), 'Esc 关闭 AI 面板');
// ---- C2. 切语言后工具条文案跟着变（BUG-194：以前 15 种语言里显示的都是英文 "AI Copilot"）----
// 图标 ✨ 在每种语言里都在，且语言之间只有文案变、语序按各自语言的惯例（BUG-196：图标原先写在按钮自己的文本里，
// 被 data-i18n 的 textContent 替换冲掉，17 种语言（含中文）都只剩文字）。法语等语言 "IA" 在后是那些语言的语序
// （中心词在前、修饰语在后），不是显示方向出了问题：除 ar / ur 外都是 ltr，屏幕顺序 = 字符串顺序。
await drag(L.x0, L.x1, L.y);
const labels = {}, iconBad = [];
for (const lang of ['zh', 'en', 'ja', 'de', 'fr', 'ar']) {
  await page.evaluate((l) => window.__mdex.test.setLang(l), lang);
  await page.waitForTimeout(150);
  const st = await page.evaluate(() => {
    const b = document.getElementById('ai-selbar-ai');
    const icon = b.firstElementChild, label = b.querySelector('[data-i18n]');
    const words = label.textContent.trim().split(/\s+/).map((w) => { const i = label.textContent.indexOf(w); const r = document.createRange(); r.setStart(label.firstChild, i); r.setEnd(label.firstChild, i + w.length); return { w, x: r.getBoundingClientRect().left }; });
    const pn = document.getElementById('ai-preset-new');
    return { label: label.textContent.trim(), icon: icon.textContent, iconLeft: icon.getBoundingClientRect().left, labelLeft: label.getBoundingClientRect().left,
      dir: document.documentElement.dir, visual: words.sort((a, b2) => a.x - b2.x).map((w) => w.w).join(' '),
      presetNew: pn.textContent.trim(), presetOk: pn.firstElementChild.textContent === '+' && pn.lastElementChild.textContent.trim().length > 0 };
  });
  labels[lang] = st.label;
  if (st.icon !== '✨' || !st.presetOk) iconBad.push(`${lang}: icon=${st.icon} presetNew=${st.presetNew}`);
  // 阿拉伯语界面整体 rtl：图标在文案的右侧；其余语言在左侧。文案内部：ltr 语言屏幕顺序 = 字符串顺序
  const iconRight = st.iconLeft > st.labelLeft;
  if ((lang === 'ar') !== iconRight) iconBad.push(`${lang}: 图标应在文案的${lang === 'ar' ? '右' : '左'}侧（dir=${st.dir}）`);
  if (lang !== 'ar' && st.visual !== st.label) iconBad.push(`${lang}: 屏幕顺序 "${st.visual}" ≠ 字符串顺序 "${st.label}"`);
}
check(labels.ja === 'AI コパイロット' && labels.de === 'AI-Copilot' && labels.en === 'AI Copilot' && labels.zh === 'AI 辅助' && labels.fr === 'Copilote IA', '切到日语 / 德语 / 英语 / 中文 / 法语：工具条文案是各自语言的词', labels);
check(iconBad.length === 0, '每种语言下工具条都带 ✨ 图标、AI 配置的「+ 新建」带 +；图标在书写方向的起始侧；ltr 语言的屏幕顺序 = 字符串顺序', iconBad);
// 循环最后停在阿拉伯语（界面整体镜像成 rtl：编辑区换到右侧），后面按 LTR 布局量好的坐标全部失效——切回中文再往下测
await page.evaluate(() => window.__mdex.test.setLang('zh'));
await page.waitForTimeout(150);
check(await page.evaluate(() => document.documentElement.dir === 'ltr'), '切回中文：界面方向恢复 ltr（后面的步骤沿用 LTR 坐标）');
// ---- D. 收起 ----
await drag(L.x0, L.x1, L.y);
check(!(await bar()).hidden, '（收起测试的前提）拖选后工具条在');
await page.keyboard.press('Escape'); await page.waitForTimeout(100);
check((await bar()).hidden, '按 Esc：工具条收起');
await drag(L.x0, L.x1, L.y);
await page.keyboard.type('x'); await page.waitForTimeout(150);
check((await bar()).hidden, '输入文字：工具条收起');
await page.evaluate(() => { const v = window.__cm; v.dispatch({ changes: { from: v.state.selection.main.from - 1, to: v.state.selection.main.from, insert: '' } }); }); // 撤掉刚输入的字符
await drag(L.x0, L.x1, L.y);
check(!(await bar()).hidden, '（滚动测试的前提）拖选后工具条在');
await page.evaluate(() => { window.__cm.scrollDOM.scrollTop += 60; });
await page.waitForTimeout(150);
check((await bar()).hidden, '滚动编辑区：工具条收起');
await page.evaluate(() => { window.__cm.scrollDOM.scrollTop = 0; });
await page.waitForTimeout(100);
await drag(L.x0, L.x1, L.y);
await page.mouse.click(L.x1 + 200, L.y + 60);   // 点编辑区别处（选区被折叠）
await page.waitForTimeout(150);
check((await bar()).hidden && (await sel())[0] === (await sel())[1], '点别处：选区折叠，工具条不显示');
// 双击选词
const dbl = await page.evaluate(() => { const sd = window.__cm.scrollDOM.getBoundingClientRect(); const vis = [...document.querySelectorAll('.cm-line')].filter((l) => { const r = l.getBoundingClientRect(); return l.textContent.trim() && r.top >= sd.top + 12 && r.bottom <= sd.bottom - 60; }); const r = vis[6].getBoundingClientRect(); return { x: r.left + 60, y: r.top + r.height / 2 }; });
await page.mouse.dblclick(dbl.x, dbl.y); await page.waitForTimeout(200);
check(!(await bar()).hidden, '双击选词：工具条也出现');
check(errors.length === 0, '全程无脚本错误', errors);

await browser.close();
console.log(fail === 0 ? '✅ 全部通过' : `❌ ${fail} 项失败`);
process.exit(fail === 0 ? 0 : 1);
