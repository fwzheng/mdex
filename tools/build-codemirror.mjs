// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 <fw@spinss.cn>
//
// 把 CodeMirror 6 + Lezer markdown 等多包经 esbuild 打成单 IIFE → vendor/codemirror.js，
// 入口 src/cm-entry.js 内已赋 window.CM = {...}，故无需 globalName。
//
// vendor/codemirror.js 提交进库；tools/build-html.mjs 只内联、不需要 esbuild。
// 仅升级 CM 版本（或 cm-entry.js 增删 API）时跑 `npm run build:cm` 重生成并提交。
//
// 产物 = esbuild 输出 + tools/cm-patches.mjs 里声明的补丁（BUG-177：补丁曾因重跑本脚本被静默覆盖）。
//   npm run build:cm                  重新生成并写入 vendor/codemirror.js（含补丁），刷新 integrity.json 哈希
//   node tools/build-codemirror.mjs --check   只重放不写盘，逐字节比对入库文件；不一致即失败（CI 用）
//
// 思路仿 tools/fetch-vendor.mjs 的 ESM→IIFE（bibtex），但用 esbuild 做多包合并/摇树/压缩（更干净）。
import { build } from "esbuild";
import { writeFile, readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { PATCHES, applyCmPatches } from "./cm-patches.mjs";

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, "..");
const ENTRY = join(ROOT, "src", "cm-entry.js");
const OUT = join(ROOT, "vendor", "codemirror.js");
const INTEGRITY = join(ROOT, "vendor", "integrity.json");
const CHECK = process.argv.includes("--check");

const result = await build({
  entryPoints: [ENTRY],
  bundle: true,
  format: "iife",          // 包成 (function(){...})(); 入口内 window.CM=... 暴露全局
  target: "es2017",        // 与其它 vendor / fetch-vendor 的 bibtex 一致
  minify: true,
  legalComments: "none",
  sourcemap: false,
  write: false,
  logLevel: "warning",
});

const plain = result.outputFiles[0].text;
const code = applyCmPatches(plain);   // 锚点命中数不对会直接抛错中止
const kb = (Buffer.byteLength(code, "utf8") / 1024).toFixed(1);

if (CHECK) {
  const committed = await readFile(OUT, "utf8").catch(() => "");
  if (committed !== code) {
    console.error("✗ vendor/codemirror.js 与「esbuild 输出 + 声明补丁」不一致：");
    console.error("    文件被手工改动，或重跑了 build:cm 以外的方式覆盖。请运行 `npm run build:cm` 重新生成并提交；");
    console.error("    新补丁必须声明在 tools/cm-patches.mjs，不得手改 vendor/codemirror.js。");
    process.exit(1);
  }
  console.log(`✓ vendor/codemirror.js 可复现：esbuild 输出 + ${PATCHES.length} 个补丁，逐字节一致 (${kb} KB)`);
  process.exit(0);
}

await writeFile(OUT, code, "utf8");
console.log(`✓ vendor/codemirror.js (${kb} KB, minified IIFE, global window.CM)`);
console.log(`  已施加补丁：${PATCHES.map((p) => p.id).join(", ")}`);

// 刷新 vendor/integrity.json 里的 SHA-256 锁（与 fetch-vendor.mjs 一致的供应链校验）
try {
  const raw = await readFile(INTEGRITY, "utf8");
  const lock = JSON.parse(raw);
  lock["codemirror.js"] = createHash("sha256").update(code, "utf8").digest("hex");
  await writeFile(INTEGRITY, JSON.stringify(lock, null, 2) + "\n", "utf8");
  console.log("✓ vendor/integrity.json 已更新 codemirror.js 哈希");
} catch (e) {
  console.warn("  ⚠ 未能更新 integrity.json（不影响 build:html，仅供应链校验）:", e.message);
}
