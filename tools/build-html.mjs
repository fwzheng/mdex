// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 <fw@spinss.cn>
//
// 把 vendor/ 内联进 app-shell.html → dist/index.html，产出完全离线的单文件。
// KaTeX 字体以 base64 内嵌（无任何远程字体请求）。
import { readFile, writeFile, mkdir, readdir } from "node:fs/promises";
import { existsSync, unlinkSync } from "node:fs";
import { join, dirname, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";
import vm from "node:vm";
import { build as esbuild } from "esbuild";
import { PATCHES, verifyCmPatches } from "./cm-patches.mjs";

// --sourcemap：开发构建。应用脚本不内联，输出 dist/app.js + dist/app.js.map（CSP 的 script-src 'self' 允许同源外链）。
const SOURCEMAP = process.argv.includes("--sourcemap");

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, "..");
const VENDOR = join(ROOT, "vendor");
const DIST = join(ROOT, "dist");

if (!existsSync(VENDOR)) {
  console.error("✗ 未找到 vendor/。请先运行:  npm run fetch");
  process.exit(1);
}

const read = (rel) => readFile(join(VENDOR, rel), "utf8");

// ---- 供应链完整性校验（S4）：vendor/ 是唯一直接进产物的第三方代码，内联前逐文件比对 integrity.json。
//      锁文件由 npm run fetch 生成（首次下载即锁定）；此处不通过则中止，防止被篡改的依赖混进 index.html。
async function verifyIntegrity() {
  const lockPath = join(VENDOR, "integrity.json");
  if (!existsSync(lockPath)) {
    console.error("✗ vendor/integrity.json 不存在。请先运行:  npm run fetch");
    console.error("  （供应链哈希锁缺失，拒绝在无校验状态下构建产物）");
    process.exit(1);
  }
  const lock = JSON.parse(await readFile(lockPath, "utf8"));
  const bad = [];
  const check = async (dir) => {
    for (const e of await readdir(dir, { withFileTypes: true })) {
      const p = join(dir, e.name);
      if (e.isDirectory()) await check(p);
      else {
        const rel = relative(VENDOR, p).replace(/\\/g, "/");
        // integrity.json/manifest.json 不在锁范围内（fetch 侧同理：manifest 含时间戳不可锁）
        if (rel === "integrity.json" || rel === "manifest.json") continue;
        const expected = lock[rel];
        if (!expected) { bad.push(`${rel}: 不在锁文件中`); continue; }
        const actual = createHash("sha256").update(await readFile(p)).digest("hex");
        if (actual !== expected) bad.push(`${rel}: 哈希不符\n    期望 ${expected}\n    实际 ${actual}`);
      }
    }
  };
  await check(VENDOR);
  if (bad.length) {
    console.error(`✗ 供应链校验失败，${bad.length} 个 vendor 文件异常（可能被篡改/漂移）:`);
    bad.forEach((b) => console.error("  ✗ " + b));
    console.error("  如确为有意升级依赖，请重跑:  npm run fetch");
    process.exit(1);
  }
  console.log(`✓ 供应链校验通过：vendor/ ${Object.keys(lock).length} 个文件哈希与 integrity.json 一致`);
}

// ---- 把 highlight.js 深色主题的选择器加 html.dark 前缀，便于主题切换 ----
function scopeTheme(css, scope) {
  return css.replace(/([^{}]+)\{/g, (_m, sel) => {
    const scoped = sel
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean)
      .map((s) => `${scope} ${s}`)
      .join(", ");
    return scoped + " {";
  });
}

