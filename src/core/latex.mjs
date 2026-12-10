// SPDX-License-Identifier: Apache-2.0
// Markdown → LaTeX 的行内转换与转义（BUG-075/037 家族：数学段不转义、行间公式块级识别）。
//
// 从 src/app.js 抽出的纯逻辑模块（改造路线 reports/06 阶段 1.2）。约定：本文件【不依赖 DOM、不依赖 app.js 的状态、
// 不读全局】，只通过参数进出——所以 tools/test-pure.mjs 可以直接 import 它做单元测试，不必再从源码里『抠函数』。
// 需要 DOM / i18n / 当前标签的调用方留在 app.js。函数上方的注释是随代码一起搬过来的历史决策记录，请保留。

// 解析 [@...] 内部：返回 { keys:[...], locator:"" }
// 例：[@smith2020] → {keys:["smith2020"]}
//     [@a; @b] → {keys:["a","b"]}
//     [@a; @b, p. 12] → {keys:["a","b"], locator:"p. 12"}
//     [-@a]（抑制作者，numeric 下同 [n]）→ {keys:["a"]}
/** @param {string} inner @returns {{ keys: string[], locator: string }} */
export function parseCiteInner(inner) {
  const segs = inner.split(";").map((s) => s.trim()).filter((s) => s.length);
  let locator = "";
  /** @type {string[]} */ const keys = [];
  segs.forEach((seg, i) => {
    let k = seg, loc = "";
    if (i === segs.length - 1 && k.includes(",")) {
      const c = k.indexOf(",");
      loc = k.slice(c + 1).trim();
      k = k.slice(0, c).trim();
    }
    k = k.replace(/^[-]?@?/, "").trim(); // 去掉前导 - 与 @
    if (k) keys.push(k);
    if (loc) locator = loc;
  });
  return { keys, locator };
}

// 行级转换，保留 $...$ / $$...$$ 数学原样（已是合法 LaTeX）。
// 仅转义非数学文本的 LaTeX 特殊字符；不处理 _ 斜体（下划线会被转义，避免与 LaTeX 下标歧义）。
/** @type {Record<string, string>} */
export const TEX_ESC_MAP = {
  "\\": "\\textbackslash{}", "%": "\\%", "&": "\\&", "$": "\\$", "#": "\\#",
  "_": "\\_", "{": "\\{", "}": "\\}", "~": "\\textasciitilde{}", "^": "\\textasciicircum{}",
};

