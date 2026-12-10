// SPDX-License-Identifier: Apache-2.0
// 日志与诊断面回归（src/log.js → window.MDEX_LOG / window.__mdex）。无夹具，CI 可跑。
//
// 这个测试守两件事：
//   1. 可观测性本身可用——全局兜底能抓到未捕获异常与未处理的 rejection，环形缓冲有界，标签开关生效，sink 能收到 error；
//   2. 【启动零错误】——应用启动完成后错误缓冲必须为空。以前没有这道断言，启动期的静默异常无从发现。
import { launch } from './e2e-browser.mjs';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const browser = await launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
await page.goto('file://' + join(ROOT, 'dist/index.html'));
await page.waitForSelector('.cm-editor');
await page.waitForTimeout(900);   // 等 init() 的延后渲染跑完（rAF render + 400ms 后的 katex render）

let fail = 0;
const check = (ok, label, extra) => { console.log(`  ${ok ? '✓' : '✗'} ${label}${!ok && extra !== undefined ? '  ← ' + JSON.stringify(extra) : ''}`); if (!ok) fail++; };

// 1) 诊断面存在
const has = await page.evaluate(() => ({ mdex: !!window.__mdex, log: !!window.MDEX_LOG }));
check(has.mdex && has.log, 'window.__mdex / window.MDEX_LOG 存在', has);

// 2) 启动零错误（未捕获异常 / 未处理 rejection）
const bootErrors = await page.evaluate(() => window.__mdex.errors().map((e) => e.msg));
check(bootErrors.length === 0, '启动后错误缓冲为空', bootErrors);
// 启动期被 swallow() 吞掉的异常（浏览器降级模式下预期有一些：没有 Tauri 桥等）。只打印供人工看，不做断言——
// 这正是过去"看不见"的那一类；某个调用点在这里持续出现就值得查。
console.log('  ℹ 启动期被吞异常（按调用点）:', JSON.stringify(await page.evaluate(() => window.__mdex.swallowed())));
const boot = await page.evaluate(() => window.MDEX_LOG.entries().filter((e) => e.tag === 'app' && /^boot/.test(e.msg)));
check(boot.length === 1, '有一条 boot 日志', boot.map((e) => e.msg));

// 3) 未捕获异常 → 进缓冲（带堆栈）+ 用户提示（去重）
await page.evaluate(() => setTimeout(() => { throw new Error('mdex-diag-probe-throw'); }, 0));
await page.waitForTimeout(150);
const afterThrow = await page.evaluate(() => ({
  errs: window.__mdex.errors(),
  toast: (document.getElementById('toast') || {}).textContent || '',
  toastShown: !(document.getElementById('toast') || {}).hidden,
}));
const rec = afterThrow.errs.find((e) => e.msg.includes('mdex-diag-probe-throw'));
check(!!rec, '未捕获异常被记录', afterThrow.errs.map((e) => e.msg));
check(!!rec && typeof rec.stack === 'string' && rec.stack.includes('Error: mdex-diag-probe-throw'), '记录带堆栈', rec && rec.stack && rec.stack.slice(0, 80));
check(/内部错误/.test(afterThrow.toast), '用户看到"内部错误"提示（i18n internalError）', afterThrow.toast);

// 4) 未处理 rejection → 进缓冲
await page.evaluate(() => { Promise.reject(new Error('mdex-diag-probe-reject')); });
await page.waitForTimeout(150);
const rej = await page.evaluate(() => window.__mdex.errors().some((e) => e.msg.includes('unhandledrejection') && e.msg.includes('mdex-diag-probe-reject')));
check(rej, '未处理的 rejection 被记录');

// 5) 标签开关：关闭时既不记录也不求值；打开后记录
const tagRes = await page.evaluate(() => {
  let evaluated = 0;
  const lazy = () => { evaluated++; return 'lazy-msg'; };
  window.MDEX_LOG.tag('probe').debug(lazy);
  const offCount = window.MDEX_LOG.entries().filter((e) => e.tag === 'probe').length;
  const evaluatedAfterOff = evaluated;          // 必须在打开标签之前取
  window.__mdex.debug.enable('probe');
  window.MDEX_LOG.tag('probe').debug(lazy, { n: 1, s: 'x', o: { a: 1 } });
  window.MDEX_LOG.tag('probe').debug(lazy);
  const on = window.MDEX_LOG.entries().filter((e) => e.tag === 'probe');
  window.__mdex.debug.disable('probe');
  return { offCount, evaluatedAfterOff, onCount: on.length, sample: on[0] && on[0].msg, list: window.__mdex.debug.list() };
});
check(tagRes.offCount === 0, '标签关闭：debug 不记录');
check(tagRes.evaluatedAfterOff === 0, '标签关闭：惰性消息函数不被求值（热路径零开销）', tagRes);
check(tagRes.onCount === 2 && /lazy-msg/.test(tagRes.sample || ''), '标签打开：debug 记录，data 被压成元数据', tagRes);
check(tagRes.list.length === 0, 'disable 后标签清单为空', tagRes.list);

