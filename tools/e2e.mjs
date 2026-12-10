// SPDX-License-Identifier: Apache-2.0
//
// e2e 统一入口：串行运行 tools/ 下的端到端回归脚本，汇总通过/失败/跳过，任一失败则退出非零（BUG-110）。
// 各脚本自身的断言与退出码约定不变，这里只负责编排、超时、汇总与间歇失败统计。
//
// 用法：npm run test:e2e -- [参数]
//   （无参数）            运行全部脚本（依赖真实教材夹具的脚本在夹具缺失时记为 SKIP）
//   --ci                 只跑无夹具子集（CI 用：不依赖 example/，公开仓库可运行）
//   --only a,b           只跑指定脚本（名字见 --list）；位置参数等价：npm run test:e2e -- aisel posguard
//   --skip a,b           跳过指定脚本
//   --repeat N           每个脚本连跑 N 轮并统计失败次数——量化 BUG-169 这类间歇失败
//   --browser webkit     注入 BROWSER=webkit（支持的脚本改用 WebKit 引擎；个别脚本在 WebKit 下测不了，见 SUITE 的 notOn）
//   --build              强制先构建；dist/index.html 缺失时也会自动构建
//   --timeout S          单次运行超时秒数（默认 300）
//   --verbose / -v       实时透传子进程输出（默认只在失败时回放末尾 30 行）
//   --list               列出脚本清单
//   --strict             已知失败也按失败处理（发版门禁用：要求零已知失败）
//
// 已知失败（SUITE 里带 knownIssue 的脚本）：失败记为 ⚠ 已知失败，不让闸门变红；一旦全部通过会提示摘掉标记。
// 这只用于【已立案、已能稳定复现】的缺陷——它是待办清单，不是让套件变绿的橡皮图章。
//
// 退出码：全部通过 0；有失败 1；参数/环境错误 2。
import { spawn } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
// 用法说明 = 本文件开头的注释块（到第一条非注释行为止），只维护这一处。
const usage = () => {
  const out = [];
  for (const l of readFileSync(fileURLToPath(import.meta.url), "utf8").split("\n")) {
    if (!l.startsWith("//")) break;
    out.push(l.replace(/^\/\/ ?/, ""));
  }
  return out.join("\n").trim();
};

// 真实教材夹具（example/ 下的扫描书稿，含版权内容，不进公开仓库）→ 依赖它的脚本不属于 --ci 子集。
const FIXTURE_BOOK = "example/Quantum_Many-Particle_Systems_Negele_Orland_1998.md";

/** @type {{ name: string; file: string; desc: string; fixture?: string; knownIssue?: string; notOn?: Record<string, string> }[]} */
const SUITE = [
  { name: "selection", file: "test-selection.mjs", desc: "文字选区在松开鼠标后保留（预览拖选 / 点预览后在编辑器拖选）；点击定位仍有效（BUG-191）" },
  { name: "devbuild", file: "test-devbuild.mjs", desc: "开发构建（tauri dev 用的 --sourcemap 产物）能启动、按钮可用（BUG-190）" },
  { name: "diag", file: "test-diag.mjs", desc: "日志/诊断面：全局兜底、环形缓冲、标签开关；启动零错误",
    // BUG-185：Playwright 的 WebKit 以 file:// 打开页面时把每个文件当独立来源，未捕获错误的详情被引擎脱敏成
    // "Script error."（无消息、无堆栈）——换成内联 <script> 抛也一样。这是环境限制，诊断面本身在 WebKit 下测不了。
    notOn: { webkit: "WebKit + file:// 下未捕获错误被引擎脱敏为 Script error.，诊断面测不了（环境限制，非产品缺陷）" } },
  { name: "save", file: "test-save.mjs", desc: "保存 / 另存为 / 导出的语义：有路径直接写盘、另存为不弹格式、导出不改标签（假 Tauri 桥，BUG-192）" },
  { name: "selbar", file: "test-selbar.mjs", desc: "选区工具条 + 右键还给系统菜单：拖选后浮现 AI 按钮、右键不再被取消、双击选词可用（真实鼠标，BUG-193）" },
  { name: "ai-smoke", file: "test-ai-smoke.mjs", desc: "AI 辅助面板：⌘J 打开 / Esc 关闭 / 焦点 / 零异常" },
  { name: "ui-smoke", file: "test-ui-smoke.mjs", desc: "UI 基础件：字体缩放、图查看器（开/关）" },
  { name: "export-smoke", file: "test-export-smoke.mjs", desc: "Markdown → LaTeX 导出（src/export/latex.mjs）" },
  { name: "editor-smoke", file: "test-editor-smoke.mjs", desc: "查找替换全流程 + 点击预览定位编辑器" },
  { name: "tabs-smoke", file: "test-tabs-smoke.mjs", desc: "多标签页：新建 / 切换 / 未保存标记 / 关闭确认" },
  { name: "aisel", file: "test-cm-aisel.mjs", desc: "CM AI 选区/光标 Decoration（画/清/位置）" },
  { name: "posguard", file: "test-posguard.mjs", desc: "mock posAtCoords=0 → 编辑器/预览不跳回开头" },
  { name: "scroll-sync", file: "test-cm-scroll-sync.mjs", desc: "280KB 合成文档：编辑区滚动 → 预览跟随（大步跳动）" },
  { name: "content", file: "test-content.mjs", desc: "真实教材 content 段：预览滚动卡住/跳动", fixture: FIXTURE_BOOK },
  { name: "cont", file: "test-cont.mjs", desc: "真实教材：预览从顶连续滚进 chapter1", fixture: FIXTURE_BOOK },
  { name: "deep", file: "test-deep.mjs", desc: "真实教材：编辑区步进滚过 chapter1（单调性）", fixture: FIXTURE_BOOK },
  { name: "preview", file: "test-preview.mjs", desc: "真实教材：滚轮滚预览，检测回退跳回", fixture: FIXTURE_BOOK },
  { name: "realdoc", file: "test-realdoc.mjs", desc: "真实教材 6 个采样点的滚动跟随", fixture: FIXTURE_BOOK },
  { name: "166r", file: "test-166r.mjs", desc: "BUG-166 家族 A–G：保险丝/看门狗/自绘滚动条/预览点击对称性/滑块几何（BUG-195）", fixture: FIXTURE_BOOK },
];

