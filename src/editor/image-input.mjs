// SPDX-License-Identifier: Apache-2.0
//
// 图片：选择 / 粘贴 / 拖拽 ----------
// Tauri 下统一落盘到该标签的图片目录、插入文件引用（保持 .md 源码干净，无 base64）：
// - 已保存文档：<文档目录>/<文件名>_images/，引用 ![name](<文件名>_images/name)（相对）
// - 未保存草稿：MDeX 缓存目录下 mdex_draft_images/<tabId>/（多草稿各自独立），引用绝对路径；
// 文档保存时把该目录迁移到 <保存目录>/<文件名>_images 并重写引用为相对（见 migrateImagesOnSave）。
// 预览由 resolveImages 按文档目录(相对)或直接(绝对)解析渲染。浏览器/落盘失败 → 回退 base64。 */
//
// 从 src/app.js 抽出的模块（改造路线 reports/06 阶段 1.5）。整段声明搬进工厂函数，对外用到的函数由工厂 return。
// 依赖全部显式列出，并一律经 deps.x 惰性访问（不在创建时求值）：可变状态不会在创建时被固化，
// 也不依赖各段的抽取顺序。
import { $ } from "../ui/dom.mjs";
import { toast } from "../ui/toast.mjs";
import { t } from "../i18n/index.mjs";
import { baseName, dirOf } from "../core/paths.mjs";

export function createImageInput(deps) {
  let draftImgBase = ""; // 草稿图片临时目录基址（缓存 invoke 结果）
  function pickImage() {
    deps.fileInput.accept = "image/*";
    deps.fileInput.onchange = () => {
      const imgs = Array.from(deps.fileInput.files || []).filter((f) => /^image\//.test(f.type));
      if (imgs.length) insertImages(imgs);
      deps.fileInput.value = "";
    };
    deps.fileInput.click();
  }
  function readImgDataUrl(file) {
    return new Promise((res) => {
      const r = new FileReader();
      r.onload = () => res(r.result || "");
      r.onerror = () => res("");
      r.readAsDataURL(file);
    });
  }
  function imgExtOf(file) {
    const m = (file.name || "").match(/\.([a-zA-Z0-9]+)$/);
    if (m) return m[1].toLowerCase();
    const tm = (file.type || "").match(/image\/([a-zA-Z0-9.+-]+)/);
    return tm ? tm[1].replace("jpeg", "jpg") : "png";
  }
  function insertMdAtCursor(md) {
    const s = deps.editor.selectionStart;
    deps.editor.value = deps.editor.value.slice(0, s) + md + deps.editor.value.slice(s);
    deps.editor.setSelectionRange(s + md.length, s + md.length);
  }
  // 确保标签有图片目录（懒创建）：已保存→<dir>/<stem>_images；草稿→缓存下 mdex_draft_images/<tabId>。
  async function ensureImgDir(tab) {
    if (tab.imgDir) return tab.imgDir;
    if (!deps.isTauri) return null;
    if (tab.path) {
      const stem = (baseName(tab.path).replace(/\.[^.]+$/, "")) || "doc";
      tab.imgDir = (tab.dir || dirOf(tab.path)) + "/" + stem + "_images";
      tab.imgSub = stem + "_images";
    } else {
      if (!draftImgBase) { try { draftImgBase = await deps.invoke("draft_images_base"); } catch (_) { draftImgBase = ""; } }
      if (!draftImgBase) return null;
      // 按窗口隔离（D3）：各窗口 tabId 都从 1 开始，必须用 winLabel 隔层，
      // 否则两个窗口的草稿写到同一 <cache>/mdex_draft_images/1/，关闭其一时 remove_dir 会删掉对方的图。
      tab.imgDir = draftImgBase + "/" + deps.winLabel + "/" + tab.id;
      tab.imgSub = tab.imgDir; // 草稿用绝对路径（无文档目录，resolveImages 直接读绝对路径）
    }
    return tab.imgDir;
  }
  async function insertImages(files) {
    const at = deps.activeTab();
    const imgDir = (deps.isTauri && at) ? await ensureImgDir(at) : null;
    // HTML 模式不用文件夹（D9）：HTML 内容里 ![]() 本就不渲染，落盘到缓存目录反而在保存时留下
    // 指向缓存的断链引用；改用 base64 内联，至少自包含。
    const useFolder = !!(imgDir && at && at.imgSub && at.type !== "html");
    let mdAcc = "", saved = 0;
    for (const file of files) {
      const dataUrl = await readImgDataUrl(file);
      const stem = ((file.name || "image").replace(/\.[^.]+$/, "").replace(/[\\/:*?"<>|\s]/g, "_")) || "image";
      if (useFolder && dataUrl) {
        try {
          const b64 = dataUrl.split(",")[1] || "";
          const fname = stem + "-" + Date.now() + "-" + Math.random().toString(36).slice(2, 6) + "." + imgExtOf(file);
          await deps.invoke("write_bytes_at", { path: imgDir + "/" + fname, data: b64 });
          mdAcc += `![${stem}](${at.imgSub}/${fname})\n\n`;
          saved++;
          continue;
        } catch (_) { /* 落 base64 回退 */ }
      }
      mdAcc += `![${stem}](${dataUrl})\n\n`; // 浏览器/落盘失败 → base64
    }
    if (mdAcc) {
      insertMdAtCursor(mdAcc);
      deps.scheduleRender();
      toast(t("insImgPre") + (saved > 0 ? saved + "/" + files.length : files.length) + t("insImgSuf"));
    }
  }
  deps.editor.addEventListener("paste", (e) => {
    const imgs = Array.from((e.clipboardData && e.clipboardData.items) || [])
      .filter((it) => /^image\//.test(it.type)).map((it) => it.getAsFile()).filter(Boolean);
    if (imgs.length) { e.preventDefault(); insertImages(imgs); }
  });

  return { pickImage, insertImages };
}
