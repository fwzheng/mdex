// SPDX-License-Identifier: Apache-2.0
//
// CodeMirror vendor 补丁的唯一定义（被 build-codemirror.mjs 施加、build-html.mjs 与 test-pure.mjs 校验）。
//
// 背景（BUG-177）：这些补丁原先直接手改在 vendor/codemirror.js（压缩产物）里，从未进 git。2026-09-01 修 BUG-168
// 后重跑 `npm run build:cm`，纯 esbuild 输出把补丁覆盖掉，integrity.json 又同步刷新了哈希——供应链校验完全察觉不到，
// v2.4.1 发布件因此静默丢失全部补丁（BUG-162/164/166r/s 的修复随之回退）。
//
// 现在补丁是构建脚本的确定性后处理步骤：
//   - 施加时每个锚点必须在 esbuild 产物里【恰好命中一次】，否则构建失败（升级 CM/esbuild 后压缩用的单字母标识符
//     一变就会立刻报错，而不是悄悄丢补丁——届时需对照新版产物重新标定锚点）；
//   - 产物开头写入清单注释（BANNER），下游构建与单测据此断言补丁在位；
//   - `node tools/build-codemirror.mjs --check` 重放"esbuild + 补丁"并与入库文件逐字节比对，拒绝任何手工改动。
//
// 约束：补丁不得改变 CM 对外 API；只做最小必要的行为钳制。能用 app.js 公开 API 表达的逻辑不要放这里。

/** @type {{ id: string; why: string; find: string; replace: string; marker: string }[]} */
export const PATCHES = [
  {
    id: "watchdog-stamp",
    why: "BUG-166r/s：记录最近一次 mousemove 的时间戳，供 watchdog-stop 判断。CM 鼠标选区的 50ms 边缘自动滚动循环，在'拖动期间不再有事件'的场景下会一直滚下去。",
    find: "this.select(this.lastEvent=e)",
    replace: "this.lastEvent=e;this._lt=Date.now();this.select(this.lastEvent)",
    marker: "this._lt=Date.now()",
  },
  {
    id: "watchdog-stop",
    why: "BUG-166r/s：300ms 没有 mousemove 就停掉 50ms 自动滚动循环。",
    find: "}scroll(){let{x:e,y:t}=this.scrollSpeed",
    replace: "}scroll(){if(this._lt&&Date.now()-this._lt>300){this.setScrollSpeed(0,0);return}let{x:e,y:t}=this.scrollSpeed",
    marker: "this._lt&&Date.now()-this._lt>300",
  },
  {
    id: "focus-clamp-900",
    why: "BUG-164：CM 重新聚焦时会还原上次的 scrollTop 快照；深文档里这一下能把视口拉走几十万 px。只在差距 <900px 时才还原。",
    find: "(n.inputState.lastScrollTop||n.inputState.lastScrollLeft)&&(n.scrollDOM.scrollTop=n.inputState.lastScrollTop",
    replace: "(n.inputState.lastScrollTop||n.inputState.lastScrollLeft)&&Math.abs(n.inputState.lastScrollTop-n.scrollDOM.scrollTop)<900&&(n.scrollDOM.scrollTop=n.inputState.lastScrollTop",
    marker: "lastScrollTop-n.scrollDOM.scrollTop)<900&&",
  },
  {
    id: "comp-clamp-1600",
    why: "BUG-162：CM 在布局变化后做滚动位置补偿，高度树未收敛时会一次性跳动极大的距离。限定补偿量 |O|<1600 且近 2.5s 内有滚轮/触摸才生效。",
    find: "if((O>1||O<-1)&&!(v.ios&&this.inputState.lastIOSMomentumScroll>Date.now()-100)&&(i==this.scrollDOM||this.hasFocus||Math.max(this.inputState.lastWheelEvent,this.inputState.lastTouchTime)>Date.now()-100)){",
    replace: "if((O>1||O<-1)&&Math.abs(O)<1600&&!(v.ios&&this.inputState.lastIOSMomentumScroll>Date.now()-100)&&Math.max(this.inputState.lastWheelEvent,this.inputState.lastTouchTime)>Date.now()-2500){",
    marker: "Math.abs(O)<1600&&",
  },
];

/** 产物开头的补丁清单注释（下游据此识别"这份 vendor 带补丁"）。 */
export const BANNER = `/*! MDeX vendor patches (tools/cm-patches.mjs): ${PATCHES.map((p) => p.id).join(" ")} */\n`;

/** 把补丁施加到纯 esbuild 产物上；任一锚点命中次数 ≠ 1 即抛错。 */
export function applyCmPatches(code) {
  let out = code;
  for (const p of PATCHES) {
    const n = out.split(p.find).length - 1;
    if (n !== 1) throw new Error(`补丁 ${p.id} 的锚点命中 ${n} 次（应恰好 1 次）——CM/esbuild 版本变化后需重新标定锚点，见 tools/cm-patches.mjs`);
    out = out.replace(p.find, () => p.replace);
  }
  return BANNER + out;
}

/** 校验一份 vendor/codemirror.js 内容是否完整带补丁；返回缺失项描述（空数组 = 全部在位）。 */
export function verifyCmPatches(code) {
  const missing = [];
  if (!code.startsWith(BANNER)) missing.push("清单注释缺失");
  for (const p of PATCHES) {
    const n = code.split(p.marker).length - 1;
    if (n !== 1) missing.push(`${p.id}（标记命中 ${n} 次）`);
  }
  return missing;
}
