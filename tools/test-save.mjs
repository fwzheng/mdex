// SPDX-License-Identifier: Apache-2.0
//
// 保存 / 另存为 / 导出 三个动作的语义（BUG-192，用户真机反馈"保存按钮的行为是另存为，另存为像导出"）。
//
// 这三件事都走原生对话框与磁盘写入，无头浏览器里没有 Tauri——所以本脚本在页面加载前注入一个【假的 Tauri 桥】
// （window.__TAURI__.core.invoke）：内存文件系统 + 可编排的原生对话框结果（选哪个路径 / 取消），并记录每次 invoke。
// 测的是前端逻辑：有路径的文件点「保存」必须直接写回原文件、不弹任何面板；无路径的文档才弹一次另存为面板；
// 「另存为」只换文件名/位置、不弹格式选择；「导出」弹格式选择且不改变当前标签。
//
// 运行：node tools/test-save.mjs（npm run test:e2e 会带上；BROWSER=webkit 换引擎）
// 退出码：全过 0，有失败 1。
import { launch, BROWSER } from './e2e-browser.mjs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, '..');
const HTML = process.argv[2] || 'dist/index.html';
const fileUrl = 'file://' + join(ROOT, HTML);

// 假的 Tauri 桥：window.__mock 是控制台（calls = 每次 invoke 的 [命令, 参数]；files = 内存文件系统；
// dialogs = 原生对话框"用户会怎么选"：字符串 = 选了这个路径，null = 取消）。
const MOCK = () => {
  const m = { calls: [], files: {}, mtimes: {}, dirs: new Set(), unknown: {}, dialogs: { saveAs: null, pickPath: null } };
  m.files['/docs/a.md'] = '# A\n\nhello\n'; m.mtimes['/docs/a.md'] = 1000;
  window.__mock = m;
  const handlers = {
    app_version: () => '3.0.0-test',
    app_icon_path: () => null,
    pick_and_read: () => ({ path: '/docs/a.md', name: 'a.md', content: m.files['/docs/a.md'] }),
    claim_file: () => false,
    file_mtime: ({ path }) => (path in m.mtimes ? m.mtimes[path] : null),
    write_file_at: ({ path, content }) => { m.files[path] = content; m.mtimes[path] = (m.mtimes[path] || 0) + 1; return null; },
    read_file_at: ({ path }) => m.files[path] ?? '',
    path_exists: ({ path }) => Object.prototype.hasOwnProperty.call(m.files, path) || m.dirs.has(path),
    copy_file: ({ from, to }) => { m.files[to] = m.files[from]; },
    create_dir: ({ path }) => { m.dirs.add(path); return null; },
    // 原生「另存为」面板：真实实现由后端直接把 content 写到用户选的路径
    save_as: ({ content }) => { const p = m.dialogs.saveAs; if (p) { m.files[p] = content; m.mtimes[p] = 1; } return p; },
    // 原生存盘面板（导出用）：只返回路径，不写文件
    pick_save_path: () => m.dialogs.pickPath,
    write_log: () => null, change_language: () => null, register_file: () => null, unregister_file: () => null,
    take_window_file: () => null, take_viewer_content: () => null,
  };
  window.__TAURI__ = {
    core: { invoke: async (cmd, args) => { m.calls.push([cmd, args || {}]); if (handlers[cmd]) return handlers[cmd](args || {}); m.unknown[cmd] = (m.unknown[cmd] || 0) + 1; return null; } },
    event: { listen: async () => () => {}, emit: async () => {} },
    window: { getCurrentWindow: () => ({ label: 'main', onCloseRequested: () => () => {}, setTitle: () => {} }) },
  };
};

const browser = await launch();
const errors = [];
let fail = 0;
function check(ok, label, info) {
  console.log(`  ${ok ? '✓' : '✗'} ${label}${!ok && info !== undefined ? '  ← ' + JSON.stringify(info).slice(0, 320) : ''}`);
  if (!ok) fail++;
}

