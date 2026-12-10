// SPDX-License-Identifier: Apache-2.0
// Markdown → LaTeX 导出冒烟回归（src/export/latex.mjs，阶段 1.5 从 app.js 抽出）。无夹具，CI 可跑。
// 行内的 texInline / texColor / detectTexLangs 早有单元测试（test-pure），但整篇文档的组装（mdToLatex）此前没有任何测试。
import { launch } from './e2e-browser.mjs';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const browser = await launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
await page.goto('file://' + join(ROOT, 'dist/index.html'));
await page.waitForSelector('.cm-editor');
await page.waitForTimeout(900);
const toTex = (md) => page.evaluate((src) => window.__mdex.test.mdToLatex(src, {}, ''), md);

let fail = 0;
const check = (ok, label, extra) => { console.log(`  ${ok ? '✓' : '✗'} ${label}${!ok && extra !== undefined ? '  ← ' + JSON.stringify(extra).slice(0, 200) : ''}`); if (!ok) fail++; };

const tex = await toTex('# Title\n\nSome **bold** text and $x_1$ here.\n\n- a\n- b\n\n| h1 | h2 |\n|---|---|\n| 1 | 2 |\n');
check(/% !TEX program = pdflatex/.test(tex), '纯拉丁文档 → pdfLaTeX');
check(/\\documentclass\{article\}/.test(tex), '有 documentclass');
check(/\\section\*?\{Title\}/.test(tex), '标题 → \\section', tex.slice(0, 300));
check(/\\textbf\{bold\}/.test(tex), '加粗 → \\textbf');
check(/\$x_1\$/.test(tex), '行内数学原样保留（不被转义，BUG-075）');
check(/\\begin\{itemize\}/.test(tex) && /\\item a/.test(tex), '列表 → itemize');
check(/\\begin\{tabular\}/.test(tex) && /1 & 2/.test(tex), '表格 → tabular');
const texCJK = await toTex('# 标题\n\n正文\n');
check(/% !TEX program = xelatex/.test(texCJK), '中文文档 → XeLaTeX');
check(/\\usepackage\[UTF8\]\{ctex\}/.test(texCJK), '中文文档加载 ctex');
check(/\\section\*?\{标题\}/.test(texCJK), '中文标题保留');
const texMath = await toTex('$$\n\\int_0^1 x\\,dx\n$$\n');
check(texMath.includes('\\int_0^1 x\\,dx') && !/\\textbackslash/.test(texMath), '行间公式块原样保留、不被转义（BUG-075 家族）', texMath.slice(texMath.indexOf('begin{document}'), texMath.indexOf('begin{document}') + 120));
const errs = await page.evaluate(() => window.__mdex.errors().map((e) => e.msg));
check(errs.length === 0, '没有未捕获异常', errs);

console.log(fail === 0 ? '✅ 通过：LaTeX 导出组装正常' : `❌ 失败 ${fail}`);
await browser.close();
process.exit(fail === 0 ? 0 : 1);
