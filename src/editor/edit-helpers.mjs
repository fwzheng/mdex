// SPDX-License-Identifier: Apache-2.0
//
// 编辑辅助
//
// 从 src/app.js 抽出的模块（改造路线 reports/06 阶段 1.5）。整段声明搬进工厂函数，对外用到的函数由工厂 return。
// 依赖全部显式列出，并一律经 x 惰性访问（不在创建时求值）：可变状态不会在创建时被固化，
// 也不依赖各段的抽取顺序。
import { $ } from "../ui/dom.mjs";
import { t } from "../i18n/index.mjs";

export function createEditHelpers(deps) {
  function wrapSelection(before, after, ph) {
    const prev = { v: deps.editor.value, s: deps.editor.selectionStart, e: deps.editor.selectionEnd };
    const s = deps.editor.selectionStart, e = deps.editor.selectionEnd;
    const raw = deps.editor.value.slice(s, e);
    // 把选区首尾空白移到标记外：Markdown 行内标记(* ` ~)须紧贴文字，否则 * 文本 * 形式斜体/加粗失效。
    const rest = raw.replace(/^\s+/, "");        // 去首部空白
    const lead = raw.slice(0, raw.length - rest.length);
    const core = rest.replace(/\s+$/, "");        // 再去尾部空白 = 文本核心
    const trail = rest.slice(core.length);
    const inner = core || ph;                     // 空选区 / 纯空白 → 占位文本
    deps.editor.value = deps.editor.value.slice(0, s) + lead + before + inner + (after || "") + trail + deps.editor.value.slice(e);
    const cs = s + lead.length + before.length;   // 选区核心（标记之内）
    deps.editor.setSelectionRange(cs, cs + inner.length);
    deps.commitUndo(prev);
    deps.editor.focus(); deps.scheduleRender();
  }
  function linePrefix(prefix) {
    const prev = { v: deps.editor.value, s: deps.editor.selectionStart, e: deps.editor.selectionEnd };
    const s = deps.editor.selectionStart, v = deps.editor.value;
    const ls = v.lastIndexOf("\n", s - 1) + 1;
    deps.editor.value = v.slice(0, ls) + prefix + v.slice(ls);
    deps.editor.setSelectionRange(s + prefix.length, s + prefix.length);
    deps.commitUndo(prev);
    deps.editor.focus(); deps.scheduleRender();
  }
  function insertBlock(text, f, t) {
    const prev = { v: deps.editor.value, s: deps.editor.selectionStart, e: deps.editor.selectionEnd };
    const s = deps.editor.selectionStart, v = deps.editor.value;
    const nl = s > 0 && v[s - 1] !== "\n" ? "\n" : "";
    deps.editor.value = v.slice(0, s) + nl + text + v.slice(s);
    const base = s + nl.length;
    deps.editor.setSelectionRange(base + (f || 0), base + (t || 0));
    deps.commitUndo(prev);
    deps.editor.focus(); deps.scheduleRender();
  }

  const MD = {
    bold:   () => wrapSelection("**", "**", "加粗文本"),
    italic: () => wrapSelection("*", "*", "斜体文本"),
    strike: () => wrapSelection("~~", "~~", "删除线"),
    code:   () => wrapSelection("`", "`", "code"),
    h1:     () => linePrefix("# "),
    h2:     () => linePrefix("## "),
    h3:     () => linePrefix("### "),
    quote:  () => linePrefix("> "),
    ul:     () => linePrefix("- "),
    ol:     () => linePrefix("1. "),
    task:   () => linePrefix("- [ ] "),
    link:   () => wrapSelection("[", "](https://)", "链接文字"),
    image:  () => deps.pickImage(),
    table:  () => insertBlock("\n| 列1 | 列2 | 列3 |\n| --- | --- | --- |\n| A | B | C |\n| D | E | F |\n", 0, 0),
    formula:() => insertBlock("\n$$\nE = mc^2\n$$\n", 5, 5),
    hr:     () => insertBlock("\n---\n", 0, 0),
  };
  document.querySelectorAll("[data-md]").forEach((b) =>
    b.addEventListener("click", () => MD[/** @type {HTMLElement} */(b).dataset.md] && MD[/** @type {HTMLElement} */(b).dataset.md]()));

  return { wrapSelection, MD };
}
