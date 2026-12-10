// 日志与诊断面（纯浏览器 JS，零依赖）。build-html.mjs 在 i18n/help/app 之前内联，挂 window.MDEX_LOG / window.__mdex。
//
// 目标（改造路线 reports/06 阶段 0）：以前出了问题看不见——70 多处 catch(_){}、没有全局兜底、Tauri 里 console 不转发到终端。
// 现在：
//   · 全部日志先进【有界环形缓冲】（默认 2000 条，永不无限增长），随时可导出：window.__mdex.dumpLog()
//   · window.onerror / unhandledrejection 兜底：未捕获异常进缓冲（error 级）+ 可选 toast（去重、限频）
//   · error 级立即、其余按需 转给后端落盘（由 app.js 注册 sink → invoke("write_log")），用户反馈问题时可附带
//   · 按标签的调试开关：window.__mdex.debug.enable("sync")；也可用 localStorage["md-debug"]="sync,ipc" 预先打开
//
// 约束：
//   · 本文件任何路径都不得抛错（日志系统不能成为新的故障源），不得访问 DOM 布局（滚动热路径里会调用）
//   · 不记录文档内容、API key、完整本地路径——只记元数据（字节数、偏移量、窗口标签、provider/model）
//   · 关闭状态下热路径只剩一个布尔判断；debug 消息支持传函数，只有真要记录时才求值

