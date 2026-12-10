// SPDX-License-Identifier: Apache-2.0
// 撤销栈的字节预算封顶（C4）。
//
// 从 src/app.js 抽出的纯逻辑模块（改造路线 reports/06 阶段 1.2）。约定：本文件【不依赖 DOM、不依赖 app.js 的状态、
// 不读全局】，只通过参数进出——所以 tools/test-pure.mjs 可以直接 import 它做单元测试，不必再从源码里『抠函数』。
// 需要 DOM / i18n / 当前标签的调用方留在 app.js。函数上方的注释是随代码一起搬过来的历史决策记录，请保留。

// 按总字节预算封顶（C4）：仅按条数 500 限不住大文档——5MB 文档 × 数百步全量快照可吃掉 GB 级内存致 OOM。
// 超预算则丢最旧（FIFO），保证内存有界；条数上限 500 仍作硬上限保留。
export const UNDO_BYTE_BUDGET = 48 * 1024 * 1024;

/** @param {{ v?: string }[]} stack */
export function trimUndoBytes(stack) {
  let bytes = 0;
  for (const e of stack) bytes += (e.v ? e.v.length : 0);
  while (stack.length > 1 && bytes > UNDO_BYTE_BUDGET) {
    const dropped = stack.shift();
    if (!dropped) break; // 不会发生（上一行已保证 length > 1）；strict 检查要求处理
    bytes -= (dropped.v ? dropped.v.length : 0);
  }
}
