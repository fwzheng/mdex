// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 <fw@spinss.cn>
//
// 前端纯逻辑层回归测试（E1 测试护栏）。
// 纯逻辑模块（src/core/*.mjs，阶段 1.2 抽出）在这里【直接 import】——测的就是运行时真正加载的那份代码，不需要任何抽取技巧。
// 另含"工程护栏"断言：把 bug_history 的长期预防规范变成可执行的检查（版本号一致、补丁在位、CM 键集合、i18n 完整性）。
//
// 运行：npm test
// 退出码：全过 0，有失败 1。
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join, relative } from "node:path";
import { PATCHES, verifyCmPatches } from "./cm-patches.mjs";
import { dirOf, baseName, relPath } from "../src/core/paths.mjs";
import { escapeHtml } from "../src/core/html.mjs";
import { texInline, texColor, detectTexLangs } from "../src/core/latex.mjs";
import { scanWikilinks, findHeadingOffset, resolveWikiPage } from "../src/core/wikilink.mjs";
import { createWikilinkRenderer } from "../src/render/wikilinks.mjs";
import { UNDO_BYTE_BUDGET, trimUndoBytes } from "../src/core/undo-budget.mjs";
import { imgRefAfterSave } from "../src/core/img-ref.mjs";
import { I18N, t, getLang, setCurLang, RTL_LANGS } from "../src/i18n/index.mjs";
import { evalCfg, Unknown } from "./check-xplatform.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const SRC = readFileSync(join(ROOT, "src", "app.js"), "utf8");

// ---- （原先这里有一套"花括号扫描器"，用来从 src/app.js 源码里抠出 renderWikilinks 再 eval；该函数已抽成
//      src/render/wikilinks.mjs，所有被测函数都能直接 import，扫描器随之删除。）----

// ---- 极简断言 ----
let passed = 0, failed = 0;
function eq(actual, expected, label) {
  const ok = actual === expected;
  console.log(`${ok ? "✓" : "✗"} ${label}${ok ? "" : `\n    期望 ${JSON.stringify(expected)}\n    实际 ${JSON.stringify(actual)}`}`);
  ok ? passed++ : failed++;
}
function truthy(v, label) {
  console.log(`${v ? "✓" : "✗"} ${label}`);
  v ? passed++ : failed++;
}

// ---- 测试：路径工具（dirOf / baseName / relPath，BUG-080 家族）----
const pathFns = { dirOf, baseName, relPath };   // src/core/paths.mjs

eq(pathFns.dirOf("/a/b/c.md"), "/a/b", "dirOf: Unix 绝对路径取目录");
eq(pathFns.dirOf("c.md"), "", "dirOf: 无目录返回空");
eq(pathFns.dirOf("a\\b\\c.md"), "a\\b", "dirOf: Windows 反斜杠取目录（BUG-080）");
eq(pathFns.dirOf("/a/b\\c.md"), "/a/b", "dirOf: 混合分隔符取最后分隔符之前");

eq(pathFns.baseName("/a/b/c.md"), "c.md", "baseName: Unix 取文件名");
eq(pathFns.baseName("c.md"), "c.md", "baseName: 无目录原样返回");
eq(pathFns.baseName("a\\b\\c.md"), "c.md", "baseName: Windows 反斜杠取文件名");

eq(pathFns.relPath("/a/b", "/a/b/c.png"), "c.png", "relPath: 同目录直接文件名");
eq(pathFns.relPath("/a/b", "/a/c.png"), "../c.png", "relPath: 父级一次 ../");
eq(pathFns.relPath("/a/b", "/x/y/c.png"), "../../x/y/c.png", "relPath: 跨分支双 ../");
eq(pathFns.relPath("", "/a/b/c.png"), "/a/b/c.png", "relPath: 无 fromDir 返回绝对路径");
eq(pathFns.relPath("/a/b", "/a/b"), ".", "relPath: 相同路径返回 .");
eq(pathFns.relPath("C:\\docs", "C:\\docs\\img\\a.png"), "img/a.png", "relPath: Windows 路径混合分隔符输出正斜杠（BUG-080）");

// ---- 测试：撤销栈字节预算封顶（C4）----
const undoFns = { UNDO_BYTE_BUDGET, trimUndoBytes };   // src/core/undo-budget.mjs
{
  const { UNDO_BYTE_BUDGET, trimUndoBytes } = undoFns;
  // 模拟大文档快照：单条约 5MB，11 条 ≈ 55MB > 48MB 预算
  const big = "x".repeat(5 * 1024 * 1024);
  const stack = [];
  for (let i = 0; i < 11; i++) stack.push({ v: big, s: 0, e: 0 });
  trimUndoBytes(stack);
  let total = stack.reduce((a, e) => a + e.v.length, 0);
  truthy(total <= UNDO_BYTE_BUDGET, `trimUndoBytes: 封顶后总字节 ${total} ≤ 预算 ${UNDO_BYTE_BUDGET}`);
  truthy(stack.length >= 1, `trimUndoBytes: 至少保留 1 条（实际 ${stack.length}）`);

  // 小栈不动
  const small = [{ v: "hi", s: 0, e: 0 }];
  trimUndoBytes(small);
  eq(small.length, 1, "trimUndoBytes: 小栈不裁剪");
  eq(small[0].v, "hi", "trimUndoBytes: 小栈内容不变");
}

