// SPDX-License-Identifier: Apache-2.0
// 编辑器冒烟回归：搜索替换（src/editor/search.mjs）与点击同步（src/sync/click.mjs，预览→编辑器方向）。
// 两个模块都是阶段 1 从 app.js 抽出的，此前没有任何 e2e 覆盖。无夹具，CI 可跑。
import { launch } from './e2e-browser.mjs';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const browser = await launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
await page.goto('file://' + join(ROOT, 'dist/index.html'));
await page.waitForSelector('.cm-editor');
await page.waitForTimeout(900);

let fail = 0;
const check = (ok, label, extra) => { console.log(`  ${ok ? '✓' : '✗'} ${label}${!ok && extra !== undefined ? '  ← ' + JSON.stringify(extra) : ''}`); if (!ok) fail++; };
const shown = (id) => page.evaluate((x) => !document.getElementById(x).hidden, id);
const doc = () => page.evaluate(() => window.__cm.state.doc.toString());
const head = () => page.evaluate(() => window.__cm.state.selection.main.head);

const MD = 'alpha beta alpha\n\ngamma alpha delta\n\nthird paragraph here\n';
await page.evaluate((md) => window.__cm.dispatch({ changes: { from: 0, to: window.__cm.state.doc.length, insert: md } }), MD);
await page.waitForTimeout(500);
await page.click('.cm-content', { position: { x: 60, y: 12 } });   // 焦点进编辑器（快捷键监听挂在编辑器上）

// ---- 查找 ----
await page.keyboard.press('Meta+f'); await page.waitForTimeout(200);
check(await shown('search-bar'), '⌘F 打开查找栏');
check(!(await shown('replace-row')), '查找模式不显示替换行');
check((await page.evaluate(() => document.activeElement.id)) === 'search-input', '焦点在搜索框');
await page.keyboard.type('alpha'); await page.waitForTimeout(250);
const count = () => page.textContent('#search-count');
check((await count()) === '1/3', '输入 alpha → 计数 1/3', await count());
await page.keyboard.press('Enter'); await page.waitForTimeout(200);
check((await count()) === '2/3', 'Enter → 下一条 2/3', await count());
await page.keyboard.press('Shift+Enter'); await page.waitForTimeout(200);
check((await count()) === '1/3', 'Shift+Enter → 上一条 1/3', await count());
check(await page.evaluate(() => document.querySelectorAll('.cm-content .search-mark').length) >= 1, '编辑器里有搜索高亮标记');
await page.keyboard.type('zzz'); await page.waitForTimeout(200);
check((await count()) === '0/0', '无匹配 → 0/0', await count());
await page.keyboard.press('Escape'); await page.waitForTimeout(200);
check(!(await shown('search-bar')), 'Esc 关闭查找栏');

// ---- 替换 ----
await page.keyboard.press('Meta+h'); await page.waitForTimeout(200);
check(await shown('search-bar') && await shown('replace-row'), '⌘H 打开查找替换栏（含替换行）');
await page.keyboard.type('alpha'); await page.waitForTimeout(200);
await page.fill('#replace-input', 'XX');
await page.click('#replace-all-btn'); await page.waitForTimeout(350);
check((await doc()).startsWith('XX beta XX'), '全部替换：alpha → XX', (await doc()).slice(0, 30));
check((await count()) === '0/0', '替换后无剩余匹配', await count());
await page.keyboard.press('Escape'); await page.waitForTimeout(200);

// ---- 点击同步：点预览里的段落 → 编辑器光标落到对应段落 ----
await page.waitForTimeout(300);                                       // 等预览重渲
const gammaAt = (await doc()).indexOf('gamma');
const ps = await page.$$('#preview p');
check(ps.length >= 3, '预览渲染出段落', ps.length);
if (ps.length >= 3) {
  await ps[1].click();                                                // 第二段（含 gamma）
  await page.waitForTimeout(900);                                     // 三段式定位含 ~350ms 的精滚
  const h = await head();
  const secondParaStart = (await doc()).indexOf('\n') + 2, secondParaEnd = (await doc()).indexOf('\n', secondParaStart + 1);
  check(h >= secondParaStart - 1 && h <= secondParaEnd + 1, '点击预览第二段 → 编辑器光标落在第二段内', { head: h, range: [secondParaStart, secondParaEnd] });
  check(gammaAt > 0, '（前置）文档里有第二段', gammaAt);
}
const errs = await page.evaluate(() => window.__mdex.errors().map((e) => e.msg));
check(errs.length === 0, '全程没有未捕获异常', errs);

console.log(fail === 0 ? '✅ 通过：查找替换、点击同步工作正常' : `❌ 失败 ${fail}`);
await browser.close();
process.exit(fail === 0 ? 0 : 1);