// ---- 把 KaTeX CSS 中的 @font-face 改写为 base64 内嵌（仅 woff2）----
async function inlineKatexFonts(css) {
  const fontsDir = join(VENDOR, "katex", "fonts");
  const woff2Map = {};
  if (existsSync(fontsDir)) {
    const { readdir } = await import("node:fs/promises");
    for (const f of await readdir(fontsDir)) {
      if (!f.endsWith(".woff2")) continue;
      const buf = await readFile(join(fontsDir, f));
      woff2Map[f] = buf.toString("base64");
    }
  }
  const missing = [];
  const out = css.replace(/@font-face\s*\{[^}]*\}/g, (block) => {
    const m = block.match(/url\(fonts\/([^)]+\.woff2)\)/);
    if (!m) return block;
    const fname = m[1];
    const b64 = woff2Map[fname];
    if (!b64) {
      missing.push(fname);
      return block.replace(/src:[^;]+;/, "src: local('serif');");
    }
    const family = block.match(/font-family:\s*([^;]+);/);
    const weight = block.match(/font-weight:\s*([^;]+);/);
    const style = block.match(/font-style:\s*([^;]+);/);
    return (
      "@font-face{font-family:" + (family ? family[1] : "KaTeX") +
      ";src:url(data:font/woff2;base64," + b64 + ") format('woff2')" +
      ";font-weight:" + (weight ? weight[1] : "normal") +
      ";font-style:" + (style ? style[1] : "normal") + ";}"
    );
  });
  if (missing.length) console.warn("  ⚠ 缺少字体（已回退 local）:", missing.join(", "));
  return out;
}