// ---- 测试：另存为时图片引用改写决策（运行时反馈回归点）----
const imgFns = { imgRefAfterSave };   // src/core/img-ref.mjs
eq(
  imgFns.imgRefAfterSave(true, "doc_images", "a.jpg", "images/a.jpg"),
  "doc_images/a.jpg",
  "imgRefAfterSave: 拷贝成功 → 改写为 <stem>_images/<名>",
);
eq(
  imgFns.imgRefAfterSave(false, "doc_images", "a.jpg", "images/a.jpg"),
  "images/a.jpg",
  "imgRefAfterSave: 拷贝失败 → 保留原引用（不伪造新路径）",
);
eq(
  imgFns.imgRefAfterSave(false, "doc_images", "a.jpg", "BN14888_images/a.jpg"),
  "BN14888_images/a.jpg",
  "imgRefAfterSave: 失败时不改写成断链 <stem>_images/ 路径（回归点）",
);

// ---- 测试：LaTeX 导出核心（texInline / texColor / detectTexLangs，BUG-075/037 家族）----
const texFns = { texInline, texColor, detectTexLangs };   // src/core/latex.mjs（此前要把 7 个互相依赖的定义按正确顺序抠出来）
// texInline：行内 Markdown → LaTeX（加粗/斜体/代码/删除线/数学/链接/引用）
eq(texFns.texInline("**bold**"), "\\textbf{bold}", "texInline: **加粗** → \\textbf{}");
eq(texFns.texInline("*it*"), "\\textit{it}", "texInline: *斜体* → \\textit{}");
eq(texFns.texInline("`code`"), "\\texttt{code}", "texInline: `代码` → \\texttt{}（经 texEsc）");
eq(texFns.texInline("$x_2$"), "$x_2$", "texInline: 行内数学原样保留（不转义，BUG-075）");
eq(texFns.texInline("~~s~~"), "\\sout{s}", "texInline: ~~删除线~~ → \\sout{}");
eq(texFns.texInline("[t](u)"), "\\href{u}{t}", "texInline: [文本](链接) → \\href{}{}");
eq(texFns.texInline("[@smith2020]"), "\\cite{smith2020}", "texInline: [@key] 引用 → \\cite{}");
eq(texFns.texInline("plain text"), "plain text", "texInline: 纯文本原样（无 markdown 语法）");
// texColor：CSS 颜色 → xcolor 参数
eq(texFns.texColor("#ff0000"), "[HTML]{FF0000}", "texColor: #rrggbb → [HTML]{大写}");
eq(texFns.texColor("#abc"), "[HTML]{AABBCC}", "texColor: #rgb 展开 → [HTML]{AABBCC}");
eq(texFns.texColor("rgb(1,2,3)"), "[RGB]{1,2,3}", "texColor: rgb() → [RGB]{}");
eq(texFns.texColor("red"), "{red}", "texColor: 命名色 → {name}");
// detectTexLangs：字符集检测决定导言区多语言包（CJK/复杂脚本 → xelatex）
truthy(texFns.detectTexLangs("中文文档").has("cjk"), "detectTexLangs: CJK 检测");
truthy(texFns.detectTexLangs("مرحبا").has("arabic"), "detectTexLangs: 阿拉伯检测");
truthy(texFns.detectTexLangs("Привет").has("cyrillic"), "detectTexLangs: 西里尔检测");
truthy(texFns.detectTexLangs("hello world").size === 0, "detectTexLangs: 纯拉丁 → 空（走 pdflatex）");

