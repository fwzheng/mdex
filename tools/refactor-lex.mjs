// 把 JavaScript 源文本按词法切成片段（供 tools/refactor-extract-section.mjs 与 npm test 的字符串护栏使用）。
//
// 把源文本按词法切成片段：code / line-comment / block-comment / string / template-text / template-expr / regex。
// 模板串里 ${…} 内部单独标成 template-expr（按代码处理）。正则字面量按"前一个有效 token 是运算符 / 括号 / return 等"判定。
export function lex(src) {
  const out = [];
  const n = src.length;
  let i = 0;
  let prevSig = "";
  let codeStart = 0;
  const push = (kind, start, end) => {
    if (end <= start) return;
    out.push({ kind, start, end });
    if (kind === "code") {
      const toks = src.slice(start, end).match(/[\w$]+|\S/g);
      if (toks) prevSig = toks[toks.length - 1];
    }
  };
  const flushCode = (upto) => push("code", codeStart, upto);
  const isRegexPrev = (t) => t === "" || /^[([{,;=:?!&|+\-*%~^<>]$|^(=>|return|typeof|instanceof|in|of|new|delete|void|do|else|case)$/.test(t);
  while (i < n) {
    const c = src[i], c2 = src[i + 1];
    if (c === "/" && c2 === "/") {
      flushCode(i); const s = i;
      while (i < n && src[i] !== "\n") i++;
      push("line-comment", s, i); codeStart = i; continue;
    }
    if (c === "/" && c2 === "*") {
      flushCode(i); const s = i; i += 2;
      while (i < n && !(src[i] === "*" && src[i + 1] === "/")) i++;
      i = Math.min(n, i + 2);
      push("block-comment", s, i); codeStart = i; continue;
    }
    if (c === '"' || c === "'") {
      flushCode(i); const s = i; i++;
      while (i < n && src[i] !== c) { if (src[i] === "\\") i++; i++; }
      i++;
      push("string", s, i); codeStart = i; continue;
    }
    if (c === "`") {
      flushCode(i); const s = i; i++;
      let textStart = i;
      while (i < n && src[i] !== "`") {
        if (src[i] === "\\") { i += 2; continue; }
        if (src[i] === "$" && src[i + 1] === "{") {
          push("template-text", textStart, i);
          i += 2;
          let depth = 1;
          const inner = i;
          while (i < n && depth > 0) {
            if (src[i] === "{") depth++;
            else if (src[i] === "}") depth--;
            else if (src[i] === "'" || src[i] === '"' || src[i] === "`") { const q = src[i]; i++; while (i < n && src[i] !== q) { if (src[i] === "\\") i++; i++; } }
            i++;
          }
          push("template-expr", inner, i - 1);
          textStart = i;
          continue;
        }
        i++;
      }
      i++;
      push("template-text", textStart, Math.min(i - 1, n));
      codeStart = i; continue;
    }
    if (c === "/" && c2 !== "/" && c2 !== "*") {
      // 判断 / 是正则还是除法时，必须用【当前这段代码】的最后一个 token：prevSig 只在非代码片段结束时更新，
      // 在一长段代码内部是过时值（曾因此把 `(a || 600) / x` 的除法当成正则开头）。
      const toks = src.slice(codeStart, i).match(/[\w$]+|\S/g);
      const last = toks ? toks[toks.length - 1] : "";
      if (isRegexPrev(last)) {
      flushCode(i); const s = i; i++;
      let inCls = false;
      while (i < n) {
        const r = src[i];
        if (r === "\\") { i += 2; continue; }
        if (r === "[") inCls = true;
        else if (r === "]") inCls = false;
        else if (r === "/" && !inCls) break;
        else if (r === "\n") break;
        i++;
      }
      i++;
      while (i < n && /[a-z]/i.test(src[i])) i++;
      push("regex", s, i); codeStart = i; prevSig = "x"; continue;
      }
    }
    i++;
  }
  flushCode(n);
  return out;
}
