// SPDX-License-Identifier: Apache-2.0
//
// 把根目录的【源码】同步到发布镜像目录 mdex-github/（https://github.com/fwzheng/mdex 的工作区）。
//
// 只拷贝/删除文件，【绝不执行任何会改动仓库状态的 git 命令】——镜像的 add / commit / push 由维护者自己决定。
// 同步完请人工检查 `git -C mdex-github status`，再自行提交。
//
// 用法：
//   node tools/sync-mirror.mjs            预演（dry-run）：只列出将发生的 新增 / 更新 / 删除，不写盘
//   node tools/sync-mirror.mjs --apply    执行同步
//   node tools/sync-mirror.mjs --apply --force   镜像工作区不干净时也执行（默认拒绝，避免与手工改动混在一起）
//
// 为什么需要脚本：手工 `cp` 漏文件出过事故（BUG-152：zip -u 增量漏掉 CM6 新增文件 → Windows 包运行即瘫痪）。
// 这里用显式白名单 + 逐文件内容比对，并在结束时打印"镜像里已不存在的旧文件"供删除。
//
// 不同步（刻意不公开或非源码）：CHANGELOG.md、bug_history.md、claude.md、reports/、CODE-REVIEW-*、example/（版权书稿）、
// test/、.claude/、temp/、node_modules/、dist/、src-tauri/target/、mdex-src.zip、MDeX_* 安装包、
// .github/（维护者决定 CI 配置不进镜像仓库，镜像的 .gitignore 也忽略它）。
// README*.md 与 BUILD-*.md 都在根目录维护、随同步进镜像（BUILD 文档曾因不在白名单而漏掉根目录的修正）。
import { readdirSync, statSync, existsSync, readFileSync, writeFileSync, unlinkSync, mkdirSync } from "node:fs";
import { join, dirname, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const MIRROR = join(ROOT, process.env.MDEX_MIRROR_DIR || "mdex-github");
const APPLY = process.argv.includes("--apply");
const FORCE = process.argv.includes("--force");

/** 单文件白名单（README ×N、BUILD-*.md 按文件名模式匹配） */
const FILES = [
  "app-shell.html", "package.json", "package-lock.json", "tsconfig.json", "tsconfig.strict.json", "LICENSE", "NOTICE",
  ...readdirSync(ROOT).filter((f) => /^(README(\.[A-Za-z-]+)?|BUILD(-[A-Za-z0-9_]+)*)\.md$/.test(f)),
];
/** 目录白名单：整目录递归同步（镜像里多出的文件会被删除，以便根目录删除的文件在镜像同步消失） */
const DIRS = ["src", "tools", "vendor", "src-tauri/src", "src-tauri/capabilities"];
/** src-tauri 下的单文件 */
const TAURI_FILES = ["src-tauri/Cargo.toml", "src-tauri/Cargo.lock", "src-tauri/build.rs", "src-tauri/tauri.conf.json"];
/** 目录内要跳过的文件名（临时诊断脚本等） */
const SKIP = (rel) => /(^|\/)_diag|^\.DS_Store$/.test(rel);

function walk(dir, base = "") {
  const out = [];
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const rel = base ? `${base}/${e.name}` : e.name;
    if (SKIP(rel)) continue;
    if (e.isDirectory()) out.push(...walk(join(dir, e.name), rel));
    else if (e.isFile()) out.push(rel);
  }
  return out;
}

if (!existsSync(join(MIRROR, ".git"))) { console.error(`✗ ${MIRROR} 不是 git 仓库工作区，中止`); process.exit(2); }
if (!FORCE) {
  const dirty = execFileSync("git", ["-C", MIRROR, "status", "--porcelain"], { encoding: "utf8" }).trim();
  if (dirty) {
    console.error("✗ 镜像工作区不干净（有未提交改动）。先人工处理，或确认无碍后加 --force：");
    console.error(dirty.split("\n").slice(0, 12).map((l) => "    " + l).join("\n"));
    process.exit(2);
  }
}

// 根目录侧的目标集合（相对路径 → 绝对路径）
const want = new Map();
for (const f of [...FILES, ...TAURI_FILES]) want.set(f, join(ROOT, f));
for (const d of DIRS) for (const rel of walk(join(ROOT, d), d)) want.set(rel, join(ROOT, rel));

// 镜像自己的 .gitignore 若忽略掉白名单里的路径，那个文件同步多少次都提交不上 GitHub（`.github/` 规则曾与白名单里的
// `.github/workflows` 冲突：ci.yml 同步了也提交不上，且 `git status` 里看不到）。
// check-ignore：有被忽略的路径时退出码 0 并逐行打印；一个都没有时退出码 1；其余退出码才是真出错。
let ignored = [];
try {
  ignored = execFileSync("git", ["-C", MIRROR, "check-ignore", "--", ...want.keys()], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] })
    .split("\n").filter(Boolean);
} catch (e) {
  if (e.status !== 1) throw e;
}

const added = [], updated = [], removed = [];
const sameBytes = (a, b) => existsSync(b) && readFileSync(a).equals(readFileSync(b));
for (const [rel, src] of [...want].sort()) {
  const dst = join(MIRROR, rel);
  if (!existsSync(dst)) added.push(rel);
  else if (!sameBytes(src, dst)) updated.push(rel);
}
// 镜像里多出的文件（仅限白名单目录内；单文件不在讨论范围）
for (const d of DIRS) {
  const mdir = join(MIRROR, d);
  if (!existsSync(mdir)) continue;
  for (const rel of walk(mdir, d)) if (!want.has(rel) && !SKIP(rel)) removed.push(rel);
}

console.log(`镜像：${MIRROR}   模式：${APPLY ? "执行" : "预演（不加 --apply 不写盘）"}\n`);
console.log(`源文件总数 ${want.size}`);
console.log(`  新增 ${added.length}`); for (const r of added) console.log(`    + ${r}`);
console.log(`  更新 ${updated.length}`); for (const r of updated) console.log(`    ~ ${r}`);
console.log(`  删除 ${removed.length}`); for (const r of removed) console.log(`    - ${r}`);

if (ignored.length) {
  console.log(`\n⚠ 镜像的 .gitignore 忽略了 ${ignored.length} 个白名单路径——同步了也不会被 git 提交，先改镜像的 .gitignore：`);
  for (const r of ignored) console.log(`    ! ${r}`);
}

if (!APPLY) { console.log("\n（预演结束。确认无误后：node tools/sync-mirror.mjs --apply）"); process.exit(0); }

for (const rel of [...added, ...updated]) {
  const dst = join(MIRROR, rel);
  mkdirSync(dirname(dst), { recursive: true });
  writeFileSync(dst, readFileSync(want.get(rel)));
}
for (const rel of removed) unlinkSync(join(MIRROR, rel));
console.log(`\n✓ 已同步：新增 ${added.length} · 更新 ${updated.length} · 删除 ${removed.length}`);
console.log("  镜像的 git 状态未做任何改动——请检查 `git -C mdex-github status` 后自行提交/推送。");
