// 真实文档(1.38MB content 教材)滚动验证：编辑器滚过 content 大段区(行76-222)时，预览跟随且不跳回开头。
// Chrome 下 posAtCoords 正常，本测试验证"守卫不破坏 content 段正常滚动"；posAtCoords 异常场景由 test-posguard.mjs 的 mock 覆盖。
import { chromium } from 'playwright-core';
import { readFileSync } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, '..');
const HTML = process.argv[2] || 'dist/index.html';
const fileUrl = 'file://' + join(ROOT, HTML);
const CHROME = process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const MD = readFileSync(join(ROOT, 'example/Quantum_Many-Particle_Systems_Negele_Orland_1998.md'), 'utf8');
const lineOf = (off) => MD.slice(0, off).split('\n').length;

const browser = await chromium.launch({ executablePath: CHROME, headless: true });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const errors = [];
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 160)); });
await page.goto(fileUrl);
await page.waitForSelector('.cm-editor');
// TRACE_SYNC=1 时打开同步滚动 trace；失败时在末尾打印决策链（事件名对应 src/sync/index.mjs 里 tr() 的调用点）。
if (process.env.TRACE_SYNC) await page.evaluate(() => window.__mdex.debug.enable('sync'));
await page.evaluate((md) => {
  window.__cm.dispatch({ changes: { from: 0, to: window.__cm.state.doc.length, insert: md } });
}, MD);
await page.waitForTimeout(2500);

async function measureAt(frac) {
  return await page.evaluate(async (f) => {
    const v = window.__cm, sd = v.scrollDOM, pv = document.getElementById('preview');
    const maxE = sd.scrollHeight - sd.clientHeight;
    // 先派发 wheel 再滚动：BUG-150 起 editor→preview 同步要求近 600ms 内有 editor 用户输入，纯程序化赋值不触发
    // （旧写法因此恒失败，BUG-174）。真实用户滚动必带原生事件。
    const target = Math.max(0, Math.min(maxE, f * maxE));
    sd.dispatchEvent(new WheelEvent('wheel', { deltaY: target >= sd.scrollTop ? 100 : -100, bubbles: true, cancelable: true }));
    sd.scrollTop = target;
    await new Promise(r => setTimeout(r, 900));
    const r = sd.getBoundingClientRect();
    let eOff = -1;
    const p = v.posAtCoords({ x: r.left + 30, y: r.top + sd.clientHeight / 2 });
    if (p != null) eOff = p;
    const pr = pv.getBoundingClientRect();
    const midAbs = pr.top + pv.clientHeight / 2;
    const proot = pv.querySelector('.vcontent') || pv;
    // 块内像素插值：目录区单个块可跨数万字符，只拿块【起点】当"预览中心偏移"会粗到误判对齐失败。
// 预览中心落在块内 (midAbs - top) / 高度 的位置 → 按比例映射到 [data-src-offset, data-src-end]。无 data-src-end 时退回块起点。
    let pOff = -1;
    for (let k = 0; k < proot.children.length; k++) {
      const el = proot.children[k], rr = el.getBoundingClientRect();
      if (rr.top > midAbs) break;
      const s0 = parseInt(el.getAttribute('data-src-offset') || '', 10);
      const s1 = parseInt(el.getAttribute('data-src-end') || '', 10);
      // 跨度 >20000 字符的块（窗口化时最后一块的 data-src-end 会延伸很远）不插值——那种区间不是块自身范围，插出来没有意义
      pOff = (isFinite(s1) && s1 > s0 && s1 - s0 < 20000 && rr.bottom > rr.top) ? s0 + ((midAbs - rr.top) / (rr.bottom - rr.top)) * (s1 - s0) : s0;
    }
    return { eOff, pOff, pvScroll: pv.scrollTop, pvMax: pv.scrollHeight - pv.clientHeight };
  }, frac);
}

// fracs 覆盖：content 中(0.006)、content 末(0.013)、刚过 content(0.02)、正文(0.06)、中段(0.5)、文末(0.95)
const fracs = [0.006, 0.013, 0.02, 0.06, 0.5, 0.95];
console.log('真实文档 1.38MB，content 在行 76-222（约 frac 0.005-0.015）');
console.log('------------------------------------------------------------');
let fail = 0;
for (const f of fracs) {
  const m = await measureAt(f);
  const eLine = m.eOff >= 0 ? lineOf(m.eOff) : -1;
  // 跳开头判定：滚到 content 之后(frac>0.02，对应行>250)但 edOff 落到开头(行<50)
  const jumpToStart = f > 0.02 && m.eOff >= 0 && eLine < 50;
  // 跟随判定：preview 中心块 off 与 editor 中心 off 在同一量级(误差 < 8000 字符；content 区块大，放宽)
  const aligned = m.eOff >= 0 && m.pOff >= 0 ? Math.abs(m.eOff - m.pOff) < 8000 : false;
  const pvRatio = m.pvMax ? (m.pvScroll / m.pvMax) : 0;
  const ok = !jumpToStart && aligned;
  if (!ok) fail++;
  console.log(`  ${ok ? '✓' : '✗'} frac=${f} | edOff=${m.eOff}(行${eLine}) | pvOff=${Math.round(m.pOff)} | pv比例=${(pvRatio * 100).toFixed(0)}%${jumpToStart ? ' ⚠跳回开头!' : ''}${!aligned ? ' ⚠预览未跟随' : ''}`);
}
console.log('------------------------------------------------------------');
console.log(fail === 0 ? '✅ 通过：滚动 content 段预览跟随，无跳回开头' : `❌ 失败 ${fail}/${fracs.length}`);
if (errors.length) console.log('页面错误:', errors.slice(0, 3).join(' | '));
if (process.env.TRACE_SYNC) {
  const trace = await page.evaluate(() => window.MDEX_LOG.entries().filter((e) => e.tag === 'sync').map((e) => String(Math.round(e.t)).padStart(7) + ' ' + e.msg));
  console.log(`--- sync trace（${trace.length} 行）---`); console.log(trace.join('\n'));
}
await browser.close();
process.exit(fail === 0 ? 0 : 1);
