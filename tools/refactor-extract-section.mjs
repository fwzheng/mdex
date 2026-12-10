// SPDX-License-Identifier: Apache-2.0
//
// 段级抽取工具（阶段 1 模块化用）：把 src/app.js 里"一个段头注释到下一个段头之间"的顶层声明整体搬进一个工厂函数模块。
// 代码逐字不变，只做三件事：依赖显式化、对外接口显式化、可变共享状态的边界显式化。
// 做法与注意事项见 reports/06-架构改造路线.md 的"模块化的做法"第 7 条。
//
// 用法：
//   node tools/refactor-extract-section.mjs <段头关键字> <工厂名> <模块路径>              只分析（不写盘）
//   node tools/refactor-extract-section.mjs <段头关键字> <工厂名> <模块路径> --apply [--live a,b] [--pub a,b]
// 例：
//   node tools/refactor-extract-section.mjs "搜索替换" createSearchReplace src/editor/search.mjs
//   node tools/refactor-extract-section.mjs "搜索替换" createSearchReplace src/editor/search.mjs --apply --live scrollSrc
//
// 规则：
//   · 整段声明 → export function createX(deps) { …; return { 对外用到的函数 } }
//   · 依赖一律经 deps.x 惰性访问（app.js 侧用 getter 传入）；段内会写入的外层状态必须显式 --live（配 setter），
//     否则分析阶段直接报错
//   · 段内 let/var 声明、又被段外引用的可变状态 → 返回对象里用 getter/setter，段外引用改成 <模块变量>.<名字>
//   · 模块化的名字（$ / t / texInline …）自动 import；段内有同名局部变量的不算依赖（模块化名字除外）
//   · 一条声明语句的多个名字、无初始值的声明名、跨行带尾注释的语句都能识别
//   · 改写时区分 变量引用 / 对象键名 / 简写属性；判断上下文前先剥掉注释和字符串
//   · 写盘前对生成的模块和 app.js 做 node --check，任何一方失败都不写盘
//   · 抽完后必须：npm run typecheck（查漏掉的依赖）→ npm run build:html → 启动零错误检查 → 相关 e2e
//     （tsc 查不出暂时性死区；"启动零错误"是惰性依赖规则的守卫）
//
// 不在本工具职责内、需要手工处理的情形：
//   · 段尾若有顶层的"收尾代码"（如 init(); 调用），不会被搬走
//   · 抽出后 app.js 顶部需自行补 import（本工具会自动加在 createAiModule 的 import 之后）
//   · README 结构树需同步（npm test 有双向护栏会提醒）
//   · 新模块建议补一条 e2e 冒烟——被抽出的段往往此前没有任何自动化覆盖

import fs from "node:fs";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { relative, dirname } from "node:path";
import { lex } from "./refactor-lex.mjs";

const [mark, factory, modulePath, ...rest] = process.argv.slice(2);
const APPLY = rest.includes("--apply");
const opt = (k) => { const i = rest.indexOf(k); return i >= 0 ? rest[i + 1].split(",").filter(Boolean) : []; };
const LIVE = opt("--live"), PUB = opt("--pub");
const LINES = rest.includes("--lines") ? rest[rest.indexOf("--lines") + 1].split("-").map(Number) : null;   // --lines A-B：按行范围（1-based，闭区间）抽取没有段头的一块顶层声明；此时 <段头关键字> 参数用作标题

