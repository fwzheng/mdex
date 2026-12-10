// SPDX-License-Identifier: Apache-2.0
// AI 辅助面板冒烟回归（src/ai/index.mjs，阶段 1.4 从 app.js 抽出）。无夹具，CI 可跑。
//
// AI 模块有 1000 多行，此前唯一的自动化覆盖是选区高亮（test-cm-aisel）。这里守住最基本的接线：
//   A. 未配置 AI 时按 ⌘J → 提示"未配置"并打开设置窗口（不是面板）
//   B. 配置齐全时按 ⌘J → 打开面板、焦点进输入框、可输入、Esc 关闭、可重复
//   C. 全程没有未捕获异常
// 不发送请求（浏览器模式没有 Tauri 桥）；配置是哑值，只用于通过 hasCfg() 检查。
import { launch } from './e2e-browser.mjs';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const URL_ = 'file://' + join(ROOT, 'dist/index.html');
const browser = await launch();
let fail = 0;
const check = (ok, label, extra) => { console.log(`  ${ok ? '✓' : '✗'} ${label}${!ok && extra !== undefined ? '  ← ' + JSON.stringify(extra) : ''}`); if (!ok) fail++; };

const openPage = async (init) => {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  if (init) await page.addInitScript(init);
  await page.goto(URL_);
  await page.waitForSelector('.cm-editor');
  await page.waitForTimeout(900);
  return page;
};
// 监听挂在编辑器元素上：必须像真实用户那样先点进编辑器拿到焦点（在 evaluate 里调 focus() 无头页面里不生效）
const pressAiKey = async (page) => {
  await page.click('.cm-content', { position: { x: 80, y: 12 } });
  await page.evaluate(() => window.__cm.dispatch({ selection: { anchor: 12, head: 40 } }));
  await page.keyboard.press('Meta+j');          // AI 快捷键（浏览器与 Tauri 环境都生效）
  await page.waitForTimeout(350);
};
const state = (page) => page.evaluate(() => ({
  popHidden: document.getElementById('ai-pop').hidden,
  settingsShown: !(document.getElementById('ai-settings-mask') || {}).hidden,
  toast: (document.getElementById('toast') || {}).textContent || '',
  focus: (document.activeElement || {}).id || '',
}));

// ---- A. 未配置 ----
{
  const page = await openPage();
  const s0 = await state(page);
  check(s0.popHidden && !s0.settingsShown, '初始：面板与设置窗口都隐藏', s0);
  await pressAiKey(page);
  const s1 = await state(page);
  check(/未配置|not configured/i.test(s1.toast), '未配置时按 ⌘J：提示需要先配置', s1.toast);
  check(s1.settingsShown && s1.popHidden, '未配置时按 ⌘J：打开的是设置窗口，不是面板', s1);
  const errs = await page.evaluate(() => window.__mdex.errors().map((e) => e.msg));
  check(errs.length === 0, '（A）没有未捕获异常', errs);
  await page.close();
}

// ---- B. 已配置 ----
{
  const page = await openPage(() => {           // 哑配置：只为通过 hasCfg()，不会发起任何请求
    localStorage.setItem('md-ai-provider', 'openai');
    localStorage.setItem('md-ai-endpoint', 'https://example.invalid/v1');
    localStorage.setItem('md-ai-model', 'smoke-model');
    localStorage.setItem('md-ai-key', 'smoke-key');
  });
  await pressAiKey(page);
  const s1 = await state(page);
  check(!s1.popHidden && !s1.settingsShown, '已配置时按 ⌘J：打开 AI 面板', s1);
  check(s1.focus === 'ai-input', '打开后焦点在指令输入框', s1.focus);
  await page.keyboard.type('hello');
  await page.waitForTimeout(120);
  check((await page.inputValue('#ai-input')) === 'hello', '可以向指令框输入');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(250);
  check((await state(page)).popHidden, 'Esc 关闭 AI 面板');
  await pressAiKey(page);                       // 再开一次再关：确认关闭后状态被正确复位
  check(!(await state(page)).popHidden, '可以再次打开');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(250);
  check((await state(page)).popHidden, '可以再次关闭');
  const errs = await page.evaluate(() => window.__mdex.errors().map((e) => e.msg));
  check(errs.length === 0, '（B）没有未捕获异常', errs);
  await page.close();
}

console.log(fail === 0 ? '✅ 通过：AI 面板开/关、未配置分支、接线正常' : `❌ 失败 ${fail}`);
await browser.close();
process.exit(fail === 0 ? 0 : 1);
