// SPDX-License-Identifier: Apache-2.0
//
// 跨平台编译检查（BUG-198）：把【只在 Windows / Linux 上编译的代码】在开发机上也编译一遍。
//
// 背景：开发与打包都在 macOS 上做，cargo check / test 只编译 macOS 的编译单元——
// #[cfg(any(target_os = "windows", target_os = "linux"))] 门控的代码根本不进编译器，里面缺导入、类型不对，
// 本机全绿也发现不了（v3.0.0 的 lib.rs 里 PathBuf 没导入：拆文件时那个"在 macOS 上没用到"的 use 被当成
// 未使用导入清掉了，Windows / Linux 从源码包编译直接报 E0433）。本机又装不出 Windows / Linux 的完整构建
// 环境（Tauri 在 Linux 上要 webkit2gtk，在 Windows 上要 MSVC），所以用"等价替换"：
//
//   1. 把 src-tauri 复制到临时目录（不带 target/），frontendDist 与 bundle.resources 用软链指回仓库；
//   2. 改写副本里的平台门控，让编译单元等于"Windows / Linux 会编译的那一份"：
//        windows / linux 专属的块 → 打开；macos / ios / android 专属的块 → 关掉；
//      只在这两个平台启用的依赖节（[target.'cfg(…)'.dependencies]）→ 改成恒真（只为让名字可解析）；
//   3. 对副本跑 cargo check --lib。
//
// 门控是按 cfg 表达式【求值】改写的，不是写死的字符串替换：出现本脚本不认识的谓词（unix、target_arch、
// feature…）或新的写法（cfg_attr 里带平台条件）时会明确报错、要求先在本脚本里登记处理方式，而不是悄悄漏检。
// 不改仓库里的任何文件；构建产物放 src-tauri/target/xcheck/（被 .gitignore 忽略），第一次跑要先把依赖
// check 一遍（一两分钟），之后只重查本项目这一个 crate。
//
// 局限：依赖库本身能否在 Windows / Linux 上编译不归这里管（那是上游的事）；表达式里的 cfg!(…) 分支仍然
// 只检查宿主平台的那一支（出现时会提示）。Windows / Linux 安装包仍要在对应系统上实际编译一次才算数。
//
// 运行：node tools/check-xplatform.mjs [-- <转给 cargo check 的参数，如 --config 'http.proxy=""'>]
//      （npm run check:xplatform）
// 退出码：通过 0；有编译错误 / 出现未登记的门控写法 / 前置条件不满足 1。
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const TAURI_DIR = join(ROOT, "src-tauri");
const SCRATCH = join(tmpdir(), "mdex-xcheck");
const SCRATCH_TAURI = join(SCRATCH, "src-tauri");
const TARGET_DIR = join(TAURI_DIR, "target", "xcheck");
// 本脚本没有自己的选项：`--` 之后的参数（或直接跟在后面的参数）原样转给 cargo check，如 --offline、--config 'http.proxy=""'
const CARGO_ARGS = process.argv.slice(Math.max(2, process.argv.indexOf("--") + 1));

// ---- cfg 表达式求值：伪目标 = "Windows 与 Linux 的并集"（本项目里这两个平台的门控集合相同） ----
// 这两个桌面平台上为真的 target_os / 为假的（苹果系）。其它取值（freebsd…）与其它谓词一律视为"不认识"。
const OS_TRUE = new Set(["windows", "linux"]);
const OS_FALSE = new Set(["macos", "ios", "android"]);
const PLATFORM_PREDICATES = new Set(["target_os", "windows"]);
export class Unknown extends Error {}

function predicate(name, value) {
  if (name === "target_os") {
    if (OS_TRUE.has(value)) return true;
    if (OS_FALSE.has(value)) return false;
    throw new Unknown(`target_os = "${value}"`);
  }
  if (name === "windows") return true;               // 已弃用的旧写法，等价于 target_os = "windows"
  if (name === "test") return false;                 // 本检查跑的是 cargo check --lib（非测试构建）
  if (name === "debug_assertions") return true;      // dev profile
  throw new Unknown(`谓词 ${name}${value !== null ? ` = "${value}"` : ""}`);
}