const MODULE_OF = {
  $: "ui/dom.mjs", $input: "ui/dom.mjs", $textarea: "ui/dom.mjs", $select: "ui/dom.mjs", $button: "ui/dom.mjs",
  swallow: "ui/swallow.mjs", toast: "ui/toast.mjs",
  t: "i18n/index.mjs", getLang: "i18n/index.mjs", setCurLang: "i18n/index.mjs", I18N: "i18n/index.mjs", RTL_LANGS: "i18n/index.mjs",
  escapeHtml: "core/html.mjs", texInline: "core/latex.mjs", texEsc: "core/latex.mjs", texColor: "core/latex.mjs", detectTexLangs: "core/latex.mjs",
  parseCiteInner: "core/latex.mjs", texEscText: "core/latex.mjs", TEX_ESC_MAP: "core/latex.mjs",
  dirOf: "core/paths.mjs", baseName: "core/paths.mjs", relPath: "core/paths.mjs",
  scanWikilinks: "core/wikilink.mjs", findHeadingOffset: "core/wikilink.mjs", resolveWikiPage: "core/wikilink.mjs",
  trimUndoBytes: "core/undo-budget.mjs", UNDO_BYTE_BUDGET: "core/undo-budget.mjs", imgRefAfterSave: "core/img-ref.mjs",
};
const APP = "src/app.js"; const src = fs.readFileSync(APP, "utf8"); const L = src.split("\n");
const strip = (s) => s.replace(/'(?:[^'\\\n]|\\.)*'/g, "''").replace(/"(?:[^"\\\n]|\\.)*"/g, '""').replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");   // 先剥字符串再剥注释："image/*" 这类字符串里的 /* 否则会被当成块注释开头，吞掉后面一大段代码
// 只有"代码区域"里的出现才算引用。字符串 / 注释 / 模板文本 / 正则里的同名文本必须原样保留——
// 曾经把 closest("#preview") 改成 closest("#deps.preview")、classList.contains("render") 改成 contains("aiDeps.render")，
// 造成图片点击失效、视图切换失效等一批静默回归（2026-12-03）。
const codeOffsets = (text) => {
  const ok = new Uint8Array(text.length);
  for (const seg of lex(text)) if (seg.kind === "code" || seg.kind === "template-expr") ok.fill(1, seg.start, seg.end);
  return ok;
};
// 从 offset 向前找最近的一个『未闭合』括号：{ 表示处在对象字面量里，( 表示函数实参。用来区分 { a, b } 与 f(a, b)。
const openerBefore = (text, offset) => {
  const s = strip(text.slice(Math.max(0, offset - 400), offset));
  let depth = 0;
  for (let i = s.length - 1; i >= 0; i--) {
    const c = s[i];
    if (c === '}' || c === ')' || c === ']') depth++;
    else if (c === '{') { if (depth === 0) return '{'; depth--; }
    else if (c === '(') { if (depth === 0) return '('; depth--; }
    else if (c === '[') { if (depth === 0) return '['; depth--; }
    else if (c === ';') return null;
  }
  return null;
};
const word = (n) => new RegExp("(?<![\\w$.])" + n.replace(/\$/g, "\\$") + "(?![\\w$])", "g");
const cnt = (code, n) => (code.match(word(n)) || []).length;
const idx = (pred, from = 0) => L.findIndex((l, i) => i >= from && pred(l, i));
const die = (m) => { console.error("✗ " + m); process.exit(1); };

