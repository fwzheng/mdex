// 大文档渲染的共享状态：窗口化渲染（render/windowed.mjs）、全文骨架（render/skeleton.mjs）、
// 同步滚动（sync/index.mjs）、预览虚拟化等模块共用的可变状态。
//
// 以前这是 11 个散落在 app.js 里的顶层 let，谁都能改、从哪里改了无从追溯（BUG-166 家族的温床之一）。
// 现在是一个对象：模块经 deps 的 getter 访问，写入点 grep `renderState.` 或 `deps.winStart =` 可逐一列出。
// 这是阶段 3（把同步滚动重写成显式状态机）的基础。

export function createRenderState() {
  return {
    previewDirty: false,
    srcBlockOffsets: [], // 每源码块在 editor.value 中的起始字符偏移（点击定位/滚动同步/左右对应）
    winStart: -1, winEnd: -1, // 大文档窗口化：当前渲染窗口 [winStart, winEnd)；-1=非窗口模式
    winRecenterRaf: 0,
    winRenderActive: 0, // 正在异步重渲窗口的计数器；>0 时冻结 syncAnchors（防用旧窗口偏移把预览定位错）
    cmGestureActive: false, // CM 按住手势进行中（BUG-165）：冻结 renderWindow recenter——用户按住编辑区时程序挪视口=敌对行为
    // 窗口化全文 spacer 骨架（Phase1 MVP）：让 >200KB 大文档预览滚动条覆盖全文、能连续滚到文末。
    // winSkel=全文块骨架[{off,end,raw,est,measured}]；winPrefix=累积前缀和（同 vprefix 语义）。
    // 全程 if(winSkel.length) 守卫；注释掉 buildWinSkelByLines 调用即退回"无 spacer 窗口化"。
    winSkel: [],
    winPrefix: [0],
    winSkelDocLen: -1, // 骨架对应文档长度，复用守卫（文档没变不重建）
    winLazyRaf: 0,
  };
}