async function openMocked() {
  const ctx = await browser.newContext({ viewport: { width: 1200, height: 750 }, acceptDownloads: true });
  await ctx.addInitScript(MOCK);
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(e.message.slice(0, 160)));
  await page.goto(fileUrl);
  await page.waitForSelector('.cm-editor');
  await page.waitForTimeout(900);
  return page;
}
const mark = (page) => page.evaluate(() => window.__mock.calls.length);
const callsSince = (page, n) => page.evaluate((n) => window.__mock.calls.slice(n), n);
const only = (calls) => calls.map(([c]) => c).filter((c) => c !== 'write_log');
const writes = (calls) => calls.filter(([c]) => c === 'write_file_at').map(([, a]) => [a.path, String(a.content)]);
const dialogs = (calls) => calls.map(([c]) => c).filter((c) => c === 'save_as' || c === 'pick_save_path');
const setDialogs = (page, v) => page.evaluate((v) => Object.assign(window.__mock.dialogs, v), v);
const activeTab = (page) => page.evaluate(() => { const t = document.querySelector('#tabs .tab.active'); return { name: t ? t.textContent.trim() : '', dirty: !!(t && (t.classList.contains('tab-dirty') || t.querySelector('.tab-dirty'))), formatMask: !document.getElementById('format-mask').hidden }; });
async function typeInEditor(page, text) {
  await page.evaluate(() => window.__cm.focus());
  await page.keyboard.insertText(text);
  await page.waitForTimeout(450);                                           // scheduleRender 防抖后才标脏
}
const clickAct = async (page, act) => { await page.click(`[data-act="${act}"]`); await page.waitForTimeout(400); };