async function build() {
  await verifyIntegrity();
  console.log("→ 组装离线 index.html …");
  let shell = await readFile(join(ROOT, "app-shell.html"), "utf8");

  // ===== 应用脚本：esbuild 从 src/main.js 打成单 IIFE =====
  // 入口里 import 的顺序即执行顺序（log → i18n → help → app）。改造前这里是字符串拼接（阶段 1.1 起改用打包器）：
  // 产物形态不变——发布版仍是内联进 index.html 的单 IIFE；--sourcemap 时输出独立的 dist/app.js + app.js.map，
  // Web Inspector 里看到的就是拆分后的源文件与真实行号（tauri dev 走这条，见 tauri.conf.json 的 beforeDevCommand）。
  const bundle = await esbuild({
    entryPoints: [join(ROOT, "src", "main.js")],
    bundle: true,
    format: "iife",
    // es2017：与 vendor/codemirror.js 的打包目标一致。最低支持 macOS 10.15 的 WKWebView（Safari 13）不认识更新的语法，
    // 交给 esbuild 降级。应用里几乎没用新语法，实际改动极小。
    target: "es2017",
    // charset 必须是 utf8：默认的 ascii 会把 17 种语言的文案全部转成 \uXXXX——体积膨胀，而且下面的产物断言会全部失配。
    charset: "utf8",
    minify: false,
    legalComments: "none",
    write: false,
    outfile: "app.js",
    sourcemap: SOURCEMAP ? "external" : false,
    logLevel: "silent",
  });
  const combinedApp = bundle.outputFiles.find((f) => f.path.endsWith("app.js")).text;
  const appMap = bundle.outputFiles.find((f) => f.path.endsWith("app.js.map"));

  // ---- 应用脚本语法校验（BUG-113/152）：语法错误必须在构建期拦住，不能等运行时 IIFE 中断、工具栏全瘫 ----
  // esbuild 自己就会报语法错误；保留这一道是因为它校验的是【最终产物】（含将来任何后处理）。
  try {
    new vm.Script(combinedApp, { filename: "app-bundle.js" });   // 只编译不执行
  } catch (e) {
    console.error(`✗ 应用脚本语法错误: ${e.message}`);
    process.exit(1);
  }
  console.log(`✓ 应用脚本打包并校验通过（${(Buffer.byteLength(combinedApp) / 1024).toFixed(0)} KB${SOURCEMAP ? "，带 sourcemap" : ""}）`);

  // ===== CSS =====（并行读取 #性能12；转换仍串行，因依赖读取结果）
  const [hljsLightRaw, hljsDarkRaw, katexCssRaw] = await Promise.all([
    read("highlight.js/github.css"),
    read("highlight.js/github-dark.css"),
    read("katex/katex.min.css"),
  ]);
  const hljsLight = hljsLightRaw;
  const hljsDark = scopeTheme(hljsDarkRaw, "html.dark");
  const katex = await inlineKatexFonts(katexCssRaw);
  const vendorCss = `\n<!--VENDOR CSS (highlight.js + KaTeX, fonts inlined as base64) -->\n<style>\n${hljsLight}\n${hljsDark}\n${katex}\n</style>\n`;

  // ===== JS (顺序很重要：库在前，应用脚本在后) =====（并行读取 #性能12）
  // 说明：jsPDF/html2canvas-pro 仅供「另存为→PDF」导出；html2canvas-pro 支持 oklch/color-mix/color()
  //   （原版 1.4.1 在 WKWebView 下遇 color(srgb…) 计算色会抛 "unsupported color function"）。
  //   turndown + GFM 插件用于 HTML→Markdown 转换（表格/任务列表/删除线）。
  const [cmJs, purify, marked, katexJs, autoRender, hljsJs, jspdfJs, svg2pdfJs, html2canvasJs, turndownJs, turndownGfmJs, bibtexJs, mermaidJs] = await Promise.all([
    read("codemirror.js"),
    read("purify.min.js"),
    read("marked.min.js"),
    read("katex/katex.min.js"),
    read("katex/auto-render.min.js"),
    read("highlight.js/highlight.min.js"),
    read("jspdf.umd.min.js"),
    read("svg2pdf.umd.min.js"),
    read("html2canvas-pro.min.js"),
    read("turndown.js"),
    read("turndown-plugin-gfm.js"),
    read("bibtex-parser.min.js"),
    read("mermaid.min.js"),
  ]);

  // ---- vendor 补丁在位校验（BUG-177）：codemirror.js 必须是「esbuild 输出 + tools/cm-patches.mjs 声明的补丁」----
  // 补丁曾只存在于工作区文件里，被 `npm run build:cm` 的纯输出覆盖后静默丢失，v2.4.1 发布件因此回退了 3 个滚动修复。
  const missingPatches = verifyCmPatches(cmJs);
  if (missingPatches.length) {
    console.error(`✗ vendor/codemirror.js 缺少补丁：${missingPatches.join("、")}`);
    console.error("  修复：npm run build:cm（重新施加补丁）。不要手改 vendor/codemirror.js。");
    process.exit(1);
  }
  console.log(`✓ vendor/codemirror.js 补丁在位：${PATCHES.map((p) => p.id).join(", ")}`);
  const vendorJs =
    `\n<!--VENDOR JS (CodeMirror 6 → window.CM; DOMPurify, marked, KaTeX, auto-render, highlight.js, jsPDF, html2canvas-pro, turndown, bibtex-parser, mermaid) -->\n` +
    `<script>${cmJs}</script>\n` +
    `<script>${purify}</script>\n` +
    `<script>${marked}</script>\n` +
    `<script id="katex-src">${katexJs}</script>\n` +
    `<script id="katex-autorender-src">${autoRender}</script>\n` +
    `<script>${hljsJs}</script>\n` +
    `<script>${jspdfJs}</script>\n` +
    `<script>${svg2pdfJs}</script>\n` +
    `<script>${html2canvasJs}</script>\n` +
    `<script>${turndownJs}</script>\n` +
    `<script>${turndownGfmJs}</script>\n` +
    `<script>${bibtexJs}</script>\n` +
    `<script id="mermaid-src">${mermaidJs}</script>\n`;

  if (!shell.includes("<!--VENDOR:css-->") || !shell.includes("<!--VENDOR:js-->") || !shell.includes("<!--APP:js-->")) {
    console.error("✗ app-shell.html 缺少 <!--VENDOR:css--> / <!--VENDOR:js--> / <!--APP:js--> 标记");
    process.exit(1);
  }
  // 必须用函数替换：若用字符串，vendor 代码里的 $& $` $' $n 会被当成 replace 的特殊模式
  // （例如 katex 的 "$&" 会被替换成匹配串 "<!--VENDOR:js-->"，导致脚本损坏、公式无法渲染）。
  shell = shell
    .replace("<!--VENDOR:css-->", () => vendorCss)
    .replace("<!--VENDOR:js-->", () => vendorJs);
  // <!--APP:js--> 在 app-shell.html 里位于一对 <script></script> 之内（发布版把整段应用脚本内联进去）。
  // 开发构建不能只把注释换成 <script src>：那样产物就成了 <script><script src="app.js"></script></script>——
  // 外层脚本把 "<script ..." 当 JavaScript 解析（Unexpected token '<'），里层的标签只是文本，app.js 永远不会
  // 被加载，整个应用静默瘫痪（BUG-190：阶段 1.1 引入，tauri dev 自此启动后所有按钮都没反应；e2e 跑的始终是
  // 发布构建，所以一直没被发现）。开发构建必须连同外层的 <script></script> 一起替换。
  if (SOURCEMAP) {
    const before = shell;
    shell = shell.replace(/<script>\s*<!--APP:js-->\s*<\/script>/, () => '<script src="app.js"></script>');
    if (shell === before) { console.error("✗ app-shell.html 里没找到 <script><!--APP:js--></script>（开发构建要整对替换）"); process.exit(1); }
  } else {
    shell = shell.replace("<!--APP:js-->", () => combinedApp);
  }

  await mkdir(DIST, { recursive: true });
  for (const stale of ["app.js", "app.js.map"]) {
    const p = join(DIST, stale);
    if (!SOURCEMAP && existsSync(p)) unlinkSync(p);   // 发布构建不留开发构建的外链文件
  }
  if (SOURCEMAP && appMap) {
    await writeFile(join(DIST, "app.js"), combinedApp, "utf8");
    await writeFile(join(DIST, "app.js.map"), appMap.text, "utf8");
  }
  await writeFile(join(DIST, "index.html"), shell, "utf8");

  const sizeMB = (Buffer.byteLength(shell) / 1024 / 1024).toFixed(2);
  console.log(`✅ 已生成 dist/index.html  (${sizeMB} MB)`);

  // 自检：不应出现任何 http(s) 外链
  const httpMatches = shell.match(/https?:\/\/[^"')\s]+/g) || [];
  const external = httpMatches.filter((u) => !/^https?:\/\/www\.w3\.org/.test(u));
  if (external.length) {
    console.warn("  ⚠ 发现可能的外链:");
    external.slice(0, 10).forEach((u) => console.warn("    " + u));
  } else {
    console.log("  ✓ 自检通过：无外部 http(s) 链接");
  }

  // ---- 产物断言（BUG-152/106/177）：关键内容没进产物 = 能编出来但一运行就瘫痪的包，必须让构建失败 ----
  // 锚文本取"赋值语句"的精确形态（`window.I18N` 这种短文本在读取处/注释里还会出现，不能用）。
  // [锚文本, 期望出现次数, 说明, 在哪找]。"app" = 应用脚本（发布版内联在 shell 里，--sourcemap 时在外链 app.js 里）。
  const count = (hay, needle) => hay.split(needle).length - 1;
  /** @type {[string, number, string, "shell" | "app"][]} */
  const mustHave = [
    ["window.CM=", 1, "CodeMirror 聚合全局（vendor/codemirror.js）", "shell"],
    ["var I18N = {", 1, "界面文案（src/i18n.js；源码是 export const，esbuild 打包时把模块顶层 const 输出为 var）", "app"],
    ["window.HELP_DATA = (", 1, "帮助数据（src/help.js）", "app"],
    ["window.MDEX_LOG = LOG", 1, "日志与诊断面（src/log.js）", "app"],
    ...PATCHES.map((p) => /** @type {[string, number, string, "shell"]} */ ([p.marker, 1, `CM 补丁 ${p.id}`, "shell"])),
  ];
  const inApp = SOURCEMAP ? combinedApp : shell;   // 带 sourcemap 时应用脚本不在 shell 里
  const bad = mustHave.filter(([needle, want, , where]) => count(where === "app" ? inApp : shell, needle) !== want);
  // 应用脚本的三个 window 全局必须由打包产物各赋值一次（少了 = 某个模块没进包）
  if (SOURCEMAP ? !shell.includes('<script src="app.js"></script>') : !shell.includes(combinedApp)) bad.push(["<!--APP:js-->", 1, "应用脚本占位符替换"]);
  if (/<script[^>]*>\s*<script/i.test(shell)) bad.push(["嵌套 <script>", 0, "脚本标签嵌套（外链应用脚本被塞进了内联 <script> 里，外层会把内层标签当 JS 解析）"]);
  if (bad.length) {
    console.error("✗ 产物断言失败（出现次数不符）:");
    for (const [needle, want, why, where] of bad) console.error(`    ${why}: 期望 ${want} 次，实际 ${count(where === "app" ? inApp : shell, needle)} 次  [${needle.slice(0, 60)}]`);
    process.exit(1);
  }
  console.log(`✓ 产物断言通过：${mustHave.length + 1} 项关键内容均在位（含 ${PATCHES.length} 个 CM 补丁标记）`);
}

build().catch((e) => {
  console.error("✗ 构建失败:", e);
  process.exit(1);
});