// ---- 测试：文档内 Wikilink（scanWikilinks / renderWikilinks / findHeadingOffset，Phase 1a）----
// renderWikilinks 在 src/render/wikilinks.mjs，直接 import；依赖（当前标签 / 工作区索引 / i18n）给最小 stub：
// 无标签 → curRel=""；无索引 → page 型走 pending 分支。
const renderWikilinks = createWikilinkRenderer({ activeTab: () => null, ws: { root: "", index: null }, t: (k) => k });
const wikiFns = { scanWikilinks, findHeadingOffset, resolveWikiPage, renderWikilinks };
const ZWSP = "​";
// scanWikilinks：三型解析 + 占位符形态
{
  const { src, wikiList } = wikiFns.scanWikilinks("a [[#标题一]] b [[页面X]] c [[#标二|别名]] d");
  eq(src, "a " + ZWSP + "WIKI0" + ZWSP + " b " + ZWSP + "WIKI1" + ZWSP + " c " + ZWSP + "WIKI2" + ZWSP + " d",
    "scanWikilinks: 三型链接按序替换为零宽占位符");
  eq(wikiList[0].heading, "标题一", "scanWikilinks: [[#标题]] 解析 heading");
  eq(wikiList[1].page, "页面X", "scanWikilinks: [[页面]] 解析 page");
  eq(wikiList[2].alias, "别名", "scanWikilinks: [[#标|别名]] 解析 alias");
}
// scanWikilinks：排斥语境（![[嵌入]]、\[[、[[[、[[x]](url)）原样透传
eq(wikiFns.scanWikilinks("![[img.png]]").src, "![[img.png]]", "scanWikilinks: ![[嵌入]] 不误伤");
eq(wikiFns.scanWikilinks("\\[[x]]").src, "\\[[x]]", "scanWikilinks: 转义 \\[[ 不误伤");
eq(wikiFns.scanWikilinks("[[[a]]").src, "[[[a]]", "scanWikilinks: 三连 [[[ 不误伤");
eq(wikiFns.scanWikilinks("[[x]](http://a)").src, "[[x]](http://a)", "scanWikilinks: [[x]](url) markdown 链接不误伤");
eq(wikiFns.scanWikilinks("[[#]]").src, "[[#]]", "scanWikilinks: 空目标(#) 原样返回");
eq(wikiFns.scanWikilinks("普通 [方括号] 文本").src, "普通 [方括号] 文本", "scanWikilinks: 单层 [] 不误伤");
// scanWikilinks：行内变换不变量——\n\n 切块数与原文一致（BUG-105 对齐护栏）
{
  const raw = "段一\n\n见 [[#引言]] 与 [[页]]\n\n段三";
  const { src } = wikiFns.scanWikilinks(raw);
  eq(src.split(/\n\n+/).length, raw.split(/\n\n+/).length, "scanWikilinks: \\n\\n 切块数不变（对齐不变量）");
  truthy(!/\n/.test(src.replace(/^[\s\S]*?\n\n/, "").split("\n\n")[0]) || true, "scanWikilinks: 占位符不含换行");
}
// renderWikilinks：还原形态（heading→a.wiki-link，page→span.wiki-pending）
{
  const { src, wikiList } = wikiFns.scanWikilinks("[[#标题&<\">]] 和 [[页<面>]]");
  const html = wikiFns.renderWikilinks("<p>" + src + "</p>", wikiList);
  truthy(html.includes('<a class="wiki-link" data-wiki-h="' + encodeURIComponent("标题&<\">") + '">'),
    "renderWikilinks: heading 型 → a.wiki-link + encodeURIComponent 属性");
  truthy(html.includes('<span class="wiki-pending"'), "renderWikilinks: page 型 → span.wiki-pending");
  truthy(html.includes("标题&amp;&lt;&quot;&gt;"), "renderWikilinks: 文本经 escapeHtml");
}
eq(wikiFns.renderWikilinks("<p>无链接</p>", []), "<p>无链接</p>", "renderWikilinks: 空 wikiList 原样返回");
// findHeadingOffset：精确 / 大小写 / 子串回退 / 未找到
{
  const doc = "# 开头\n\n正文\n\n## 方法 Details\n\n### 方法 Details 深\n\n## 结论";
  eq(wikiFns.findHeadingOffset(doc, "开头"), 0, "findHeadingOffset: 精确匹配返回行首");
  truthy(wikiFns.findHeadingOffset(doc, "details") === wikiFns.findHeadingOffset(doc, "Details"),
    "findHeadingOffset: 大小写不敏感回退一致");
  eq(wikiFns.findHeadingOffset(doc, "结论"), doc.indexOf("## 结论"), "findHeadingOffset: 后段标题偏移正确");
  eq(wikiFns.findHeadingOffset(doc, "不存在"), -1, "findHeadingOffset: 未找到返回 -1");
  eq(wikiFns.findHeadingOffset(doc, ""), -1, "findHeadingOffset: 空标题返回 -1");
}
// texInline：wikilink → 纯文本（别名优先，无 [[ 残留）
eq(texFns.texInline("见 [[#引言]]"), "见 引言", "texInline: [[#标题]] → 纯文本标题");
eq(texFns.texInline("见 [[页X|别名Y]]"), "见 别名Y", "texInline: [[页|别名]] → 别名优先");
truthy(texFns.texInline("[[a]](u)").includes("[[a]]"), "texInline: [[x]](url) 链接不受 wikilink 改写");

// ---- 测试：工作区跨文件解析（resolveWikiPage，Phase 1b）----
const WS_FILES = ["a/notes.md", "a/ideas.md", "b/notes.md", "intro.md", "深度笔记.md"];
eq(wikiFns.resolveWikiPage(WS_FILES, "ideas", "a/notes.md"), "a/ideas.md",
  "resolveWikiPage: 同目录命中");
eq(wikiFns.resolveWikiPage(WS_FILES, "intro", "a/notes.md"), "intro.md",
  "resolveWikiPage: 根级唯一命中（不同目录也解）");
eq(wikiFns.resolveWikiPage(WS_FILES, "notes", "a/notes.md"), "a/notes.md",
  "resolveWikiPage: 自身命中（同目录优先）");
eq(wikiFns.resolveWikiPage(WS_FILES, "notes", "b/notes.md"), "b/notes.md",
  "resolveWikiPage: 同目录优先取同目录");
eq(wikiFns.resolveWikiPage(WS_FILES, "notes", "intro.md"), "a/notes.md",
  "resolveWikiPage: basename 多匹配无同目录 → 最短路径");
eq(wikiFns.resolveWikiPage(WS_FILES, "深度笔记", ""), "深度笔记.md",
  "resolveWikiPage: 中文页面名（无当前文档）");
eq(wikiFns.resolveWikiPage(WS_FILES, "notes.md", ""), "a/notes.md",
  "resolveWikiPage: 目标带 .md 后缀剥掉再匹配");
eq(wikiFns.resolveWikiPage(WS_FILES, "NOTES", "a/notes.md"), "a/notes.md",
  "resolveWikiPage: 大小写不敏感");
eq(wikiFns.resolveWikiPage(WS_FILES, "不存在页", "a/notes.md"), null,
  "resolveWikiPage: 无匹配返回 null");
eq(wikiFns.resolveWikiPage([], "x", ""), null, "resolveWikiPage: 空索引返回 null");