console.log(`保存 / 另存为 / 导出（${BROWSER}，假的 Tauri 桥 + 内存文件系统）`);
{
  const page = await openMocked();
  // ① 打开已有文件 → 点工具栏「保存」：直接写回原文件，不弹任何面板（旧实现把 MouseEvent 当标签，永远走另存为面板）
  await clickAct(page, 'open');
  let t = await activeTab(page);
  check(t.name.includes('a.md'), '打开：标签是有路径的文件 a.md', t);
  await typeInEditor(page, 'world');
  let n = await mark(page);
  await clickAct(page, 'save');
  let c = await callsSince(page, n);
  check(writes(c).some(([p, text]) => p === '/docs/a.md' && text.includes('world')) && dialogs(c).length === 0, '有路径的文件点「保存」：直接写回原文件，不弹另存为面板', { writes: writes(c), dialogs: dialogs(c) });
  t = await activeTab(page);
  check(!t.dirty, '保存后标签不再标"未保存"', t);
  // ② ⌘S 同样直接写盘
  await typeInEditor(page, '!');
  n = await mark(page);
  await page.keyboard.press('Meta+s'); await page.waitForTimeout(400);
  c = await callsSince(page, n);
  check(writes(c).some(([p, text]) => p === '/docs/a.md' && text.includes('world!')) && dialogs(c).length === 0, '⌘S：同样直接写回原文件', { writes: writes(c), dialogs: dialogs(c) });

  // ③ 无路径的文档（新建）：「保存」弹一次另存为面板选位置，之后就直接写盘
  await clickAct(page, 'new');
  await typeInEditor(page, 'draft 1');
  await setDialogs(page, { saveAs: '/docs/new.md' });
  n = await mark(page);
  await clickAct(page, 'save');
  c = await callsSince(page, n);
  check(c.filter(([cmd]) => cmd === 'save_as').length === 1 && c.some(([cmd, a]) => cmd === 'save_as' && String(a.content).includes('draft 1')), '新建的文档点「保存」：弹一次另存为面板选位置（这是唯一需要选位置的时候）', only(c));
  t = await activeTab(page);
  check(t.name.includes('new.md') && !t.dirty, '选完位置：标签指向新文件，不再标"未保存"', t);
  await typeInEditor(page, ' more');
  await setDialogs(page, { saveAs: null });                                  // 即使面板会取消，也不该再弹
  n = await mark(page);
  await clickAct(page, 'save');
  c = await callsSince(page, n);
  check(writes(c).some(([p, text]) => p === '/docs/new.md' && text.includes('draft 1 more')) && dialogs(c).length === 0, '之后再点「保存」：直接写盘，不再弹面板', { writes: writes(c), dialogs: dialogs(c) });

  // ④ 「另存为」：只换文件名/位置，不弹格式选择
  await setDialogs(page, { saveAs: '/docs/renamed.md' });
  n = await mark(page);
  await page.click('[data-act="save-as"]'); await page.waitForTimeout(150);
  t = await activeTab(page);
  await page.waitForTimeout(300);
  c = await callsSince(page, n);
  check(c.filter(([cmd]) => cmd === 'save_as').length === 1 && !t.formatMask, '「另存为」：直接弹存盘面板，不弹格式选择', { calls: only(c), formatMask: t.formatMask });
  t = await activeTab(page);
  check(t.name.includes('renamed.md'), '「另存为」后：标签改为指向新文件', t);

  // ⑤ 「导出」：弹格式选择；导出 LaTeX 是一份副本，当前标签不变
  await setDialogs(page, { pickPath: '/docs/out.tex' });
  n = await mark(page);
  await page.click('[data-act="export"]'); await page.waitForTimeout(200);
  t = await activeTab(page);
  check(t.formatMask, '「导出」：弹格式选择', t);
  await page.click('#format-actions [data-fmt="tex"]'); await page.waitForTimeout(700);
  c = await callsSince(page, n);
  const pick = c.find(([cmd]) => cmd === 'pick_save_path');
  check(!!pick && pick[1].format === 'tex' && writes(c).some(([p, text]) => p === '/docs/out.tex' && text.includes('\\documentclass')), '导出 LaTeX：按所选格式弹存盘面板并写出 .tex', { pick: pick && pick[1], writes: writes(c) });
  t = await activeTab(page);
  check(t.name.includes('renamed.md') && !t.formatMask, '导出后：当前标签还是原来的文件（导出是一份副本）', t);

  // ⑥ 导出 Markdown 副本：同样不改变当前标签（以前"另存为 → Markdown"会把标签改成副本）
  await setDialogs(page, { pickPath: '/docs/copy.md' });
  n = await mark(page);
  await clickAct(page, 'export');
  await page.click('#format-actions [data-fmt="md"]'); await page.waitForTimeout(500);
  c = await callsSince(page, n);
  check(writes(c).some(([p, text]) => p === '/docs/copy.md' && text.includes('draft 1 more')), '导出 Markdown：写出一份副本', { writes: writes(c) });
  await typeInEditor(page, ' again');
  n = await mark(page);
  await page.keyboard.press('Meta+s'); await page.waitForTimeout(400);
  c = await callsSince(page, n);
  t = await activeTab(page);
  check(writes(c).length === 1 && writes(c)[0][0] === '/docs/renamed.md' && t.name.includes('renamed.md'), '导出 Markdown 副本后：⌘S 仍写回原文件，标签没有变成副本', { writes: writes(c), tab: t });

  // ⑦ 另存为面板里点取消：什么都不写，文档仍是未保存
  await clickAct(page, 'new');
  await typeInEditor(page, 'throwaway');
  await setDialogs(page, { saveAs: null });
  n = await mark(page);
  await clickAct(page, 'save');
  c = await callsSince(page, n);
  t = await activeTab(page);
  check(writes(c).length === 0 && t.dirty, '另存为面板取消：不写盘，文档仍标"未保存"', { writes: writes(c), tab: t });
  await page.close();
}
{
  // ⑧ 浏览器模式（没有 Tauri 桥）：「导出 → HTML」走下载，不再是不管选什么都下载 Markdown
  const ctx = await browser.newContext({ viewport: { width: 1200, height: 750 }, acceptDownloads: true });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(e.message.slice(0, 160)));
  await page.goto(fileUrl);
  await page.waitForSelector('.cm-editor');
  await page.waitForTimeout(900);
  await clickAct(page, 'export');
  const st = await page.evaluate(() => ({ shown: !document.getElementById('format-mask').hidden, texHidden: document.querySelector('#format-actions [data-fmt="tex"]').hidden }));
  const dl = page.waitForEvent('download', { timeout: 5000 }).catch(() => null);
  await page.click('#format-actions [data-fmt="html"]');
  const d = await dl;
  check(st.shown && d != null && /\.html$/i.test(d.suggestedFilename()), '浏览器模式：导出 HTML 走下载（得到 .html 文件）', { st, file: d && d.suggestedFilename() });
  await page.close();
}
check(errors.length === 0, '全程无脚本错误', errors);

await browser.close();
console.log(fail === 0 ? '✅ 全部通过' : `❌ ${fail} 项失败`);
process.exit(fail === 0 ? 0 : 1);
