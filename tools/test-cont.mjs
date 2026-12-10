// 连续预览驱动滚动（从顶经 content 滚进 chapter1+），模拟真实用户连续拖预览。检测跳/卡。
// "跳"按【内容】判定：视口中心显示的源偏移不能倒退，editor 的 scrollTop 不能倒退。preview 的 scrollTop 单独倒退不算——
// 窗口化换窗会把换窗前视口中心的内容放回视口中心（骨架估高 ↔ 实测之差表现为 scrollTop 小幅回退），内容并没有动。
import { chromium, webkit } from 'playwright-core';
import { pvCenterOff } from './e2e-browser.mjs';
import { readFileSync } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, '..');
const HTML = process.argv[2] || 'dist/index.html';
const fileUrl = 'file://' + join(ROOT, HTML);
const MD = readFileSync(join(ROOT, 'example/Quantum_Many-Particle_Systems_Negele_Orland_1998.md'), 'utf8');
const lineOf = (off) => off >= 0 ? MD.slice(0, off).split('\n').length : -1;

const BROWSER = process.env.BROWSER || 'webkit';
const engine = BROWSER === 'webkit' ? webkit : chromium;
const launchOpts = { headless: true };
if (BROWSER !== 'webkit') launchOpts.executablePath = process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const browser = await engine.launch(launchOpts);
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
await page.goto(fileUrl);
await page.waitForSelector('.cm-editor');
await page.evaluate((md) => { window.__cm.dispatch({ changes: { from: 0, to: window.__cm.state.doc.length, insert: md } }); }, MD);
await page.waitForTimeout(2800);

await page.evaluate(() => { document.getElementById('preview').scrollTop = 0; });
await page.waitForTimeout(400);
const pvBox = await page.evaluate(() => { const r = document.getElementById('preview').getBoundingClientRect(); return { x: Math.round(r.left + 40), y: Math.round(r.top + r.height / 2) }; });
await page.mouse.move(pvBox.x, pvBox.y);

const CONTENT_TOL = 500; // 视口中心源偏移允许的倒退（字符）：单元内插值在换窗前后的误差量级
let jumps = 0, stuck = 0, blanks = 0;
let prev = null;
const flags = [], notes = [], blankSteps = [];
for (let i = 0; i < 130; i++) {
  await page.mouse.wheel(0, 70);
  await page.waitForTimeout(130);
  const t = await page.evaluate(() => {
    const sd = window.__cm.scrollDOM, pv = document.getElementById('preview');
    const r = sd.getBoundingClientRect();
    let eOff = -1; const p = window.__cm.posAtCoords({ x: r.left + 30, y: r.top + sd.clientHeight / 2 }); if (p != null) eOff = p;
    return { ed: Math.round(sd.scrollTop), eOff, pv: Math.round(pv.scrollTop) };
  });
  t.pOff = await page.evaluate(pvCenterOff);
  if (prev) {
    const edJ = t.ed < prev.ed - 200;
    const contentJ = t.pOff >= 0 && prev.pOff >= 0 && isFinite(t.pOff) && isFinite(prev.pOff) && t.pOff < prev.pOff - CONTENT_TOL;   // 空白（-1）/ 巨型块（NaN）的步不参与比较
    const blank = t.pOff < 0;
    const pvAdv = t.pv - prev.pv, stk = pvAdv > 40 && Math.abs(t.ed - prev.ed) < 6;
    if (edJ || contentJ) { jumps++; flags.push(`${i}:⚠${edJ ? 'ed跳' : '内容倒退'}(ed${prev.ed}->${t.ed} 内容${Math.round(prev.pOff)}->${Math.round(t.pOff)} pv${prev.pv}->${t.pv} 行${lineOf(t.eOff)})`); }
    else if (t.pv < prev.pv - 200) notes.push(`${i}:pv scrollTop 回退但内容未动(pv${prev.pv}->${t.pv} 内容${Math.round(prev.pOff)}->${Math.round(t.pOff)})`);
    if (blank) { blanks++; blankSteps.push(i); }
    if (stk) stuck++;
  }
  prev = t;
}
console.log(`=== ${BROWSER} 连续预览滚动 130 步(顶→chapter1+) ===`);
console.log(`jumps=${jumps} stuck=${stuck} 视口空白步数=${blanks}`);
if (flags.length) flags.slice(0, 10).forEach(f => console.log('  ' + f));
notes.slice(0, 5).forEach(f => console.log('  · ' + f));
if (blankSteps.length) console.log('  · 视口中心空白的步：' + blankSteps.join(','));
console.log(jumps > 0 ? '❌ 复现' : '✓ 未复现');
await browser.close();
process.exit(jumps > 0 ? 1 : 0);