/** 求 cfg 表达式的值。返回 { value, predicates: 用到的谓词 }；不认识的谓词 / 语法抛 Unknown。（导出仅为 npm test 里测它） */
export function evalCfg(expr) {
  let i = 0;
  const ws = () => { while (i < expr.length && /\s/.test(expr[i])) i++; };
  const starts = (kw) => { ws(); return expr.startsWith(kw, i); };
  const expect = (ch) => { ws(); if (expr[i] !== ch) throw new Unknown(`语法（期望 "${ch}"）：${expr.trim()}`); i++; };
  const predicates = [];
  const list = () => { const vs = [parse()]; ws(); while (expr[i] === ",") { i++; vs.push(parse()); ws(); } return vs; };
  function parse() {
    if (starts("not(")) { i += 4; const v = parse(); expect(")"); return !v; }
    if (starts("all(")) { i += 4; const vs = list(); expect(")"); return vs.every(Boolean); }
    if (starts("any(")) { i += 4; const vs = list(); expect(")"); return vs.some(Boolean); }
    ws();
    const m = /^([A-Za-z_][A-Za-z0-9_]*)/.exec(expr.slice(i));
    if (!m) throw new Unknown(`无法解析：${expr.trim().slice(0, 40)}`);
    i += m[1].length;
    ws();
    let value = null;
    if (expr[i] === "=") {
      i++; ws();
      const q = /^"([^"]*)"/.exec(expr.slice(i));
      if (!q) throw new Unknown(`取值格式：${expr.trim().slice(0, 40)}`);
      i += q[0].length; value = q[1];
    }
    predicates.push(m[1]);
    return predicate(m[1], value);
  }
  const value = parse();
  ws();
  if (i !== expr.length) throw new Unknown(`多余内容：${expr.slice(i).trim().slice(0, 40)}`);
  return { value, predicates };
}

/** 从 open 位置（指向 "(" 之后一个字符）起找到配对的右括号下标，不处理嵌套字符串里的括号以外的语法 */
function matchParen(s, contentStart) {
  let depth = 1;
  for (let j = contentStart; j < s.length; j++) {
    if (s[j] === '"') { j++; while (j < s.length && s[j] !== '"') j++; continue; }   // 跳过字符串字面量
    if (s[j] === "(") depth++;
    else if (s[j] === ")") { depth--; if (depth === 0) return j; }
  }
  return -1;
}

const problems = [];
const notices = [];
const stats = { on: 0, off: 0, depSections: 0, files: 0 };

/** 改写一个 Rust 源文件里的 #[cfg(...)]；返回是否改动。只处理平台门控（含 target_os / windows），其余原样保留。 */
function rewriteRust(text, rel) {
  let out = "", pos = 0, changed = false;
  for (;;) {
    const at = text.indexOf("#[cfg", pos);
    if (at < 0) { out += text.slice(pos); break; }
    const isAttr = text.startsWith("#[cfg_attr(", at);
    const isPlain = text.startsWith("#[cfg(", at);
    if (!isAttr && !isPlain) { out += text.slice(pos, at + 6); pos = at + 6; continue; }
    const open = text.indexOf("(", at);
    const close = matchParen(text, open + 1);
    const where = `${rel}:${text.slice(0, at).split("\n").length}`;
    if (close < 0 || text[close + 1] !== "]") { problems.push(`${where}: #[cfg( 没有配对的右括号 / 方括号`); out += text.slice(pos); break; }
    const end = close + 2;                            // 整个属性是 #[cfg(…)]：右括号之后还有 ]
    const whole = text.slice(at, end);
    if (isAttr) {
      // cfg_attr(条件, 属性…)：只看第一个参数（条件）
      let d = 0, k = open + 1;
      for (; k < close; k++) { const c = text[k]; if (c === '"') { k++; while (k < close && text[k] !== '"') k++; } else if (c === "(") d++; else if (c === ")") d--; else if (c === "," && d === 0) break; }
      const cond = text.slice(open + 1, k);
      try {
        const r = evalCfg(cond);
        if (r.predicates.some((p) => PLATFORM_PREDICATES.has(p))) problems.push(`${where}: cfg_attr 里带平台条件（${cond.trim()}），本脚本不会改写它——请把平台判断改成 #[cfg(...)] 门控，或在本脚本里登记处理方式`);
      } catch (e) { if (e instanceof Unknown && /target_os|windows/.test(cond)) problems.push(`${where}: cfg_attr 的条件 ${cond.trim()}（${e.message}）——本脚本不会改写它，请改成 #[cfg(...)] 门控或在此登记`); }
      out += text.slice(pos, end); pos = end; continue;
    }
    const expr = text.slice(open + 1, close);
    let r;
    try { r = evalCfg(expr); } catch (e) { if (e instanceof Unknown) { problems.push(`${where}: ${expr.trim()} —— ${e.message}。先确认这段代码在 Windows / Linux 上该怎么编译，再在本脚本的 predicate() 里登记这个谓词`); out += text.slice(pos, end); pos = end; continue; } throw e; }
    if (!r.predicates.some((p) => PLATFORM_PREDICATES.has(p))) { out += text.slice(pos, end); pos = end; continue; }   // 不是平台门控（如 #[cfg(test)]）：原样保留
    const forced = r.value ? "#[cfg(all())]" : "#[cfg(any())]";
    out += text.slice(pos, at) + forced; pos = end; changed = true;
    r.value ? stats.on++ : stats.off++;
    notices.length < 40 && notices.push(`  ${r.value ? "打开" : "关掉"} ${where}  ${whole}`);
  }
  return changed ? out : text;
}

