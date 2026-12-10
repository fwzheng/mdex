// SPDX-License-Identifier: Apache-2.0
//
// 开发构建必须能启动。开发构建 = `node tools/build-html.mjs --sourcemap`（tauri dev 的 beforeDevCommand 用的就是它）：
// 应用脚本不内联，输出外链 dist/app.js + app.js.map。其余 e2e 跑的都是发布构建，开发构建没有任何测试覆盖——
// BUG-190：阶段 1.1 起占位符被替换进了一对 <script> 里面，整段应用脚本被当成 JS 源码解析报 Unexpected token '<'，
// tauri dev 起来后所有按钮都没反应，直到有人真的启动应用才发现。
//
// 步骤：构建开发构建 → 真的加载它 → 断言（产物形态 / 启动零错误 / 编辑器挂上 / 工具栏按钮绑定了处理器 /
// "新建"能新建标签 / sourcemap 可取）→ finally 里恢复发布构建（后面的 e2e 还要用）。
//
// 运行：node tools/test-devbuild.mjs（npm run test:e2e 会带上；BROWSER=webkit 换引擎）
// 退出码：全过 0，有失败 1。
import { launch, BROWSER } from './e2e-browser.mjs';
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, '..');
const fileUrl = 'file://' + join(ROOT, 'dist/index.html');
let fail = 0;
function check(ok, label, info) {
  console.log(`  ${ok ? '✓' : '✗'} ${label}${!ok && info !== undefined ? '  ← ' + JSON.stringify(info).slice(0, 300) : ''}`);
  if (!ok) fail++;
}
function build(args) {
  const r = spawnSync(process.execPath, [join(ROOT, 'tools', 'build-html.mjs'), ...args], { cwd: ROOT, encoding: 'utf8' });
  if (r.status !== 0) throw new Error('构建失败：' + (r.stdout + r.stderr).split('\n').slice(-6).join(' | '));
}

let browser = null;
try {
  build(['--sourcemap']);
  const html = readFileSync(join(ROOT, 'dist/index.html'), 'utf8');
  check(/<script src="app\.js"><\/script>/.test(html) && !/<script[^>]*>\s*<script/i.test(html), 'index.html 以外链方式引用 app.js，没有嵌套的 <script>');
  check(existsSync(join(ROOT, 'dist/app.js')) && existsSync(join(ROOT, 'dist/app.js.map')), 'dist/app.js 与 dist/app.js.map 都在');

  browser = await launch();
  console.log(`开发构建启动检查（${BROWSER}）`);
  const page = await browser.newPage({ viewport: { width: 1200, height: 750 } });
  // 只看脚本错误。资源加载失败不算：欢迎文档里的图标 mdex_icon.png 在 dist/ 下本来就不存在（file:// 打开构建产物的
  // 环境噪声，与诊断面测试的口径一致）；应用脚本有没有加载成功由下面的"按钮绑定了处理器"断言把关。
  const errors = [];
  const isNoise = (s) => /Failed to load resource|ERR_FILE_NOT_FOUND|Not allowed to load local resource/.test(s);
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message.slice(0, 160)));
  page.on('console', (m) => { if (m.type() === 'error' && !isNoise(m.text())) errors.push('console.error: ' + m.text().slice(0, 160)); });
  page.on('requestfailed', (r) => { if (!isNoise(r.url() + (r.failure() || {}).errorText)) errors.push('requestfailed: ' + r.url().slice(-40) + ' ' + ((r.failure() || {}).errorText || '')); });
  let cm = true;
  await page.goto(fileUrl);
  await page.waitForSelector('.cm-editor', { timeout: 10000 }).catch(() => { cm = false; });
  check(cm, '编辑器挂上（.cm-editor）');
  check(errors.length === 0, '启动零错误', errors);
  const st = await page.evaluate(() => ({
    log: typeof window.MDEX_LOG, open: typeof document.querySelector('[data-act="open"]').onclick,
    newTab: typeof document.querySelector('[data-act="new"]').onclick, save: typeof document.querySelector('[data-act="save"]').onclick,
  }));
  check(st.log === 'object' && st.open === 'function' && st.newTab === 'function' && st.save === 'function', '应用脚本已执行：日志面存在，工具栏按钮绑定了处理器', st);
  const before = await page.evaluate(() => document.querySelectorAll('#tabs .tab').length);
  await page.click('[data-act="new"]');
  await page.waitForTimeout(500);
  const after = await page.evaluate(() => document.querySelectorAll('#tabs .tab').length);
  check(after === before + 1, `点"新建"多出一个标签（${before} → ${after}）`);
  // file:// 下页面内 fetch 不了本地文件（Chromium 的跨源限制），所以直接读文件校验格式；映射到的源文件要真的在
  let map = null;
  try { map = JSON.parse(readFileSync(join(ROOT, 'dist/app.js.map'), 'utf8')); } catch (e) { map = { error: e.message }; }
  const srcOk = Array.isArray(map.sources) && map.sources.some((u) => String(u).endsWith('src/app.js'));
  check(map.version === 3 && srcOk, 'sourcemap 是 v3 格式且映射到 src/app.js', { version: map.version, sources: Array.isArray(map.sources) ? map.sources.slice(0, 4) : map.error });
} catch (err) {
  fail++;
  console.log('  ✗ 异常:', err.message);
} finally {
  if (browser) await browser.close();
  build([]);   // 恢复发布构建
}
console.log(fail === 0 ? '✅ 全部通过' : `❌ ${fail} 项失败`);
process.exit(fail === 0 ? 0 : 1);
