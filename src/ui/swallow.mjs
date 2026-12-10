// "有意吞掉"的异常的统一出口（改造路线阶段 0）。以前这些地方写的是 catch (_) {} / .catch(() => {})：多数是有意的
// 降级（浏览器无 Tauri、可选 API 缺失），但其中任何一个真的出错都无从得知——BUG-118（capabilities 漏配 setSize 被
// 拒绝、被吞掉，表现为"没报错但不工作"）就是这么来的。现在统一经此函数：按调用点计数（__mdex.swallowed() 随时可查，
// 不需要开调试开关），打开 "swallow" 标签时再记详情与堆栈。返回 fallback 供需要回退值的写法使用。自身绝不抛错。
const swallowLog = MDEX_LOG.tag("swallow");
/** @type {Map<string, number>} */
const swallowedCounts = new Map();
/**
 * @template T
 * @param {string} where 调用点标签
 * @param {unknown} err
 * @param {T} [fallback]
 * @returns {T}
 */
export function swallow(where, err, fallback) {
  try {
    swallowedCounts.set(where, (swallowedCounts.get(where) || 0) + 1);
    const e = /** @type {any} */ (err); // 错误对象形态不一（Error / string / 任意值），这里只读 message / stack
    swallowLog.debug(() => where + " :: " + (e && e.message ? e.message : String(e)) + (e && e.stack ? "\n" + String(e.stack).slice(0, 600) : ""));
  } catch (_) { /* 日志系统自身的问题不能再抛出去 */ }
  // 不传 fallback 时实际返回 undefined；声明成 T 是为了带 fallback 的调用点拿到干净的类型（不传的调用点都不用返回值）
  return /** @type {T} */ (fallback);
}

/** 被吞异常的按调用点计数（降序）。app.js 把它挂到 window.__mdex.swallowed。 */
export function swallowedReport() {
  return Object.fromEntries([...swallowedCounts].sort((a, b) => b[1] - a[1]));
}
