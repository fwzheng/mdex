// SPDX-License-Identifier: Apache-2.0
// UI 基础件冒烟回归：图查看器（src/ui/image-viewer.mjs）与字体缩放（src/ui/font-zoom.mjs），阶段 1.3 从 app.js 抽出。
// 无夹具，CI 可跑。这两个模块此前没有任何自动化覆盖。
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
const font = (sel) => page.evaluate((s) => parseFloat(getComputedStyle(document.querySelector(s)).fontSize), sel);

// ---- 字体缩放 ----
const ed0 = await font('.cm-scroller'), pv0 = await font('#preview');
await page.click('#ez-in'); await page.waitForTimeout(120);
const ed1 = await font('.cm-scroller');
check(ed1 > ed0, `编辑区放大：${ed0}px → ${ed1}px`);
await page.click('#pz-in'); await page.waitForTimeout(120);
const pv1 = await font('#preview');
check(pv1 > pv0, `预览区放大：${pv0}px → ${pv1}px`);
check((await font('#preview')) === pv1 && (await font('.cm-scroller')) === ed1, '两侧缩放互不影响');
await page.click('#ez-lvl'); await page.click('#pz-lvl'); await page.waitForTimeout(120);
check((await font('.cm-scroller')) === ed0 && (await font('#preview')) === pv0, '点百分比标签回到默认字号');
await page.click('#ez-out'); await page.waitForTimeout(120);
check((await font('.cm-scroller')) < ed0, '编辑区可缩小到默认以下');
await page.click('#ez-lvl'); await page.waitForTimeout(80);

// ---- 图查看器（浏览器模式 = 页内弹窗）----
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
await page.evaluate((md) => window.__cm.dispatch({ changes: { from: 0, to: window.__cm.state.doc.length, insert: md } }), `![pic](${PNG})\n`);
await page.waitForTimeout(700);
check((await page.locator('#preview img').count()) >= 1, '预览里渲染出图片');
await page.locator('#preview img').first().click();
await page.waitForTimeout(350);
const shown = await page.evaluate(() => ({ shown: !document.getElementById('mermaid-viewer').hidden, hasImg: !!document.querySelector('#mermaid-viewer img, #mermaid-viewer svg') }));
check(shown.shown, '点击预览图片打开查看器', shown);
check(shown.hasImg, '查看器里有图', shown);
await page.click('#mv-close');
await page.waitForTimeout(250);
check(await page.evaluate(() => document.getElementById('mermaid-viewer').hidden), '× 关闭查看器');

const errs = await page.evaluate(() => window.__mdex.errors().map((e) => e.msg));
check(errs.length === 0, '全程没有未捕获异常', errs);
console.log(fail === 0 ? '✅ 通过：字体缩放、图查看器工作正常' : `❌ 失败 ${fail}`);
await browser.close();
process.exit(fail === 0 ? 0 : 1);
