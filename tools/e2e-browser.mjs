// SPDX-License-Identifier: Apache-2.0
// e2e 共用：按 BROWSER 环境变量选择并启动浏览器引擎。
//
// 约定：
//   BROWSER 未设 / chromium → 系统 Chrome（macOS 默认路径，可用 CHROME_PATH 覆盖；GitHub macOS runner 同路径）
//   BROWSER=webkit          → Playwright 自带 WebKit（与 WKWebView 同引擎）。chromium 复现不了的 WKWebView
//                             时序类 bug（scroll 事件延迟、posAtCoords 异常、反馈死锁等，见 BUG-148/150/162）
//                             必须用它才能暴露。
// 首次使用 WebKit：npx playwright-core install webkit
//
// defaultEngine：未设 BROWSER 时用哪个引擎。真实教材回归默认 webkit（它们本就是为 WKWebView 问题写的），
// 合成文档/无夹具回归默认 chromium（CI 的 macOS runner 自带 Chrome，免下载）。
import { chromium, webkit } from "playwright-core";

export const BROWSER = process.env.BROWSER || "chromium";

export async function launch({ defaultEngine = "chromium" } = {}) {
  const engine = process.env.BROWSER || defaultEngine;
  if (engine === "webkit") return webkit.launch({ headless: true });
  if (engine !== "chromium") throw new Error(`未知 BROWSER=${engine}（可选 chromium | webkit）`);
  return chromium.launch({
    headless: true,
    executablePath: process.env.CHROME_PATH || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  });
}

// 预览视口中心【实际显示】的源偏移（传给 page.evaluate）：elementFromPoint 命中最细单元（li / tr / 块），单元内按像素
// 比例插值。中心落在块间隙（标题 / 段落前后的 margin）返回 NaN；落在空白 spacer 上返回 -1；命中的是跨度过大的块
//（窗口化时最后一块的 data-src-end 会延伸很远，插值没有意义）也返回 NaN。
// 判定"跳回"要看内容而不是 scrollTop：窗口化换窗时同一内容在文档里的 Y 会变（骨架估高 ↔ 实测），应用会把换窗前
// 视口中心的内容放回视口中心，scrollTop 因此可能小幅回退，而用户看到的内容没有动。
export function pvCenterOff() {
  const pv = document.getElementById("preview"), pr = pv.getBoundingClientRect();
  const x = pr.left + pr.width / 2, y = pr.top + pv.clientHeight / 2;
  const unitAt = (yy) => { const el = document.elementFromPoint(x, yy); const u = el && el.closest("[data-src-offset]"); return u && pv.contains(u) ? u : null; };
  const unit = unitAt(y);
  if (!unit) { if (unitAt(y - 45) || unitAt(y + 45)) return NaN; return -1; }   // 间隙 vs 真空白
  const us = parseInt(unit.getAttribute("data-src-offset") || "", 10), ue = parseInt(unit.getAttribute("data-src-end") || "", 10);
  if (isNaN(us)) return -1;
  if (!(ue > us)) return us;
  const span = ue - us;
  if (span > 20000) return NaN;
  const ur = unit.getBoundingClientRect();
  const ratio = ur.height > 0 ? Math.max(0, Math.min(1, (y - ur.top) / ur.height)) : 0;
  return us + ratio * span;
}
