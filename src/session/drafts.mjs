// SPDX-License-Identifier: Apache-2.0
//
// 草稿自动保存（IndexedDB 混合 + localStorage 回退）----------
// IDB 突破 localStorage 5MB 配额；localStorage best-effort 兜底，且 pagehide 同步刷它保 M2。
// payload 带 ts，恢复时取 IDB/localStorage 中较新者：大 session（localStorage 超配额）走 IDB；
// 小 session 突然关闭时 localStorage 的 pagehide 同步写（更新）胜出——M2 仍生效。 */
//
// 从 src/app.js 抽出的模块（改造路线 reports/06 阶段 1.5）。整段声明搬进工厂函数，对外用到的函数由工厂 return。
// 依赖全部显式列出，并一律经 x 惰性访问（不在创建时求值）：可变状态不会在创建时被固化，
// 也不依赖各段的抽取顺序。
import { swallow } from "../ui/swallow.mjs";
import { toast } from "../ui/toast.mjs";
import { t } from "../i18n/index.mjs";

export function createDraftStore(deps) {
  let draftTimer;
  let quotaWarned = false; // D11：配额告警一次性开关（避免每 500ms 刷屏）
  const IDB_NAME = "mdex", IDB_STORE = "kv", IDB_KEY = "session";
  let _idb = null;
  function idbDb() {
    if (_idb) return Promise.resolve(_idb);
    return new Promise((resolve) => {
      if (!window.indexedDB) { resolve(null); return; }
      try {
        const req = indexedDB.open(IDB_NAME, 1);
        req.onupgradeneeded = () => { try { req.result.createObjectStore(IDB_STORE); } catch (e) { swallow("idbDb#1", e); } };
        req.onsuccess = () => { _idb = req.result; resolve(_idb); };
        req.onerror = () => resolve(null);
      } catch (_) { resolve(null); }
    });
  }
  async function idbSet(key, val) {
    const db = await idbDb(); if (!db) return false;
    try {
      const tx = db.transaction(IDB_STORE, "readwrite");
      tx.objectStore(IDB_STORE).put(val, key);
      return await new Promise((res) => { tx.oncomplete = () => res(true); tx.onerror = () => res(false); tx.onabort = () => res(false); });
    } catch (_) { return false; }
  }
  async function idbGet(key) {
    const db = await idbDb(); if (!db) return null;
    try {
      const tx = db.transaction(IDB_STORE, "readonly");
      const req = tx.objectStore(IDB_STORE).get(key);
      return await new Promise((res) => { req.onsuccess = () => res(req.result); req.onerror = () => res(null); });
    } catch (_) { return null; }
  }
  // 同步写 localStorage + 异步写 IDB（从 saveDraft 防抖体抽出，供关闭时同步刷盘复用——M2）。
  function writeDraftNow() {
    // 文件窗口不写全局会话；viewer 窗口（mermaid-*）无编辑内容，绝不能写——
    // 否则其 visibilitychange/pagehide 会把主窗口的会话覆盖成空（M2 副作用）。
    if (deps.isFileWindow || deps.winLabel.startsWith("mermaid-")) return;
    const cur = deps.activeTab();
    if (cur) {
      cur.content = deps.editor.value;
      cur.selStart = deps.editor.selectionStart;
      cur.selEnd = deps.editor.selectionEnd;
      cur.scrollTop = deps.editor.scrollTop;
    }
    const payload = JSON.stringify({
      ts: Date.now(), // 恢复时据 ts 在 IDB/localStorage 间取较新者
      tabs: deps.tabs.map((x) => ({ id: x.id, name: x.name, path: x.path, dir: x.dir,
        content: x.content, type: x.type || "md", dirty: x.dirty, scrollTop: x.scrollTop,
        selStart: x.selStart, selEnd: x.selEnd, bibText: x.bibText || "",
        sample: x.sample || null, imgDir: x.imgDir || null, imgSub: x.imgSub || null })),
      activeId: deps.activeId,
    });
    idbSet(IDB_KEY, payload); // IDB 主存（异步，突破 5MB 配额）；不 await——pagehide 不可靠时由 localStorage 兜底
    try {
      localStorage.setItem("md-session", payload);
      quotaWarned = false; // 写入成功 → 重置告警，下次再超配额会再提示一次
    } catch (e) {
      // D11：localStorage 超配额不再静默——IDB 已收下，一次性 toast 告知"自动保存已降级"。
      if (!quotaWarned) { quotaWarned = true; toast(t("quotaWarn")); }
    }
  }
  function saveDraft() {
    if (deps.isFileWindow) return; // 文件窗口不写全局 md-session（避免多窗口互相覆盖）
    clearTimeout(draftTimer);
    draftTimer = setTimeout(writeDraftNow, 500);
  }
  // M2: 关闭/隐藏窗口时同步刷盘（localStorage.setItem 同步、可在卸载前完成），
  // 挽回关闭前 ≤500ms 防抖窗口内的编辑丢失。完整的"关窗前逐个 dirty 标签逐个确认"需
  // Tauri CloseRequested 集成（要阻塞关闭），风险较高，延后到前端测试护栏（E1）落地后再做。
  window.addEventListener("pagehide", writeDraftNow);
  window.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") writeDraftNow(); });

  return { IDB_KEY, idbGet, writeDraftNow, saveDraft };
}