// 6) sink：error 级条目会交给后端落盘入口
const sink = await page.evaluate(async () => {
  let got = null;
  window.MDEX_LOG.setSink((lines) => { got = lines; });
  window.MDEX_LOG.flush();
  return { n: (got || []).length, allError: (got || []).every((l) => l.level === 'error' && typeof l.msg === 'string'), hasProbe: (got || []).some((l) => l.msg.includes('mdex-diag-probe-throw')) };
});
check(sink.n >= 2 && sink.allError && sink.hasProbe, `sink 只收到 error 级条目（${sink.n} 条，含探针）`, sink);

// 8) dump 可读
const dump = await page.evaluate(() => window.__mdex.dumpLog());
check(/^# MDeX log/.test(dump) && dump.includes('mdex-diag-probe-throw'), 'dumpLog() 文本可读且含探针');

// 7) 环形缓冲有界（放在最后：灌缓冲会挤掉前面的 error 条目）
const ring = await page.evaluate(() => { for (let i = 0; i < 2500; i++) window.MDEX_LOG.tag('flood').warn('w' + i); const es = window.MDEX_LOG.entries(); return { len: es.length, last: es[es.length - 1].msg, dropped: /dropped=(\d+)/.exec(window.__mdex.dumpLog())[1] }; });
check(ring.len <= 2000 && ring.last === 'w2499', `环形缓冲有界（${ring.len} ≤ 2000，保留最新）`, ring);
check(Number(ring.dropped) > 0, '溢出条数被计数', ring);

// 界面语言切换：语言状态 / t() / RTL / 提示文案 必须联动（状态在 src/i18n/index.mjs，编排 applyLang 留在 app.js）
{
  const res = await page.evaluate(async (waitMs) => {
    const w = () => new Promise((r) => setTimeout(r, waitMs));
    const out = {};
    window.__mdex.test.setLang('en'); await w(); out.en = { lang: document.documentElement.lang, dir: document.documentElement.dir, save: document.querySelector('[data-i18n-title="save"]').title };
    // 未捕获错误 → 提示文案应是英文。先清掉 logger 的提示限频状态（"同一错误只提示一次、5 秒内最多一次"），
    // 否则第 3 步刚弹过的提示会把这次拦掉；_state 是 logger 的内部字段，只有测试会去动它。
    window.MDEX_LOG._state.lastToastAt = 0; window.MDEX_LOG._state.toastSeen.clear();
    setTimeout(() => { throw new Error('mdex-diag-probe-lang'); }, 0); await w();
    const toastEl = document.getElementById('toast');
    out.enToast = toastEl.textContent; out.enToastShown = toastEl.classList.contains('show');
    window.__mdex.test.setLang('ar'); await w(); out.ar = { lang: document.documentElement.lang, dir: document.documentElement.dir };
    window.__mdex.test.setLang('xx-not-a-lang'); await w(); out.fallback = { lang: document.documentElement.lang, dir: document.documentElement.dir };
    window.__mdex.test.setLang('zh'); await w(); out.zh = { lang: document.documentElement.lang, dir: document.documentElement.dir };
    return out;
  }, 160);
  check(res.en.lang === 'en' && res.en.dir === 'ltr' && res.en.save === 'Save', '切到 en：界面文案变英文、方向 ltr', res.en);
  check(res.enToastShown && /^Internal error/.test(res.enToast) && /probe-lang/.test(res.enToast), '切到 en 后的提示文案是英文（t() 与 toast 联动）', { shown: res.enToastShown, text: res.enToast });
  check(res.ar.lang === 'ar' && res.ar.dir === 'rtl', '切到 ar：<html dir="rtl">', res.ar);
  check(res.fallback.lang === 'zh' && res.fallback.dir === 'ltr', '未知语言回落 zh', res.fallback);
  check(res.zh.lang === 'zh' && res.zh.dir === 'ltr', '切回 zh', res.zh);
}

console.log(fail === 0 ? '✅ 通过：诊断面可用，启动零错误' : `❌ 失败 ${fail}`);
await browser.close();
process.exit(fail === 0 ? 0 : 1);
