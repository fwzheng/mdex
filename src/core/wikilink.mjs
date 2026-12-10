// SPDX-License-Identifier: Apache-2.0
// [[wikilink]] 的源码扫描与跨文件解析（不碰 DOM；渲染留在 app.js，因为要用到 i18n 与当前标签）。
//
// 从 src/app.js 抽出的纯逻辑模块（改造路线 reports/06 阶段 1.2）。约定：本文件【不依赖 DOM、不依赖 app.js 的状态、
// 不读全局】，只通过参数进出——所以 tools/test-pure.mjs 可以直接 import 它做单元测试，不必再从源码里『抠函数』。
// 需要 DOM / i18n / 当前标签的调用方留在 app.js。函数上方的注释是随代码一起搬过来的历史决策记录，请保留。

// 在 src（已保护代码/公式/引用为占位符）中把 wikilink 替换为 ​WIKI i​ 占位符，收集 wikiList。
// 前置语境 (^|[^!\\\[]) 排斥 ![[嵌入]]、转义 \[[ 与三连 [[[（语境字符原样保留）；
// (?!\() 排斥 [[x]](url) markdown 链接写法。
// heading 型（[[#标题]]）与 page 型（[[页面]]）互斥：判别联合，调用方按 w.heading 收窄后另一字段即确定为 string。
/** @typedef {{ heading: string, page: null, alias: string | null } | { heading: null, page: string, alias: string | null }} WikiLink */

/**
 * @param {string} src
 * @returns {{ src: string, wikiList: WikiLink[] }}
 */
export function scanWikilinks(src) {
  /** @type {WikiLink[]} */ const wikiList = [];
  /** @param {number} i */
  const PH = (i) => "​WIKI" + i + "​";
  const re = /(^|[^!\\\[])\[\[([^\[\]\n|]+)(?:\|([^\[\]\n]*))?\]\](?!\()/g;
  src = src.replace(re, (m, pre, target, alias) => {
    target = target.trim();
    if (!target || target === "#") return m; // 空目标不处理
    const i = wikiList.length;
    wikiList.push(target.startsWith("#")
      ? { heading: target.slice(1).trim(), page: null, alias: alias || null }
      : { heading: null, page: target, alias: alias || null });
    return pre + PH(i);
  });
  return { src, wikiList };
}

// 在源码 text 里找标题行的起始偏移：精确 → trim 相等(大小写不敏感) → 子串，逐级回退；找不到 -1。
// marked 12 不给 <h*> 生成 id，跳转不能走 DOM 锚点，须回源码偏移定位（同 findCiteOccurrences 思路）。
/** @param {string} text @param {string} heading @returns {number} */
export function findHeadingOffset(text, heading) {
  if (!heading) return -1;
  const esc = heading.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  let m = new RegExp("^(#{1,6})\\s+" + esc + "\\s*$", "m").exec(text);
  if (m) return m.index;
  m = new RegExp("^(#{1,6})\\s+" + esc + "\\s*$", "im").exec(text); // 大小写不敏感重试
  if (m) return m.index;
  const h = heading.trim().toLowerCase();
  const lines = text.split("\n");
  let off = 0;
  for (const line of lines) {
    const hm = /^(#{1,6})\s+(.*?)\s*$/.exec(line);
    if (hm && hm[2].trim().toLowerCase() === h) return off;
    off += line.length + 1;
  }
  off = 0;
  for (const line of lines) { // 最后回退：标题文本子串匹配（标题被改写但含关键词）
    const hm = /^(#{1,6})\s+(.*?)\s*$/.exec(line);
    if (hm && hm[2].toLowerCase().includes(h)) return off;
    off += line.length + 1;
  }
  return -1;
}

// 跨文件 [[页面]] 解析：返回 vault 内目标文件相对路径（posix），找不到 null。纯函数（可测）。
// files: 索引里的文件相对路径数组；curRel: 当前文档相对路径（""=vault 外/草稿）。
/**
 * @param {string[] | null | undefined} files
 * @param {string} target
 * @param {string} [curRel]
 * @returns {string | null}
 */
export function resolveWikiPage(files, target, curRel) {
  if (!files || !files.length || !target) return null;
  const norm = target.replace(/\.md$/i, "");
  /** @param {string} p */
  const dirOfRel = (p) => { const i = p.lastIndexOf("/"); return i < 0 ? "" : p.slice(0, i); };
  /** @param {string} p */
  const baseOf = (p) => { const b = p.slice(p.lastIndexOf("/") + 1).replace(/\.(md|markdown)$/i, ""); return b; };
  const curDir = curRel ? dirOfRel(curRel) : "";
  const cand = files.filter((f) => baseOf(f).toLowerCase() === norm.toLowerCase());
  if (!cand.length) return null;
  // ① 同目录优先
  const same = cand.filter((f) => dirOfRel(f) === curDir);
  if (same.length) return same[0];
  // ② 唯一 basename → 直接用；多个 → 路径最短（最浅层优先，Obsidian 反惯例但可预期）
  if (cand.length === 1) return cand[0];
  return cand.slice().sort((a, b) => a.length - b.length)[0];
}