(function () {
  "use strict";
  const LEVELS = { debug: 10, info: 20, warn: 30, error: 40 };
  const MAX_ENTRIES = 2000;
  const MAX_STR = 300;      // 单个字符串字段最长保留
  const MAX_STACK = 800;    // 错误堆栈最长保留

  /** @type {{ t: number, l: "debug" | "info" | "warn" | "error", tag: string, msg: string, stack?: string }[]} */
  const ring = [];
  const state = {
    level: "info",                 // 全局最低记录级别（debug 需显式打开）
    tags: new Set(),               // 已打开的调试标签（这些标签的 debug 消息会被记录）
    sink: null,                    // (lines: object[]) => void，由 app.js 注册（转后端落盘）
    onToast: null,                 // (text: string) => void，由 app.js 注册
    toastSeen: new Set(),          // 本次会话已 toast 过的错误文本（同一错误只提示一次）
    lastToastAt: 0,
    sinkTimer: 0,
    dropped: 0,                    // 环形缓冲溢出丢弃条数
  };

  const clip = (s, n) => { const str = String(s); return str.length > n ? str.slice(0, n) + "…" : str; };
  const now = () => (typeof performance !== "undefined" && performance.now ? performance.now() : Date.now());

  // 启动前预置的调试标签：localStorage["md-debug"]="sync,ipc"（测试/排障用；任何异常都吞掉）
  try {
    const pre = typeof localStorage !== "undefined" ? localStorage.getItem("md-debug") : "";
    if (pre) for (const t of pre.split(",")) if (t.trim()) state.tags.add(t.trim());
  } catch (_) { /* 无法访问 localStorage：忽略 */ }

  /** @param {"debug" | "info" | "warn" | "error"} level  @param {any} [err] */
  function record(level, tag, msg, err) {
    const entry = { t: Math.round(now() * 10) / 10, l: level, tag: tag, msg: msg };
    if (err) {
      const stack = err && err.stack;
      if (typeof stack === "string" && stack) entry.stack = clip(stack, MAX_STACK);
    }
    if (ring.length >= MAX_ENTRIES) { ring.shift(); state.dropped++; }
    ring.push(entry);
    if (LEVELS[level] >= LEVELS.error) scheduleSink();
    // 浏览器控制台仍然写一份（开发时直接看；Tauri 里 console 不转发终端，所以另有 sink）
    try {
      const c = typeof console !== "undefined" ? console : null;
      if (c && c[level === "debug" ? "debug" : level]) c[level === "debug" ? "debug" : level]("[mdex:" + tag + "] " + msg);
    } catch (_) { /* 控制台不可用：忽略 */ }
  }

  function scheduleSink() {
    if (!state.sink || state.sinkTimer) return;
    state.sinkTimer = setTimeout(() => { state.sinkTimer = 0; flush(); }, 800);
  }

  /** 把 error 级条目交给 sink（后端落盘）。sink 自身的异常只吞不抛。 */
  function flush() {
    const sink = state.sink;
    if (!sink) return [];
    const lines = ring.filter((e) => LEVELS[e.l] >= LEVELS.error).map((e) => ({ t: e.t, level: e.l, tag: e.tag, msg: e.msg }));
    try { Promise.resolve(sink(lines)).catch(() => { }); } catch (_) { /* sink 故障不影响主流程 */ }
    return lines;
  }

  /** 把任意值压成可记录的元数据：只保留基本类型，对象取一层字段，全部截长。 */
  function meta(v) {
    if (v == null) return v;
    const t = typeof v;
    if (t === "number" || t === "boolean") return v;
    if (t === "string") return clip(v, MAX_STR);
    if (t === "function") return "[fn]";
    if (Array.isArray(v)) return clip(v.map((x) => (typeof x === "object" && x ? "[obj]" : x)).join(","), MAX_STR);
    const o = {};
    let n = 0;
    for (const k in v) {
      if (n++ >= 12) { o["…"] = "…"; break; }
      const x = v[k];
      o[k] = x !== null && typeof x === "object" ? (Array.isArray(x) ? "[arr " + x.length + "]" : "[obj]") : typeof x === "string" ? clip(x, 80) : x;
    }
    return o;
  }

  function makeLogger(tag) {
    const fmt = (ev, data) => (typeof ev === "function" ? ev() : ev) + (data === undefined ? "" : " " + JSON.stringify(meta(data)));
    return {
      debug(ev, data) { if (state.tags.has(tag)) record("debug", tag, fmt(ev, data)); },
      info(ev, data) { if (LEVELS.info >= LEVELS[state.level]) record("info", tag, fmt(ev, data)); },
      warn(ev, data) { record("warn", tag, fmt(ev, data)); },
      error(ev, err, data) { record("error", tag, fmt(ev, data) + (err && err.message ? " :: " + clip(err.message, MAX_STR) : ""), err); },
    };
  }

  // ---- 全局兜底 ----
  const BENIGN = [/ResizeObserver loop/];   // 已知无害的浏览器内部告警：记录但不打扰用户
  function report(kind, message, err) {
    record("error", "uncaught", kind + ": " + clip(message, MAX_STR), err);
    if (!state.onToast || BENIGN.some((re) => re.test(message))) return;
    const key = clip(message, 120);
    const t = now();
    // 同一错误只提示一次；全局 5 秒内最多一次（lastToastAt=0 表示"还没提示过"，不能拿它参与限频——
    // 否则页面启动的头 5 秒里 now-0<5000 恒成立，第一条错误提示永远出不来）。
    if (state.toastSeen.has(key) || (state.lastToastAt && t - state.lastToastAt < 5000)) return;
    state.toastSeen.add(key);
    state.lastToastAt = t;
    try { state.onToast(key); } catch (_) { /* toast 故障不影响主流程 */ }
  }
  function install() {
    if (typeof window === "undefined") return;
    window.addEventListener("error", (e) => {
      const msg = e && e.message ? e.message : "script error";
      const where = e && e.filename ? " @" + clip(String(e.filename).replace(/^.*\//, ""), 60) + ":" + (e.lineno || 0) + ":" + (e.colno || 0) : "";
      report("error", msg + where, e && e.error);
    });
    window.addEventListener("unhandledrejection", (e) => {
      const r = e && e.reason;
      const msg = r && r.message ? r.message : typeof r === "string" ? r : Object.prototype.toString.call(r);
      report("unhandledrejection", msg, r && r.stack ? r : null);
    });
  }
  install();

  const fmtLine = (e) => {
    const s = String(Math.round(e.t)).padStart(8, " ") + "ms " + e.l.padEnd(5) + " [" + e.tag + "] " + e.msg;
    return e.stack ? s + "\n" + e.stack : s;
  };

  const LOG = {
    tag: makeLogger,
    record,
    meta,
    /** 注册后端落盘入口（app.js：lines => invoke("write_log", { lines })）。 */
    setSink(fn) { state.sink = typeof fn === "function" ? fn : null; scheduleSink(); },
    /** 注册"未捕获错误"的用户提示（app.js 接 toast；已去重限频）。 */
    setOnErrorToast(fn) { state.onToast = typeof fn === "function" ? fn : null; },
    setLevel(l) { if (LEVELS[l]) state.level = l; },
    entries() { return ring.slice(); },
    /** 导出为文本（粘贴进 issue / 日志文件）。 */
    dump() {
      const head = "# MDeX log  entries=" + ring.length + (state.dropped ? " dropped=" + state.dropped : "") + " tags=[" + [...state.tags].join(",") + "]\n";
      return head + ring.map(fmtLine).join("\n");
    },
    flush,
    _state: state,
  };

  if (typeof window !== "undefined") {
    window.MDEX_LOG = LOG;
    // 统一调试/测试面（原有的 window.__cm / __aiSelTest / __sb* 钩子保持不动，回归测试在用）
    window.__mdex = {
      log: LOG,
      debug: {
        enable(...tags) { for (const t of tags) state.tags.add(t); },
        disable(...tags) { for (const t of tags) state.tags.delete(t); },
        list() { return [...state.tags]; },
      },
      dumpLog() { return LOG.dump(); },
      errors() { return LOG.entries().filter((e) => LEVELS[e.l] >= LEVELS.error); },
      clearLog() { ring.length = 0; state.dropped = 0; },
      isTagOn(tag) { return state.tags.has(tag); },
    };
  }
})();