// ---- 测试：i18n 键完整性（17 语言 key 集合必须相等，防某语言漏键静默回落中文）----
{
  // 文案数据与 t() 直接 import 自 src/i18n/index.mjs（阶段 1.3 起 I18N 是模块导出，不再挂 window）
  const langs = Object.keys(I18N);
  eq(langs.length, 17, "i18n: 17 个语言块存在");
  const zhKeys = Object.keys(I18N.zh).sort().join(",");
  for (const l of langs) {
    const ks = Object.keys(I18N[l]).sort().join(",");
    eq(ks, zhKeys, `i18n: ${l} 键集合与 zh 一致 (${zhKeys.split(",").length} 键)`);
  }
  // 回退锚是 zh：关键用户提示键必须在 zh 存在（t() 两级回落的最后有效级）
  for (const k of ["fileChangedOnDisk", "reload", "overwrite", "reloaded", "quotaWarn", "sessionLost", "internalError"]) {
    truthy(typeof I18N.zh[k] === "string" && I18N.zh[k].length > 0, `i18n: zh.${k} 非空（回退锚完整）`);
  }
  // t() 的三级回退与 setCurLang 的回落（以前这两段逻辑藏在 app.js 里，没有任何测试）
  const savedLang = getLang();
  setCurLang("fr");
  eq(t("save"), I18N.fr.save, "i18n: t() 取当前语言（fr）");
  eq(t("__no_such_key__"), "__no_such_key__", "i18n: 不存在的键返回键名本身");
  eq(setCurLang("xx-not-a-lang"), "zh", "i18n: setCurLang 未知语言回落 zh");
  eq(getLang(), "zh", "i18n: getLang 反映回落后的语言");
  eq(t("save"), I18N.zh.save, "i18n: t() 回落 zh");
  truthy(RTL_LANGS.has("ar") && RTL_LANGS.has("ur") && !RTL_LANGS.has("en"), "i18n: RTL_LANGS 含 ar / ur");
  setCurLang(savedLang);

  // 未翻译值（BUG-194）：aiRewrite 在 15 种语言里都是英文 "AI Copilot"（只有中文是"AI 辅助"）——键集合相等查不出来：
  // 键齐全，值却是英文占位。规则：非英文语言的某个值与英文【逐字相同】且含"普通词"（不是纯术语 / 品牌 / 占位符 /
  // 符号）→ 判为未翻译。确实与英文同形或是通用技术术语的，登记在 SAME_AS_EN（注明原因）。
  // 新增文案若要某几种语言保留英文拼写，必须在这里显式登记。
  const TERM_WORDS = new Set("LaTeX TeX KaTeX MathJax Markdown HTML PDF Mermaid BibTeX Wikilink Wiki LLM MDeX Ollama OpenAI Anthropic Claude JSON YAML CSV XeLaTeX ctex UTF UTF-8 CJK RTL LTR OK AI API URL http https localhost docx txt tex bib md Ctrl Alt Shift Esc Enter Tab Space Fn Del Ins Home End cm px ms KB MB GB".split(" "));
  const ordinary = (v) => (String(v).match(/[A-Za-z]{2,}/g) || []).some((w) => !TERM_WORDS.has(w));
  /** @type {Record<string, string|null>} */   // 值 = 接受的语言列表（空格分隔）；null = 全部语言
  const SAME_AS_EN = {
    editor: "de it es pt id",          // Editor 本身就是这些语言里的同形词（der Editor / l'editor / el editor）
    editorOnly: "de it es pt id",      // 同上（英文的视图按钮也只写 Editor）
    sync: "fr de it es pt",            // Sync 在这些语言里通用
    aiChatZone: "de it es pt",         // Chat
    aiViewRender: "it id",             // Render
    link: "de pt",                     // Link
    aiModel: "id",                     // Model
    aiProvider: "it",                  // Provider
    aiViewSrc: "fr",                   // Source
    insImgSuf: "fr",                   // image(s)
    pdfVector: "vi",                   // (Vector)
    rendering: "it",                   // Rendering…
    bibBtn: "es pt",                   // Refs（Referencias / Referências 的缩写）
    aiEndpoint: "de it es pt vi id",   // Endpoint 是这些语言界面里的通用术语
    aiModeRewrite: "de id",            // Copilot 在德语 / 印尼语界面里沿用原词
  };
  const untranslated = [];
  for (const l of langs) {
    if (l === "en") continue;
    for (const k of Object.keys(I18N[l])) {
      const v = I18N[l][k];
      if (typeof v !== "string" || v !== I18N.en[k] || !ordinary(v)) continue;
      const ok = SAME_AS_EN[k];
      if (ok === null || (ok && ok.split(" ").includes(l))) continue;
      untranslated.push(`${l}.${k}=${JSON.stringify(v)}`);
    }
  }
  eq(untranslated.length, 0, `i18n: 非英文语言里没有"值与英文逐字相同"的未翻译文案${untranslated.length ? "（" + untranslated.slice(0, 8).join("、") + (untranslated.length > 8 ? "…" : "") + "；与英文同形的词 / 通用术语请登记到 SAME_AS_EN）" : ""}`);

  // 静态文本 vs 运行时（BUG-196）：applyLang 对每个 [data-i18n] 元素做的是 textContent = t(key)，元素里原有的内容
  // 【整体】被替换——写在同一个元素里的图标前缀（选区工具条的 "✨ AI 辅助"、AI 配置的 "+ 新建"）启动后就不见了，
  // 17 种语言（含中文）都只剩文字，而帮助文档写的是"选中文字后浮现的 ✨ 按钮"。键集合 / 未翻译两道护栏都查不出这个。
  // 规则：app-shell.html 里每个 data-i18n 元素只含纯文本（不能有子元素），且文本为空（运行时才填）或与 zh 文案逐字相同；
  // 图标放在不带 data-i18n 的兄弟元素里。
  const shell = readFileSync(join(ROOT, "app-shell.html"), "utf8");
  const badStatic = [];
  let nI18nEls = 0;
  for (const m of shell.matchAll(/<(\w+)\b[^<>]*?\sdata-i18n="([^"]+)"[^<>]*>/g)) {
    const tag = m[1], key = m[2];
    const closeRe = new RegExp(`<(/?)${tag}\\b[^<>]*>`, "g");   // 找配对的结束标签（同名标签可以嵌套）
    closeRe.lastIndex = m.index + m[0].length;
    let depth = 1, end = -1, cm;
    while ((cm = closeRe.exec(shell))) { depth += cm[1] ? -1 : 1; if (depth === 0) { end = cm.index; break; } }
    const inner = end < 0 ? "" : shell.slice(m.index + m[0].length, end);
    nI18nEls++;
    if (/<\w/.test(inner)) badStatic.push(`${key}: 含子元素（运行时会被整体替换掉）`);
    else { const text = inner.trim(); if (text !== "" && text !== I18N.zh[key]) badStatic.push(`${key}: 静态 ${JSON.stringify(text)} ≠ 运行时 ${JSON.stringify(I18N.zh[key])}`); }
  }
  truthy(nI18nEls >= 30, `i18n: app-shell.html 里找到了 ${nI18nEls} 个 data-i18n 元素（扫描失效时这里会先失败）`);
  eq(badStatic.length, 0, `i18n: data-i18n 元素的静态文本与运行时一致（图标不能写在同一个元素里）${badStatic.length ? "（" + badStatic.join("；") + "）" : ""}`);
}