// ---- 参数 ----
function parseArgs(argv) {
  const o = { ci: false, only: new Set(), skip: new Set(), repeat: 1, browser: "", build: false, timeout: 300, verbose: false, list: false, strict: false, help: false };
  let i = 0;
  const list = () => String(argv[++i] ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  const num = (flag) => { const v = Number(argv[++i]); if (!Number.isFinite(v) || v <= 0) throw new Error(`${flag} 需要正整数`); return v; };
  for (; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--ci") o.ci = true;
    else if (a === "--only") list().forEach((n) => o.only.add(n));
    else if (a === "--skip") list().forEach((n) => o.skip.add(n));
    else if (a === "--repeat") o.repeat = num(a);
    else if (a === "--timeout") o.timeout = num(a);
    else if (a === "--browser") o.browser = String(argv[++i] ?? "");
    else if (a === "--build") o.build = true;
    else if (a === "--verbose" || a === "-v") o.verbose = true;
    else if (a === "--list") o.list = true;
    else if (a === "--strict") o.strict = true;
    else if (a === "-h" || a === "--help") o.help = true;
    else if (a.startsWith("--")) throw new Error(`未知参数 ${a}`);
    else o.only.add(a);
  }
  return o;
}

let opts;
try { opts = parseArgs(process.argv.slice(2)); } catch (e) { console.error(`✗ ${e.message}\n\n${usage()}`); process.exit(2); }
if (opts.help) { console.log(usage()); process.exit(0); }

const known = new Set(SUITE.map((t) => t.name));
for (const n of [...opts.only, ...opts.skip]) {
  if (!known.has(n)) { console.error(`✗ 未知脚本名 "${n}"。可用：${[...known].join(", ")}`); process.exit(2); }
}
if (opts.list) {
  for (const t of SUITE) console.log(`${t.name.padEnd(13)} ${t.file.padEnd(26)} ${t.fixture ? "夹具: 真实教材 " : "无夹具 (--ci)   "} ${t.desc}`);
  process.exit(0);
}

// ---- 前置：dist/index.html ----
if (!existsSync(join(ROOT, "vendor", "integrity.json"))) { console.error("✗ 未找到 vendor/integrity.json，请先运行: npm run fetch"); process.exit(2); }
if (opts.build || !existsSync(join(ROOT, "dist", "index.html"))) {
  if (!opts.build) console.log("ℹ dist/index.html 不存在，先构建");
  const r = spawn(process.execPath, [join(ROOT, "tools", "build-html.mjs")], { cwd: ROOT, stdio: "inherit" });
  if ((await new Promise((res) => r.on("close", res))) !== 0) { console.error("✗ 构建失败，终止 e2e"); process.exit(2); }
}

// ---- 选定要跑的脚本（--ci = 无夹具子集；显式 --only 时不受 --ci 限制，便于定点跑）----
const selected = SUITE.filter((t) => (opts.only.size ? opts.only.has(t.name) : !opts.ci || !t.fixture) && !opts.skip.has(t.name));
if (!selected.length) { console.error("✗ 没有选中任何脚本"); process.exit(2); }

// ---- 运行 ----
/** @returns {Promise<{ code: number | null; signal: string | null; timedOut: boolean; ms: number; tail: string[] }>} */
function runOne(file, timeoutMs) {
  return new Promise((resolve) => {
    const t0 = Date.now();
    const env = { ...process.env };
    if (opts.browser) env.BROWSER = opts.browser;
    const child = spawn(process.execPath, [join(ROOT, "tools", file)], { cwd: ROOT, env, stdio: ["ignore", "pipe", "pipe"] });
    let tail = [], pending = "", timedOut = false;
    const timer = setTimeout(() => { timedOut = true; child.kill("SIGKILL"); }, timeoutMs);
    const take = (chunk) => {
      pending += chunk.toString();
      const lines = pending.split("\n"); pending = lines.pop();
      for (const l of lines) if (l.trim()) { if (opts.verbose) process.stdout.write(l + "\n"); else if (tail.length < 400) tail.push(l); }
    };
    child.stdout.on("data", take); child.stderr.on("data", take);
    child.on("close", (code, signal) => { clearTimeout(timer); resolve({ code, signal, timedOut, ms: Date.now() - t0, tail }); });
  });
}
const fmtMs = (ms) => (ms >= 1000 ? (ms / 1000).toFixed(1) + "s" : ms + "ms");

/** @type {{ t: typeof SUITE[number]; status: "pass" | "fail" | "xfail" | "skip"; pass: number; fail: number; ms: number }[]} */
const results = [];
console.log(`\n▶ e2e：${selected.length} 个脚本 × ${opts.repeat} 轮${opts.browser ? `，BROWSER=${opts.browser}` : ""}\n`);
for (const t of selected) {
  const notOnWhy = opts.browser && t.notOn && t.notOn[opts.browser];
  if (notOnWhy) {
    console.log(`  - ${t.name.padEnd(13)} SKIP（${notOnWhy}）`);
    results.push({ t, status: "skip", pass: 0, fail: 0, ms: 0 });
    continue;
  }
  if (t.fixture && !existsSync(join(ROOT, t.fixture))) {
    console.log(`  - ${t.name.padEnd(13)} SKIP（缺少夹具 ${t.fixture}）`);
    results.push({ t, status: "skip", pass: 0, fail: 0, ms: 0 });
    continue;
  }
  let pass = 0, fail = 0, ms = 0;
  for (let i = 0; i < opts.repeat; i++) {
    process.stdout.write(`  ▶ ${t.name.padEnd(13)} ${opts.repeat > 1 ? `[${i + 1}/${opts.repeat}] ` : ""}`);
    const r = await runOne(t.file, opts.timeout * 1000);
    ms += r.ms;
    if (!r.timedOut && r.code === 0) { pass++; console.log(`✓ ${fmtMs(r.ms)}`); continue; }
    fail++;
    console.log(`✗ ${fmtMs(r.ms)}  ${r.timedOut ? `超时 >${opts.timeout}s` : `exit ${r.code ?? r.signal}`}  (${t.file})`);
    if (!opts.verbose && r.tail.length) console.log(r.tail.slice(-30).map((l) => "      " + l).join("\n"));
  }
  // knownIssue：全败 = 已知失败（⚠，不拦闸门）；全过 = 缺陷可能已修（提示摘标记）；时过时败 = 间歇失败，按失败处理
  const status = fail === 0 ? "pass" : pass === 0 && t.knownIssue && !opts.strict ? "xfail" : "fail";
  results.push({ t, status, pass, fail, ms });
}

// ---- 汇总 ----
const nPass = results.filter((r) => r.status === "pass").length, nFail = results.filter((r) => r.status === "fail").length;
const nXfail = results.filter((r) => r.status === "xfail").length, nSkip = results.filter((r) => r.status === "skip").length;
console.log("\n──────────────────────────────────────────────────────");
if (opts.repeat > 1 || nFail || nSkip) {
  for (const r of results) {
    const mark = r.status === "pass" ? "✓" : r.status === "fail" ? "✗" : r.status === "xfail" ? "⚠" : "-";
    console.log(`  ${mark} ${r.t.name.padEnd(13)} ${r.t.desc.padEnd(40).slice(0, 40)} ${r.pass + r.fail ? `失败 ${r.fail}/${r.pass + r.fail}` : ""}`);
    if (r.t.knownIssue && r.status === "pass") console.log(`      ⚠ ${r.t.name} 带 knownIssue 却全部通过——若缺陷确已修复，请摘掉 tools/e2e.mjs 里的标记`);
    if (r.t.knownIssue) console.log(`      已知失败：${r.t.knownIssue}`);
  }
}
console.log(`e2e 汇总：${nPass} 通过 · ${nFail} 失败 · ${nXfail} 已知失败 · ${nSkip} 跳过（累计 ${fmtMs(results.reduce((a, r) => a + r.ms, 0))}）`);
if (nSkip) console.log("  注：跳过的脚本要么依赖 example/ 真实教材夹具，要么在当前引擎下测不了（见各行 SKIP 原因）。");
process.exit(nFail ? 1 : 0);
