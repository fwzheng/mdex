// SPDX-License-Identifier: Apache-2.0
//
// 另存为 PDF（离线：预览 DOM → html2canvas-pro → jsPDF 多页）
//
// 从 src/app.js 抽出的模块（改造路线 reports/06 阶段 1.5）。整段声明搬进工厂函数，对外用到的函数由工厂 return。
// 依赖全部显式列出，并一律经 x 惰性访问（不在创建时求值）：可变状态不会在创建时被固化，
// 也不依赖各段的抽取顺序。
import { swallow } from "../ui/swallow.mjs";
import { toast } from "../ui/toast.mjs";
import { t } from "../i18n/index.mjs";

export function createPdfExport(deps) {
  // 旧实现用 window.print()：在 Tauri WKWebView 中会弹出填满页面的打印预览且无回退，
  // 用户被困住只能强退。改为直接生成 PDF 字节落盘，与「另存为」合并。
  // 性能要点：只对整篇内容做【一次】html2canvas 截图，再用块边界把这张长图切进各 A4 页。
  // 旧的「每页一次 html2canvas」会随页数线性变慢（17 页要 9 秒），因为每次调用都要
  // 重新克隆整份文档、解析全部样式与公式 DOM。单次截图 + 切片后，耗时基本与页数无关。
  // 仍按块边界分页，公式/标题/代码块/表格行等不被切断。
  function uint8ToBase64(bytes) {
    let bin = "";
    const chunk = 0x8000;
    for (let i = 0; i < bytes.length; i += chunk) {
      bin += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
    }
    return btoa(bin);
  }
  // 采集「安全分页断点」= 顶层块顶部坐标；列表/表格/引用再下钻一层取子项顶部。
  // 这样分页线只落在块间空白，不会切断任何块（公式块、代码块、表格行、li 等保持整体）。
  // 必须在 inner 未做 transform 时调用（坐标基于布局，与 transform 无关）。
  // 矢量 PDF：用浏览器原生打印引擎。临时把完整内容挂回预览（虚拟化时只挂了可见块），
  // 加 printing 类（@media print 仅显示预览），调 window.print()，在系统打印对话框
  // 选「存储为 PDF」即得矢量 PDF（文字/公式任意放大清晰）。afterprint 后恢复渲染。
  // 矢量 PDF：把完整内容挂回预览（虚拟化时只挂可见块），调 Tauri 的 print_webview
  // 触发系统打印对话框（macOS WKWebView 的 window.print() 是 no-op，必须走 Tauri 的打印）。
  // 在对话框选「存储为 PDF」即得矢量 PDF。打印后不立即恢复虚拟化——下次编辑会自动重渲。
  async function exportPdfVector() {
    await deps.render(true); // 强制构建完整 HTML（含仅编辑模式）；await 等 mermaid 预渲染完成
    deps.vClear();
    deps.preview.innerHTML = deps.lastFullHtml || deps.preview.innerHTML;
    deps.wrapDisplayMath(deps.preview);
    // lastFullHtml 快照里 <img> 仍是原始相对路径（resolveImages 只改 preview DOM、不回写字符串），
    // 而上方 preview.innerHTML = lastFullHtml 又把 DOM 重置回相对路径 → @media print 仅渲染 #preview，
    // 相对路径图按 base URL 解析不到 → 矢量 PDF 里图变问号(broken)。打印前复用 resolveImagesForExport
    // 把图片 resolve 成 data URL 并等加载完成（BUG-078/BUG-079 家族：凡取用 lastFullHtml 的导出/打印
    // 路径都必须先 resolve 相对路径图，否则图变问号）。
    const at = deps.activeTab();
    await resolveImagesForExport(deps.preview, at ? (at.dir || "") : "");
    deps.invoke("print_webview").catch((e) => toast(t("saveFail") + (e && e.message ? e.message : e)));
  }
  // 打印/导出前：把容器内 <img> 的【相对路径 src】复用 imgCache resolve 成 data URL，并等待全部
  // 加载完成。lastFullHtml 快照里 img 仍是原始相对路径（resolveImages 只改 preview DOM、不回写
  // 字符串），而矢量打印会把 preview 重置回 lastFullHtml，相对路径图按 base URL 解析不到 → 图变
  // 问号(broken)。打印前先 resolve 并等待，保证图正常渲染（BUG-078/BUG-079 家族）。
  // 复用 imgCache：预览已读过的图片不重复读盘；与 resolveImages 同语义但返回 Promise 等全部就位。
  async function resolveImagesForExport(root, dir) {
    const tasks = [];
    root.querySelectorAll("img").forEach((img) => {
      let src = img.getAttribute("src") || "";
      if (!src || /^(data:|https?:|blob:|asset:)/i.test(src)) return; // 已是可用源
      try { src = decodeURIComponent(src); } catch (e) { swallow("resolveImagesForExport#1", e); } // 还原 marked 对非 ASCII 的 percent-encode
      const isAbs = src.charAt(0) === "/" || /^[A-Za-z]:[\\/]/.test(src);
      if (!isAbs && !dir) return; // 相对路径且无文档目录：无法解析，跳过
      const abs = isAbs ? src : dir + "/" + src;
      if (!deps.imgCache.has(abs)) {
        deps.imgCacheSet(abs, deps.invoke("read_image_data_url", { path: abs })
          .then((url) => {
            if (typeof url === "string" && url.indexOf("data:") === 0) return url;
            deps.imgCache.delete(abs); return null; // 失败/非图片：清缓存允许下次重试
          })
          .catch(() => { deps.imgCache.delete(abs); return null; }));
      }
      tasks.push(Promise.resolve(deps.imgCacheGet(abs)).then((url) => {
        if (!url || !img.isConnected) return;
        img.src = url; // 换成 data URL，离屏容器里浏览器可直接解码加载
        if (img.complete && img.naturalWidth > 0) return;
        return /** @type {Promise<void>} */ (new Promise((res) => { // 等 data URL 解码完成，确保测高时图片已撑开
          const settle = async () => {
            // load 触发 ≠ 解码完成 ≠ 布局已更新。decode 等"可渲染"再放行，
            // 避免 WKWebView 下测高偏小导致末尾被裁（BUG-078）。
            try { await img.decode(); } catch (e) { swallow("resolveImagesForExport#2", e); }
            res();
          };
          img.addEventListener("load", settle, { once: true });
          img.addEventListener("error", () => res(), { once: true });
        }));
      }));
    });
    await Promise.all(tasks);
  }

  return { exportPdfVector };
}
