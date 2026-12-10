// SPDX-License-Identifier: Apache-2.0
//
// 统计
//
// 从 src/app.js 抽出的模块（改造路线 reports/06 阶段 1.5）。整段声明搬进工厂函数，对外用到的函数由工厂 return。
// 依赖全部显式列出，并一律经 x 惰性访问（不在创建时求值）：可变状态不会在创建时被固化，
// 也不依赖各段的抽取顺序。
import { $ } from "./dom.mjs";
import { t } from "../i18n/index.mjs";

export function createStats(deps) {
  function updateStats() {
    const v = deps.editor.value;
    const cn = (v.match(/[一-龥]/g) || []).length;
    const en = (v.replace(/[一-龥]/g, " ").match(/[A-Za-z0-9_]+/g) || []).length;
    // 底部状态栏：显示当前文件的绝对路径（草稿未存盘时退化为文件名 / 未命名）
    const at = deps.activeTab();
    const p = (at && (at.path || at.name)) || t("untitled");
    const sp = $("s-path"); if (sp) { sp.textContent = p; sp.title = p; }
    $("wc").textContent = (cn + en) + " " + t("wUnit");
  }
  function updateCursor() {
    const p = deps.editor.selectionStart;
    const before = deps.editor.value.slice(0, p);
    $("s-cursor").textContent = t("lnCol").replace("{l}", before.split("\n").length).replace("{c}", String(p - before.lastIndexOf("\n"))); // replace 的第二参数须是字符串（原先靠数字隐式转字符串，strict 类型化后暴露）
  }

  return { updateStats, updateCursor };
}