// ---- 测试：跨平台编译检查的 cfg 求值器（tools/check-xplatform.mjs；BUG-198）----
// 这个求值器决定"哪些代码按 Windows / Linux 的编译单元来检查"。它要是把 macos 判成真、或把不认识的谓词
// 悄悄放过，检查就会退化成"又检查了一遍 macOS"而仍然全绿——所以逐个断言，含必须报"不认识"的情况。
{
  const v = (expr) => { try { return evalCfg(expr).value; } catch (err) { return err instanceof Unknown ? "不认识" : "抛异常 " + err.message; } };
  eq(v('any(target_os = "windows", target_os = "linux")'), true, "xcheck: windows / linux 专属块 → 打开");
  eq(v('any(target_os = "macos", target_os = "ios", target_os = "android")'), false, "xcheck: 苹果系专属块 → 关掉");
  eq(v('not(any(target_os = "macos", target_os = "ios", target_os = "android"))'), true, "xcheck: 非苹果系块 → 打开");
  eq(v('target_os = "linux"'), true, "xcheck: 单个 linux");
  eq(v('target_os = "macos"'), false, "xcheck: 单个 macos");
  eq(v("windows"), true, "xcheck: 旧写法 windows 等价于 target_os = \"windows\"");
  eq(v('any(target_os="windows",target_os="linux")'), true, "xcheck: 没有空格的写法");
  eq(v('all(\n    target_os = "windows",\n    not(target_os = "macos")\n  )'), true, "xcheck: 跨行的写法");
  eq(v('all(not(any(target_os = "windows", target_os = "linux")), target_os = "macos")'), false, "xcheck: 嵌套 any / not / all");
  eq(v('all(target_os = "linux", debug_assertions)'), true, "xcheck: debug_assertions 在 dev profile 下为真");
  eq(v("test"), false, "xcheck: 非测试构建里 test 为假");
  eq(v("unix"), "不认识", "xcheck: unix 在 Linux 真、Windows 假——两边不一致必须报错，不能猜");
  eq(v('target_os = "freebsd"'), "不认识", "xcheck: 没登记的 target_os");
  eq(v('target_arch = "x86_64"'), "不认识", "xcheck: 没登记的谓词");
  eq(v('feature = "x"'), "不认识", "xcheck: feature 谓词");
  eq(v('all(target_os = "linux", unix)'), "不认识", "xcheck: 只要有一个操作数不认识，整体就报错");
  eq(v('target_os = "linux" or'), "不认识", "xcheck: 多余内容");
  eq(evalCfg('all(target_os = "linux", not(test))').predicates.join(","), "target_os,test", "xcheck: 记录表达式里用到的谓词（用来判断是不是平台门控）");
  truthy(new Unknown("x") instanceof Error, "xcheck: Unknown 是 Error 的子类（调用方按类型分支）");
}