// ---- 定位 ----
let h = idx((l) => /^\s*\/[\/*] -{5,}/.test(l) && l.includes(mark));
if (LINES) { if (!(LINES[0] > 0 && LINES[1] >= LINES[0] && LINES[1] <= L.length)) die("--lines 范围非法"); }
else if (h < 0) die("段头未找到: " + mark);
let e = LINES ? LINES[1] : idx((l) => /^  (?:\/\*|\/\/) -{5,}/.test(l), h + 1);   // 下一个段头（块注释或行注释形式）
if (e < 0) e = idx((l, i) => i > h && /^  init\(\);/.test(l), h);
if (!LINES && e < 0) die("段尾未找到");
if (LINES) { h = LINES[0] - 1; }
let hEnd = h;   // 多行段头注释：首行 /* ---------- 之后还有说明行，直到闭合的 */ 都算段头
if (!LINES && L[h].trimStart().startsWith("/*") && !/\*\/\s*$/.test(L[h])) { while (hEnd < e && !/\*\/\s*$/.test(L[hEnd])) hEnd++; }
const hb = LINES ? h : hEnd + 1;   // 行范围模式下第一行就是代码
const headerDoc = LINES ? mark : L.slice(h, hEnd + 1).map((l) => l.trim()).join("\n// ").replace(/^\/\*\s*-+\s*/, "").replace(/\s*-+\s*\*\/$/, "").replace(/-+$/, "").trim();

// ---- 分析 ----
// 一条声明语句（可跨行、可带尾注释、可声明多个名字、可无初始值）里的全部名字
const declarators = (stmt) => {
  const s = strip(stmt).replace(/;\s*$/, "");
  if (/^[\[{]/.test(s)) { const pat = s.slice(0, s.indexOf("=")); return [...pat.matchAll(/[A-Za-z_$][\w$]*/g)].map((x) => x[0]).filter((n) => !["async", "function"].includes(n)); }   // 解构声明 const { a, b } = … / const [a, b] = …
  return [...s.matchAll(/(?:^|,)\s*([A-Za-z_$][\w$]*)\s*(?==|,|;|$)/g)].map((x) => x[1]);
};
const stmtAt = (i, end) => { let s = L[i], j = i; while (!/;\s*$/.test(strip(s)) && j + 1 < end && j - i < 12) s += "\n" + L[++j]; return s; };
const declared = [];
for (let i = hb; i < e; i++) {
  let m; if ((m = L[i].match(/^  (?:async )?function ([A-Za-z_$][\w$]*)/))) { declared.push({ n: m[1], let: false }); continue; }
  if ((m = L[i].match(/^  (let|const|var) (.*)$/))) {
    const stmt = stmtAt(i, e); i += stmt.split("\n").length - 1;
    for (const n of declarators(m[2] + stmt.slice(m[2].length))) declared.push({ n, let: m[1] !== "const" });
  }
}
const inside = strip(L.slice(hb, e).join("\n"));
const outside = strip([...L.slice(0, h + 1), ...L.slice(e)].join("\n"));
const tops = new Set(Object.keys(MODULE_OF));
for (let k = 0; k < L.length; k++) {
  let m; if ((m = L[k].match(/^  (?:async )?function ([A-Za-z_$][\w$]*)/))) { tops.add(m[1]); continue; }
  if ((m = L[k].match(/^  (?:let|const|var) (.*)$/))) { const stmt = stmtAt(k, L.length); k += stmt.split("\n").length - 1; for (const n of declarators(m[1] + stmt.slice(m[1].length))) tops.add(n); }
}
const declaredNames = declared.map((d) => d.n);
const pub = declared.filter((d) => cnt(outside, d.n) > 0);
const letPub = pub.filter((d) => d.let).map((d) => d.n);
const fnPub = pub.filter((d) => !d.let).map((d) => d.n);
const deps = [], shadowed = [];
for (const n of tops) {
  if (declaredNames.includes(n)) continue;
  const c = cnt(inside, n); if (!c) continue;
  const esc = n.replace(/\$/g, "\\$");
  const shadow = new RegExp("(function\\s+" + esc + "\\s*\\(|(?:let|const|var)\\s+" + esc + "\\b|\\(\\s*" + esc + "\\s*\\)\\s*=>|function\\s*[\\w$]*\\s*\\([^()]*\\b" + esc + "\\b[^()]*\\))").test(inside);   // 段内声明 / 函数形参 / 单参箭头形参（调用实参不算）
  if (shadow && !MODULE_OF[n]) { shadowed.push(n); continue; }
  const writes = (inside.match(new RegExp("(?<![\\w$.!<>])" + esc + "\\s*(=(?!=)|\\+=|-=|\\*=|/=|\\+\\+|--)", "g")) || []).length;
  deps.push({ n, c, writes });
}
console.log(`段: L${hb + 1}–L${e}（${e - h} 行）  段头: ${L[h].trim().slice(0, 50)}`);
console.log(`段内顶层声明 ${declared.length} 个: ${declared.map((d) => d.n + (d.let ? "(let)" : "")).join(", ")}`);
console.log(`被段外引用 → return: ${pub.map((d) => d.n).join(", ") || "(无)"}${letPub.length ? `   其中可变状态（经 getter）: ${letPub.join(", ")}` : ""}`);
console.log(`依赖: ${deps.map((d) => d.n + "×" + d.c + (MODULE_OF[d.n] ? "[模块]" : "") + (d.writes ? `[写${d.writes}]` : "")).join(", ")}${shadowed.length ? "\n段内有同名局部变量（不算依赖）: " + shadowed.join(", ") : ""}`);
const bad = deps.filter((d) => d.writes && !LIVE.includes(d.n) && !MODULE_OF[d.n]);
if (bad.length) die("这些依赖在段内被写入，必须列为 --live: " + bad.map((d) => d.n).join(", "));
if (!APPLY) process.exit(0);

// ---- 改写段体：依赖名 → deps.名字（区分 对象键名 / 简写属性 / 形参）----
const appDeps = deps.filter((d) => !MODULE_OF[d.n]);
for (const n of LIVE) if (!appDeps.some((x) => x.n === n)) die("live 依赖不在候选里: " + n);
let body = L.slice(hb, e).join("\n");
if (/\bdeps\b/.test(body)) die("段内已有 deps");
for (const d of appDeps) {
  const isCode = codeOffsets(body);   // 每轮重算（改写会改变偏移）
  body = body.replace(word(d.n), (m, offset) => {
    if (!isCode[offset]) return m;    // 字符串 / 注释 / 模板文本 / 正则里：不动
    const before = strip(body.slice(Math.max(0, offset - 80), offset)), after = strip(body.slice(offset + m.length, offset + m.length + 12));   // 判断上下文前先去掉注释/字符串（键名前一行可能带行注释）
    if (/^\s*:/.test(after) && /[{,]\s*$/.test(before)) return m;                        // 对象键名
    if (/^\s*[,}]/.test(after) && /[{,]\s*$/.test(before) && openerBefore(body, offset) === "{") return m + ": deps." + d.n;   // 简写属性 { name }：最近未闭合括号必须是 {，否则是调用实参
    return "deps." + d.n;
  });
}
const returns = PUB.length ? PUB : pub.map((d) => d.n);
const varName = factory.replace(/^create/, "").replace(/^./, (c) => c.toLowerCase());
const title = LINES ? mark : L[h].trim().replace(/^[\/*] -{5,} /, "").replace(/ -{5,}.*$/, "").trim();
const byMod = {};
for (const d of deps) if (MODULE_OF[d.n]) (byMod[MODULE_OF[d.n]] = byMod[MODULE_OF[d.n]] || []).push(d.n);
const importLines = Object.entries(byMod).map(([m, names]) => { const rel = relative(dirname(modulePath), "src/" + m); return `import { ${names.join(", ")} } from "${rel.startsWith(".") ? rel : "./" + rel}";`; });
const returnExpr = returns.map((n) => (letPub.includes(n) ? `get ${n}() { return ${n}; }, set ${n}(v) { ${n} = v; }` : n)).join(", ");
const moduleSrc = `// SPDX-License-Identifier: Apache-2.0
//
// ${headerDoc}
//
// 从 src/app.js 抽出的模块（改造路线 reports/06 阶段 1.5）。整段声明搬进工厂函数，对外用到的函数由工厂 return。
// 依赖全部显式列出，并一律经 deps.x 惰性访问（不在创建时求值）：可变状态${LIVE.length ? "（" + LIVE.join(", ") + "，段内会写）" : ""}不会在创建时被固化，
// 也不依赖各段的抽取顺序。
${importLines.join("\n")}

export function ${factory}(deps) {
${body}
  return { ${returnExpr} };
}
`;

// ---- 改写 app.js ----
const args = appDeps.map((d) => (LIVE.includes(d.n) ? `get ${d.n}() { return ${d.n}; }, set ${d.n}(v) { ${d.n} = v; }` : `get ${d.n}() { return ${d.n}; }`));
const out = L.slice();
const callLine = ` = ${factory}({ ${args.join(", ")} });`;
if (letPub.length) {
  out.splice(h, e - h, `  // ---------- ${title}：见 ${modulePath} ----------`, `  const ${varName}${callLine}`,
    `  const { ${fnPub.join(", ")} } = ${varName};   // 函数；可变状态（${letPub.join(", ")}）经 ${varName}.xxx 访问`);
  const re = new RegExp("(?<![\\w$.])(" + letPub.join("|") + ")(?![\\w$])", "g");
  // 段外引用 → 模块变量.名字。但访问器定义里的属性名不能动（其它模块的调用行里会有 get lastEditorUser() { return lastEditorUser; }），
  // 所以：后面紧跟 "(" 的匹配（get x() / set x(v)）原样保留，只改写真正读取/赋值的位置。
  for (let i = 0; i < out.length; i++) {
    if (i >= h && i <= h + 2) continue;
    const line = out[i], isCode = codeOffsets(line);
    out[i] = line.replace(new RegExp(re.source, "g"), (m, name, offset, str) => (!isCode[offset] || /^\s*\(/.test(str.slice(offset + m.length)) ? m : varName + "." + name));   // 非代码区域与访问器名不动
  }
} else {
  out.splice(h, e - h, `  // ---------- ${title}：见 ${modulePath} ----------`, `  const { ${returns.join(", ")} }${callLine}`);
}
const anchor = "import { createAiModule } from \"./ai/index.mjs\";\n";
const text = out.join("\n");
if (text.split(anchor).length !== 2) die("app.js import 锚点不唯一");
const relMod = relative("src", modulePath);
const appSrc = text.replace(anchor, () => anchor + "import { " + factory + " } from \"./" + relMod + "\";\n");

// ---- 写盘前校验 ----
const t1 = tmpdir() + "/mdex-section-module.mjs", t2 = tmpdir() + "/mdex-section-app.js";
fs.writeFileSync(t1, moduleSrc); fs.writeFileSync(t2, appSrc);
for (const [t, what] of [[t1, modulePath], [t2, "src/app.js"]]) {
  const r = spawnSync(process.execPath, ["--check", t], { encoding: "utf8" });
  if (r.status !== 0) die("生成的 " + what + " 语法校验失败，未写盘:\n" + (r.stderr || "").split("\n").slice(0, 6).join("\n"));
}
fs.mkdirSync(dirname(modulePath), { recursive: true });
fs.writeFileSync(modulePath, moduleSrc);
fs.writeFileSync(APP, appSrc);
console.log(`已写出 ${modulePath}（${body.split("\n").length} 行）；app.js ${L.length} → ${appSrc.split("\n").length} 行`);