/** @param {string} s @returns {string} */
export const texEsc = (s) => s.replace(/([\\%&$#_{}~^])/g, (m) => TEX_ESC_MAP[m]);

// 颜色值 → xcolor 颜色说明符：#RGB/#RRGGBB/#RRGGBBAA → [HTML]{...}；rgb()/rgba() → [RGB]{...}；命名色原样
/** @param {string} c @returns {string} */
export function texColor(c) {
  c = String(c).trim().replace(/;+$/, "");
  let m;
  if ((m = /^#([0-9a-fA-F]{6})$/.exec(c))) return "[HTML]{" + m[1].toUpperCase() + "}";
  if ((m = /^#([0-9a-fA-F]{3})$/.exec(c))) {
    const h = m[1]; return "[HTML]{" + (h[0] + h[0] + h[1] + h[1] + h[2] + h[2]).toUpperCase() + "}";
  }
  if ((m = /^#([0-9a-fA-F]{8})$/.exec(c))) return "[HTML]{" + m[1].slice(0, 6).toUpperCase() + "}";
  if ((m = /^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)/i.exec(c))) {
    return "[RGB]{" + Math.round(+m[1]) + "," + Math.round(+m[2]) + "," + Math.round(+m[3]) + "}";
  }
  return "{" + c.replace(/\s+/g, "") + "}"; // 命名色（red/blue…），需 xcolor（dvipsnames）等；返回 {name} 以拼成 \textcolor{name}{}
}

// 转义文本，但保留数学段（$$…$$ / \[…\] / $…$ / \(…\)）原样
/** @param {string} s @returns {string} */
export function texEscText(s) {
  const re = /(\$\$[\s\S]+?\$\$|\\\[[\s\S]+?\\\]|\$[^\n$]+?\$|\\\([\s\S]+?\\\))/g;
  let out = "", last = 0, m;
  while ((m = re.exec(s))) {
    out += texEsc(s.slice(last, m.index));
    out += m[0]; // 数学原样
    last = m.index + m[0].length;
  }
  out += texEsc(s.slice(last));
  return out;
}

// 行内 Markdown → LaTeX（先抽数学/行内代码/删除线占位，再转义，再套加粗/斜体/链接/图片）
// 删除线 ~~ 必须先占位：~ 是 LaTeX 特殊字符，转义后 ~~ 不再成对，正则无法匹配。
/** @param {string} s @param {number} [depth] @returns {string} */
export function texInline(s, depth) {
  if (depth === undefined) depth = 0; // 嵌套颜色 span 的递归深度（防病态嵌套爆栈）
  if (s == null) return "";
  /** @type {string[]} */ const math = [];
  s = s.replace(/(\$\$[\s\S]+?\$\$|\\\[[\s\S]+?\\\]|\$[^\n$]+?\$|\\\([\s\S]+?\\\))/g,
    (m) => " M" + (math.push(m) - 1) + " ");
  /** @type {string[]} */ const codes = [];
  s = s.replace(/`([^`\n]+)`/g, (m, a) => {
    codes.push("\\texttt{" + texEsc(a) + "}");
    return " C" + (codes.length - 1) + " ";
  });
  /** @type {string[]} */ const strikes = [];
  s = s.replace(/~~([\s\S]+?)~~/g, (m, a) => {
    strikes.push("\\sout{" + texEscText(a) + "}");
    return " S" + (strikes.length - 1) + " ";
  });
  // 引用占位：[@key] / [@k1; @k2] / [-@key] → \cite{k1,k2}；\cite{} 类原样保留
  // （texEsc 会破坏 \ 与 {}，故先占位、最后还原，同 math/code/strike 思路）
  /** @type {string[]} */ const cites = [];
  s = s.replace(/\\cite[a-zA-Z]*\s*\{([^}]*)\}/g, (m) => {
    cites.push(m); return " X" + (cites.length - 1) + " ";
  });
  s = s.replace(/\[\s*@([^\]]*)\]/g, (m, inner) => {
    const { keys } = parseCiteInner(inner);
    if (!keys.length) return m;
    cites.push("\\cite{" + keys.join(",") + "}");
    return " X" + (cites.length - 1) + " ";
  });
  // wikilink 占位：[[#标题]]/[[页面]] → 纯文本（别名优先；1a 无 \ref label，同 cites 占位思路）
  // 语境排斥与 scanWikilinks 一致（!\[\[ 嵌入、\[\\[ 转义、[[x]](url) 链接）。
  // heading 型去掉前导 #（# 经 texEsc 会变 \#，标题文本里不该有）。
  /** @type {string[]} */ const wikis = [];
  s = s.replace(/(^|[^!\\\[])\[\[([^\[\]\n|]+)(?:\|([^\[\]\n]*))?\]\](?!\()/g, (m, pre, target, alias) => {
    target = target.trim();
    if (!target || target === "#") return m;
    if (target.startsWith("#")) target = target.slice(1).trim();
    if (!target) return m;
    wikis.push(texEscText(alias || target));
    return pre + " W" + (wikis.length - 1) + " ";
  });
  // 颜色 span：<span style="color: …">…</span> → \textcolor{…}{…}（需 xcolor）。须在 texEsc 前占位：
  // body 内的 \ _ 等需经 texEsc，且 span 的 <> 虽不被 texEsc 转义但会以 HTML 字面量残留在 .tex。
  /** @type {string[]} */ const colors = [];
  s = s.replace(/<span\s+[^>]*style\s*=\s*"[^"]*?\bcolor:\s*([^;"]+)[^"]*"[^>]*>([\s\S]*?)<\/span>/gi,
    (_m, c, body) => {
      // 深度上限 32：超过则不再下钻（回退为转义文本），防病态深嵌套 color span 爆栈（P3）
      colors.push("\\textcolor" + texColor(c) + "{" + (depth < 32 ? texInline(body, depth + 1) : texEscText(body)) + "}");
      return " K" + (colors.length - 1) + " ";
    });
  s = texEsc(s);
  s = s.replace(/!\[([^\]]*)\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g,
    (_m, _alt, url) => "\n\\includegraphics[width=0.8\\linewidth]{" + url + "}\n");
  s = s.replace(/\[([^\]]+)\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g,
    (_m, txt, url) => "\\href{" + url + "}{" + txt + "}");
  s = s.replace(/\*\*([\s\S]+?)\*\*/g, "\\textbf{$1}");
  s = s.replace(/\*([^\n*]+?)\*/g, "\\textit{$1}");
  s = s.replace(/ S(\d+) /g, (_m, n) => strikes[+n]);
  s = s.replace(/ C(\d+) /g, (_m, n) => codes[+n]);
  s = s.replace(/ M(\d+) /g, (_m, n) => math[+n]);
  s = s.replace(/ X(\d+) /g, (_m, n) => cites[+n]);
  s = s.replace(/ W(\d+) /g, (_m, n) => wikis[+n]);
  s = s.replace(/ K(\d+) /g, (_m, n) => colors[+n]);
  return s;
}

// 检测源文本里的非拉丁字符集，决定导言区需补哪些多语言包（使 PDF 能显示这些字符）
/** @param {string} src @returns {Set<string>} */
export function detectTexLangs(src) {
  const L = new Set();
  if (/[ᄀ-ᇿ⺀-⻿　-〿぀-ヿㇰ-ㇿ㐀-䶿一-鿿ꥠ-꥿가-힯豈-﫿＀-￯]/.test(src)) L.add("cjk");
  if (/[؀-ۿݐ-ݿﭐ-﷿ﹰ-﻿]/.test(src)) L.add("arabic");
  if (/[֐-׿יִ-ﭏ]/.test(src)) L.add("hebrew");
  if (/[Ѐ-ӿ]/.test(src)) L.add("cyrillic");
  if (/[Ͱ-Ͽἀ-῿]/.test(src)) L.add("greek");
  if (/[ऀ-ॿ]/.test(src)) L.add("devanagari");
  if (/[฀-๿]/.test(src)) L.add("thai");
  return L;
}