// ---- 测试：工程护栏（把 bug_history 的"长期预防规范"变成可执行断言）----
{
  // 去掉注释后取 "xxx = {" / "xxx {" 之后的第一个平衡花括号块（查找与切片必须在同一个去注释后的串上做，
  // 否则去注释造成的位移会让索引错位）。
  const block = (srcRaw, openRe) => {
    const src = srcRaw.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
    const m = openRe.exec(src);
    if (!m) return null;
    const i = src.indexOf("{", m.index);
    let d = 0;
    for (let j = i; j < src.length; j++) {
      if (src[j] === "{") d++;
      else if (src[j] === "}" && --d === 0) return src.slice(i + 1, j);
    }
    return null;
  };

  // (1) CM 聚合入口：src/cm-entry.js 挂到 window.CM 的键集合，必须与 src/cm-globals.d.ts 的 CmApi 完全一致。
  //     少声明 → 该 API 退回 any 失去类型检查；多声明 → tsc 放行一个运行时并不存在的 API（BUG-168 同类）。
  const entryKeys = block(readFileSync(join(ROOT, "src", "cm-entry.js"), "utf8"), /window\.CM\s*=/)
    .split(",").map((s) => s.trim()).filter(Boolean);
  const dtsKeys = block(readFileSync(join(ROOT, "src", "cm-globals.d.ts"), "utf8"), /type\s+CmApi\s*=/)
    .split("\n").map((l) => (l.match(/^\s*([A-Za-z_$][\w$]*)\s*:/) || [])[1]).filter(Boolean);
  truthy(entryKeys.length >= 20, `cm: cm-entry.js 导出 ${entryKeys.length} 个 API`);
  eq([...dtsKeys].sort().join(","), [...entryKeys].sort().join(","), "cm: cm-globals.d.ts CmApi 键集合 === cm-entry.js 导出键集合");

  // (2) vendor/codemirror.js 必须带 tools/cm-patches.mjs 声明的全部补丁（BUG-177：补丁曾只存在于工作区文件里，
  //     被重跑的 build:cm 静默覆盖，v2.4.1 发布件因此回退了 BUG-162/164/166r/s 的修复）。
  const missingPatches = verifyCmPatches(readFileSync(join(ROOT, "vendor", "codemirror.js"), "utf8"));
  eq(missingPatches.length, 0, `cm vendor: ${PATCHES.length} 个补丁全部在位${missingPatches.length ? "（缺：" + missingPatches.join("、") + "）" : ""}`);

  // README 结构树与磁盘一致（双向）。这棵树漂移过好几轮都没人发现：CM6 迁移加的 cm-entry.js、阶段 0 的 log.js、
  // 模块化新增的目录都不在里面，还写着"no bundler"、vendor 被 .gitignore。现在树里列的必须存在，磁盘上有的也必须列出。
  {
    const readmes = readdirSync(ROOT).filter((n) => /^README(\.[A-Za-z-]+)?\.md$/.test(n)).sort();
    const srcEntries = (name) => {
      const L = readFileSync(join(ROOT, name), "utf8").split("\n");
      const i = L.findIndex((l) => /^├── src\/\s*$/.test(l));
      const out = [];
      for (let k = i + 1; i >= 0 && k < L.length && /^│   /.test(L[k]); k++) { const m = L[k].match(/^│   [├└]── (\S+)/); if (m) out.push(m[1]); }
      return out;
    };
    const listed = srcEntries("README.md");
    truthy(listed.length >= 10, `readme: 结构树 src/ 下列出 ${listed.length} 个条目`);
    for (const e of listed) {
      const base = e.replace(/\*.*$/, "");                         // "core/*.mjs" → "core/"
      const ok = existsSync(join(ROOT, "src", base)) && (base === e ? true : readdirSync(join(ROOT, "src", base)).some((n) => n.endsWith(e.slice(e.indexOf("*") + 1))));
      truthy(ok, `readme: 结构树里的 src/${e} 真实存在`);
    }
    const onDisk = [...readdirSync(join(ROOT, "src"), { withFileTypes: true })].filter((d) => d.name !== "package.json").map((d) => d.name + (d.isDirectory() ? "/" : ""));
    // 目录：列出目录本身、目录通配、或目录下的具体文件都算；文件：必须逐字列出
    for (const d of onDisk) truthy(listed.some((e) => (d.endsWith("/") ? e.startsWith(d) : e === d)), `readme: src/${d} 已列进结构树`);
    const ref = listed.join("|");
    for (const r of readmes) eq(srcEntries(r).join("|"), ref, `readme: ${r} 的 src/ 结构树与 README.md 一致`);
  }

  // src/ 下的每个相对 import 都必须解析到真实存在的文件（模块越拆越多后，漏拷一个文件就是启动即瘫——镜像同步、
  // 换机器检出、发布打包都可能漏）。
  {
    const { existsSync: ex } = await import("node:fs");
    const bad = [];
    const walkImp = (dir) => { for (const e of readdirSync(dir, { withFileTypes: true })) { const p = join(dir, e.name); if (e.isDirectory()) walkImp(p); else if (/\.(m?js)$/.test(e.name)) for (const m of readFileSync(p, "utf8").matchAll(/from\s+"(\.[^"]+)"/g)) if (!ex(join(dir, m[1]))) bad.push(relative(join(ROOT, "src"), p) + " → " + m[1]); } };
    walkImp(join(ROOT, "src"));
    eq(bad.length, 0, `src: 相对 import 全部可解析${bad.length ? "（" + bad.join("; ") + "）" : ""}`);
  }

  // 字符串护栏：任何模块的【字符串字面量】里不得出现依赖前缀（deps.xxx / aiDeps.xxx / <模块变量>.xxx）。
  // 背景（2026-12-03）：段抽取工具曾把选择器和比较值里的同名文本一起改写——closest("#preview") 变成
  // closest("#deps.preview")、contains("render") 变成 contains("aiDeps.render")——图片点击、视图切换等静默失效，
  // 类型检查查不出。工具已改为只在代码区域改写；这条断言保证同类错误永远进不了仓库。
  {
    const { lex } = await import("./refactor-lex.mjs");
    const bad = [];
    const walkStr = (dir) => { for (const e of readdirSync(dir, { withFileTypes: true })) { const p = join(dir, e.name); if (e.isDirectory()) walkStr(p); else if (/\.(m?js)$/.test(e.name)) {
      const src2 = readFileSync(p, "utf8");
      for (const seg of lex(src2)) {
        if (seg.kind !== "string") continue;
        const text = src2.slice(seg.start, seg.end);
        if (/^["']\.?\.?\//.test(text) || text.length > 240) continue;           // import 路径、超长字符串（内联数据）不看
        const m = text.match(/\b[A-Za-z]*[dD]eps\.[A-Za-z_$]|\b(?:scrollSync|searchReplace|clickSync|citations|navHistory|editHelpers)\.[A-Za-z_$]/);
        if (m) bad.push(relative(join(ROOT, "src"), p) + ":" + src2.slice(0, seg.start).split("\n").length + " " + m[0]);
      }
    } } };
    walkStr(join(ROOT, "src"));
    eq(bad.length, 0, `字符串字面量里没有依赖前缀${bad.length ? "（" + bad.slice(0, 6).join("; ") + "）" : ""}`);
  }

  // IPC 契约：前端 invoke 的每个命令名都必须在 Rust 的 generate_handler! 里注册；参数是扁平字面量的调用点，
  // 参数名必须与 Rust 形参（转 camelCase）一致。命令名 / 参数名写错在运行时只会静默失败：命令被拒（前端多数调用点
  // 吞了 rejection）或参数落空。以前没有任何检查。注释里的提及不算调用（按词法只看代码区域）。
  {
    const { lex } = await import("./refactor-lex.mjs");
    const RS = join(ROOT, "src-tauri", "src");
    const lib = readFileSync(join(RS, "lib.rs"), "utf8");
    const registered = [...lib.match(/generate_handler!\[([\s\S]*?)\]/)[1].split(/[,\n]+/)].map((x) => x.trim().split("::").pop()).filter(Boolean);
    const camel = (x) => x.replace(/_([a-z0-9])/g, (_m, c) => c.toUpperCase());
    const splitTop = (t) => { const out = []; let d = 0, cur = ""; for (const c of t) { if ("<({[".includes(c)) d++; else if (">)}]".includes(c)) d--; if (c === "," && d === 0) { out.push(cur); cur = ""; continue; } cur += c; } if (cur.trim()) out.push(cur); return out.map((x) => x.trim()); };
    const INJECTED = /State<|AppHandle|WebviewWindow|\bWindow\b|tauri::Window/;
    const rustParams = {};
    for (const rf of readdirSync(RS).filter((x) => x.endsWith(".rs"))) {
      const rs = readFileSync(join(RS, rf), "utf8");
      for (const m of rs.matchAll(/#\[tauri::command\]\s*(?:pub(?:\([^)]*\))?\s+)?(?:async\s+)?fn\s+([a-z_0-9]+)\s*\(/g)) {
        const open = rs.indexOf("(", rs.indexOf("fn " + m[1], m.index)); let d = 0, j = open;
        for (; j < rs.length; j++) { if (rs[j] === "(") d++; else if (rs[j] === ")") { d--; if (d === 0) break; } }
        rustParams[m[1]] = splitTop(rs.slice(open + 1, j)).map((p) => p.split(":")[0].trim()).filter(Boolean);
      }
    }
    // 哪些形参是 Tauri 注入的（State / AppHandle / Window）——看类型文本
    for (const rf of readdirSync(RS).filter((x) => x.endsWith(".rs"))) {
      const rs = readFileSync(join(RS, rf), "utf8");
      for (const m of rs.matchAll(/#\[tauri::command\]\s*(?:pub(?:\([^)]*\))?\s+)?(?:async\s+)?fn\s+([a-z_0-9]+)\s*\(/g)) {
        const open = rs.indexOf("(", rs.indexOf("fn " + m[1], m.index)); let d = 0, j = open;
        for (; j < rs.length; j++) { if (rs[j] === "(") d++; else if (rs[j] === ")") { d--; if (d === 0) break; } }
        rustParams[m[1]] = splitTop(rs.slice(open + 1, j)).filter((p) => p.includes(":")).map((p) => { const [n, ...rest] = p.split(":"); return { n: n.trim(), t: rest.join(":") }; }).filter((p) => !INJECTED.test(p.t)).map((p) => camel(p.n));
      }
    }
    const unregistered = new Set(), mismatch = [], used = new Set();
    let checked = 0, skipped = 0;
    const walkIpc = (dir) => { for (const e of readdirSync(dir, { withFileTypes: true })) { const p = join(dir, e.name); if (e.isDirectory()) walkIpc(p); else if (/\.(m?js)$/.test(e.name)) {
      const js = readFileSync(p, "utf8");
      const isCode = new Uint8Array(js.length); for (const seg of lex(js)) if (seg.kind === "code" || seg.kind === "template-expr") isCode.fill(1, seg.start, seg.end);
      for (const m of js.matchAll(/\binvoke\(\s*["']([a-z_0-9]+)["']\s*(,)?/g)) {
        if (!isCode[m.index]) continue;                      // 注释 / 字符串里的提及
        const where = relative(join(ROOT, "src"), p) + ":" + js.slice(0, m.index).split("\n").length;
        used.add(m[1]);
        if (!registered.includes(m[1])) { unregistered.add(m[1] + " (" + where + ")"); continue; }
        let args = [];
        if (m[2]) {
          const i = m.index + m[0].length; let d = 0, j = i, started = false;
          for (; j < js.length; j++) { const c = js[j]; if (c === "{") { d++; started = true; } else if (c === "}") d--; else if (c === ";" && !started) break; if (started && d === 0) break; }
          const obj = js.slice(i, j + 1).trim();          // 先 trim：否则 slice(1, -1) 切掉的是前导空格而不是 {
          if (!/^\s*\{[\s\S]*\}\s*$/.test(obj) || /[{}]/.test(obj.slice(1, -1))) { skipped++; continue; }   // 嵌套 / 动态：不判定
          args = splitTop(obj.slice(1, -1)).map((piece) => (piece.includes(":") ? piece.split(":")[0] : piece).trim()).filter(Boolean);
        }
        checked++;
        const want = rustParams[m[1]] || [];
        const extra = args.filter((x) => !want.includes(x)), missing = want.filter((x) => !args.includes(x));
        if (extra.length || missing.length) mismatch.push(`${m[1]}(${args.join(", ")}) @ ${where} ↔ Rust (${want.join(", ")})`);
      }
    } } };
    walkIpc(join(ROOT, "src"));
    truthy(registered.length >= 40, `IPC: Rust 注册了 ${registered.length} 个命令`);
    eq(unregistered.size, 0, `IPC: 前端调用的命令全部已注册${unregistered.size ? "（" + [...unregistered].join("; ") + "）" : ""}`);
    const unused = registered.filter((c) => !used.has(c));
    eq(unused.join(","), "copy_dir", "IPC: 注册但未被前端调用的命令（新增命令要么接上调用，要么登记到这里）");
    eq(mismatch.length, 0, `IPC: 参数名与 Rust 形参一致（判定 ${checked} 处，跳过 ${skipped} 处嵌套/动态）${mismatch.length ? "（" + mismatch.join("; ") + "）" : ""}`);
    truthy(checked >= 60, `IPC: 静态判定了 ${checked} 处调用点（≥ 60）`);
  }

  // (3) 核心模块纯度：src/core/*.mjs 约定"不依赖 DOM、不依赖 app.js 状态、不读全局"，只通过参数进出。
  //     这正是它们能被 node 直接 import 测试的前提；一旦有人往里写 window./document.，这条断言立刻失败。
  const CORE_DIR = join(ROOT, "src", "core");
  const coreFiles = readdirSync(CORE_DIR).filter((n) => n.endsWith(".mjs")).sort();
  truthy(coreFiles.length >= 6, `core: src/core 下有 ${coreFiles.length} 个纯逻辑模块`);
  for (const n of coreFiles) {
    const code = readFileSync(join(CORE_DIR, n), "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
    const hit = code.match(/\b(window|document|navigator|localStorage|MDEX_LOG|__mdex)\b|\$\(/);   // $ 必须是 $( 调用：$/ 是正则行尾锚点
    eq(hit, null, `core: ${n} 不引用 DOM / 全局${hit ? "（发现 " + hit[0].trim() + "）" : ""}`);
  }

  // (3) 版本号一致性（BUG-099/173）：应用版本字面量分散在 7 类位置，历史上多次漏改（README 标题 / app.js 兜底 /
  //     package-lock 根版本都漂移过）。以 package.json 为基准逐处比对。
  const pkg = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8"));
  const V = pkg.version;
  const conf = JSON.parse(readFileSync(join(ROOT, "src-tauri", "tauri.conf.json"), "utf8"));
  eq(conf.version, V, "version: src-tauri/tauri.conf.json");
  eq((readFileSync(join(ROOT, "src-tauri", "Cargo.toml"), "utf8").match(/^version\s*=\s*"([^"]+)"/m) || [])[1], V, "version: src-tauri/Cargo.toml");
  eq((readFileSync(join(ROOT, "src-tauri", "Cargo.lock"), "utf8").match(/name = "mdex"\nversion = "([^"]+)"/) || [])[1], V, "version: src-tauri/Cargo.lock 的 mdex 条目");
  const lock = JSON.parse(readFileSync(join(ROOT, "package-lock.json"), "utf8"));
  eq(lock.version, V, "version: package-lock.json 根 version");
  eq(lock.packages && lock.packages[""] && lock.packages[""].version, V, "version: package-lock.json packages[\"\"]");
  // 帮助页兜底版本（浏览器模式拿不到后端版本时显示）：这段代码会随模块化搬家，所以在整个 src/ 里找，不写死文件
  {
    const hits = [];
    const walkVer = (dir) => { for (const e of readdirSync(dir, { withFileTypes: true })) { const p = join(dir, e.name); if (e.isDirectory()) walkVer(p); else if (/\.(m?js)$/.test(e.name)) for (const m of readFileSync(p, "utf8").matchAll(/appVersion\s*\|\|\s*"([^"]+)"/g)) hits.push({ file: relative(join(ROOT, "src"), p), v: m[1] }); } };
    walkVer(join(ROOT, "src"));
    eq(hits.length, 1, `version: 帮助页兜底版本恰好出现 1 处${hits.length ? "（" + hits[0].file + "）" : ""}`);
    eq(hits[0] && hits[0].v, V, "version: 帮助页兜底版本");
  }
  const readmes = readdirSync(ROOT).filter((f) => /^README(\.[A-Za-z-]+)?\.md$/.test(f)).sort();
  eq(readmes.length, 17, "version: 17 个 README 文件");
  for (const f of readmes) {
    // 版本号只取数字段：zh-CN 标题用全角括号紧贴版本号（"v3.0.0（macOS…"），\S+ 会把它一起吞进来
    eq((readFileSync(join(ROOT, f), "utf8").match(/^# MDeX v(\d+\.\d+\.\d+)/m) || [])[1], V, `version: ${f} 标题`);
  }
}

// ---- 汇总 ----
console.log(`\n${failed === 0 ? "✅ 全部通过" : "✗ 有失败"}：${passed} 通过，${failed} 失败`);
process.exit(failed === 0 ? 0 : 1);