/** 改写 Cargo.toml 里按平台启用的依赖节：[target.'cfg(…)'.dependencies] → 按求值结果改成恒真 / 恒假 */
function rewriteToml(text, rel) {
  return text.split("\n").map((line) => {
    const m = /^\[target\.'([^']+)'\.(\w[\w-]*)\]\s*$/.exec(line);
    if (!m) return line;
    // Cargo 的写法是 cfg(<表达式>)；按三元组写的依赖节（如 'x86_64-pc-windows-msvc'）不认识 → 报错
    const inner = /^cfg\((.*)\)$/.exec(m[1].trim());
    let r;
    try {
      if (!inner) throw new Unknown(`按三元组启用的依赖节 ${m[1].trim()}`);
      r = evalCfg(inner[1]);
    } catch (e) {
      if (!(e instanceof Unknown)) throw e;
      problems.push(`${rel}: [target.'${m[1]}'.${m[2]}] —— ${e.message}。请在本脚本的 predicate() 里登记这个谓词`);
      return line;
    }
    stats.depSections++;
    notices.length < 40 && notices.push(`  依赖节 [target.'${m[1]}'.${m[2]}] → ${r.value ? "恒真（Windows / Linux 上启用）" : "恒假（这两个平台上不启用）"}`);
    return `[target.'cfg(${r.value ? "all()" : "any()"})'.${m[2]}]`;
  }).join("\n");
}

function walkRs(dir, base = "") {
  const out = [];
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const rel = base ? `${base}/${e.name}` : e.name;
    if (e.isDirectory()) out.push(...walkRs(join(dir, e.name), rel));
    else if (e.name.endsWith(".rs")) out.push(rel);
  }
  return out;
}

