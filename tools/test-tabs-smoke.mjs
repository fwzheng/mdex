// SPDX-License-Identifier: Apache-2.0
// 多标签页冒烟回归（src/tabs/index.mjs，阶段 1 从 app.js 抽出，约 750 行）。无夹具，CI 可跑。
// 标签涉及"关闭未保存的文档"——数据丢失风险最高的路径，此前没有任何 e2e 覆盖。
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
const state = () => page.evaluate(() => ({
  n: document.querySelectorAll('#tabs .tab').length,
  active: [...document.querySelectorAll('#tabs .tab')].findIndex((t) => t.classList.contains('active')),
  dirty: [...document.querySelectorAll('#tabs .tab')].map((t) => t.classList.contains('tab-dirty') || !!t.querySelector('.tab-dirty')),
  confirm: !document.getElementById('confirm-mask').hidden,
  doc: window.__cm.state.doc.toString(),
}));

const s0 = await state();
check(s0.n === 1 && s0.doc.length > 50, '启动：一个标签（欢迎文档）', { n: s0.n, len: s0.doc.length });
check(s0.dirty[0] === false, '启动：欢迎文档不被标成"未保存"（BUG-182）', s0.dirty);
await page.click('[data-act="new"]'); await page.waitForTimeout(300);
const s1 = await state();
check(s1.n === 2 && s1.active === 1, '新建 → 两个标签，新标签激活', s1);
check(s1.doc.trim() === '', '新标签是空文档', s1.doc.slice(0, 30));
check(s1.dirty.every((d) => d === false), '新建的空标签不标"未保存"（BUG-182）', s1.dirty);
await page.click('.cm-content', { position: { x: 60, y: 12 } });
await page.keyboard.type('hello tab');
await page.waitForTimeout(500);                                             // scheduleRender 防抖后才标脏
const s2 = await state();
check(s2.doc === 'hello tab', '在新标签里输入', s2.doc);
check(s2.dirty[1] === true && s2.dirty[0] !== true, '输入后该标签标记为未保存，另一标签不受影响', s2.dirty);
await page.locator('#tabs .tab').nth(0).click(); await page.waitForTimeout(400);
const s3 = await state();
check(s3.active === 0 && s3.doc.length > 50, '切回第一个标签：内容是欢迎文档', { active: s3.active, len: s3.doc.length });
await page.locator('#tabs .tab').nth(1).click(); await page.waitForTimeout(400);
check((await state()).doc === 'hello tab', '再切回来：内容保持 hello tab');

// ---- 关闭未保存的标签：确认弹窗 ----
await page.locator('#tabs .tab').nth(1).locator('.tab-close').click(); await page.waitForTimeout(300);
check((await state()).confirm, '关闭未保存标签 → 弹出确认');
await page.click('#confirm-cancel'); await page.waitForTimeout(300);
const s4 = await state();
check(!s4.confirm && s4.n === 2 && s4.doc === 'hello tab', '选"取消"：标签保留、内容不丢', { n: s4.n, doc: s4.doc });
await page.locator('#tabs .tab').nth(1).locator('.tab-close').click(); await page.waitForTimeout(300);
await page.click('#confirm-discard'); await page.waitForTimeout(400);
const s5 = await state();
check(!s5.confirm && s5.n === 1, '选"不保存"：标签关闭', { n: s5.n });
check(s5.doc.length > 50, '关闭后显示剩下的欢迎文档', s5.doc.slice(0, 30));
const errs = await page.evaluate(() => window.__mdex.errors().map((e) => e.msg));
check(errs.length === 0, '全程没有未捕获异常', errs);

console.log(fail === 0 ? '✅ 通过：标签新建 / 切换 / 未保存标记 / 关闭确认' : `❌ 失败 ${fail}`);
await browser.close();
process.exit(fail === 0 ? 0 : 1);
