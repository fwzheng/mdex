// 轻提示：单条、1800ms 自动消失、后到覆盖先到。无其它状态。
// 从 src/app.js 抽出（改造路线 reports/06 阶段 1.3）；元素 #toast 的标记与样式在 app-shell.html。
let toastTimer = 0;

export function toast(msg) {
  const el = document.getElementById("toast");
  el.textContent = msg;
  el.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove("show"), 1800);
}