// ---- 主流程（只有直接运行本脚本时才执行；被 import 时只拿到上面的求值器） ----
function main() {
// ---- 前置条件 ----
if (!existsSync(join(ROOT, "dist", "index.html"))) {
  console.error("✗ 找不到 dist/index.html（前端产物会在编译期被嵌入）。先运行：npm run build:html");
  process.exit(1);
}
const conf = JSON.parse(readFileSync(join(TAURI_DIR, "tauri.conf.json"), "utf8"));

// ---- 1. 复制 ----
rmSync(SCRATCH, { recursive: true, force: true });
cpSync(TAURI_DIR, SCRATCH_TAURI, {
  recursive: true,
  filter: (s) => s !== join(TAURI_DIR, "target") && !s.startsWith(join(TAURI_DIR, "target") + "/") && !s.endsWith(".DS_Store"),
});
/** 把配置里引用的仓库文件（frontendDist、bundle.resources 的键）用软链接进副本的上层目录 */
function linkConfigured(relPath, what) {
  if (/[*?[\]]/.test(relPath)) { notices.push(`  （${what} ${relPath} 带通配符，没有接软链——若编译期报资源缺失，在这里补上对应文件）`); return; }
  const from = resolve(TAURI_DIR, relPath), to = resolve(SCRATCH_TAURI, relPath);
  if (!existsSync(from)) { problems.push(`tauri.conf.json 的 ${what} 指向 ${relPath}，仓库里没有这个路径`); return; }
  mkdirSync(dirname(to), { recursive: true });
  symlinkSync(from, to);
}
linkConfigured(conf.build.frontendDist, "build.frontendDist");
const resources = conf.bundle && conf.bundle.resources;
for (const key of Array.isArray(resources) ? resources : Object.keys(resources || {})) linkConfigured(key, "bundle.resources");

// ---- 2. 改写门控 ----
const cargoToml = join(SCRATCH_TAURI, "Cargo.toml");
const newToml = rewriteToml(readFileSync(cargoToml, "utf8"), "Cargo.toml");
if (newToml !== readFileSync(cargoToml, "utf8")) writeFileSync(cargoToml, newToml);
const rsFiles = ["build.rs", ...walkRs(join(SCRATCH_TAURI, "src")).map((f) => `src/${f}`)].filter((f) => existsSync(join(SCRATCH_TAURI, f)));
for (const rel of rsFiles) {
  const p = join(SCRATCH_TAURI, rel);
  const before = readFileSync(p, "utf8");
  const after = rewriteRust(before, rel);
  if (after !== before) { writeFileSync(p, after); stats.files++; }
  // 表达式里的 cfg!(…)：本检查覆盖不到另一支
  for (const m of before.matchAll(/cfg!\(([^)]*)\)/g)) if (/target_os|windows/.test(m[1])) notices.push(`  （提示）${rel} 表达式里的 cfg!(${m[1].trim()})：只有宿主平台这一支被类型检查`);
}

if (problems.length) {
  console.error(`✗ 有 ${problems.length} 处平台门控写法本脚本不认识，检查没有运行（宁可报错，不可漏检）：`);
  for (const p of problems) console.error(`    ${p}`);
  console.error(`  副本保留在 ${SCRATCH}`);
  process.exit(1);
}

// ---- 3. cargo check ----
console.log(`跨平台编译检查：按“Windows / Linux 会编译的那一份”检查 src-tauri（门控改写 ${stats.on} 处打开、${stats.off} 处关掉、${stats.depSections} 个依赖节，涉及 ${stats.files} 个文件）`);
for (const n of notices) console.log(n);
const t0 = Date.now();
const run = spawnSync("cargo", ["check", "--lib", "--locked", ...CARGO_ARGS], {
  cwd: SCRATCH_TAURI, encoding: "utf8", maxBuffer: 256 * 1024 * 1024,
  env: { ...process.env, CARGO_TARGET_DIR: TARGET_DIR },
});
const out = `${run.stdout || ""}${run.stderr || ""}`;
const lines = out.split("\n");
const firstDiag = lines.findIndex((l) => /^(error|warning)(\[|:)/.test(l));
const errors = lines.filter((l) => /^error(\[|:)/.test(l)).length;
const warnings = lines.filter((l) => /^warning(\[|:)/.test(l)).length;
if (run.status !== 0 || errors) {
  console.error(`✗ Windows / Linux 的编译单元有 ${errors} 个错误（cargo check 退出码 ${run.status}）：`);
  console.error(lines.slice(Math.max(0, firstDiag)).filter((l) => !/^\s*Checking |^\s*Compiling |^\s*Downloading |^\s*Downloaded /.test(l)).join("\n").trim());
  if (run.error) console.error(String(run.error.message));
  console.error(`  副本保留在 ${SCRATCH}（可在那里直接 cargo check 复现）`);
  process.exit(1);
}
console.log(lines.filter((l) => /^\s*Finished /.test(l)).join("\n"));
if (warnings) console.log(lines.slice(Math.max(0, firstDiag)).filter((l) => !/^\s*Checking |^\s*Compiling /.test(l)).join("\n").trim());
console.log(`✓ 通过：Windows / Linux 会编译的这份代码没有编译错误（${warnings} 个警告，${((Date.now() - t0) / 1000).toFixed(0)} 秒）`);
rmSync(SCRATCH, { recursive: true, force: true });
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
