// SPDX-License-Identifier: Apache-2.0
//
// 菜单事件（Tauri 原生菜单转发）
//
// 从 src/app.js 抽出的模块（改造路线 reports/06 阶段 1.5）。整段声明搬进工厂函数，对外用到的函数由工厂 return。
// 依赖全部显式列出，并一律经 deps.x 惰性访问（不在创建时求值）：可变状态不会在创建时被固化，
// 也不依赖各段的抽取顺序。
import { swallow } from "../ui/swallow.mjs";
import { getLang, setCurLang } from "../i18n/index.mjs";

export function createMenuDispatcher(deps) {
  function handleMenu(id) {
    switch (id) {
      case "new": deps.newFile(); break;
      case "open": deps.openFile(); break;
      case "open-folder": deps.menuOpenFolder(); break;
      case "close-file": deps.closeFile(); break;
      case "save": deps.saveFile(); break;
      case "save-as": deps.saveAs(); break;
      case "export": deps.exportAs(); break;
      case "convert-md": deps.convertToMd(); break;
      case "convert-html": deps.convertToHtml(); break;
      case "close": window.close(); break;
      case "help": deps.openHelp(); break;
      case "find": deps.openSearch(false); break;
      case "replace": deps.openSearch(true); break;
      case "bold": deps.MD.bold(); break;
      case "italic": deps.MD.italic(); break;
      case "code": deps.MD.code(); break;
      case "link": deps.MD.link(); break;
      case "h1": deps.MD.h1(); break;
      case "h2": deps.MD.h2(); break;
      case "h3": deps.MD.h3(); break;
      case "quote": deps.MD.quote(); break;
      case "ul": deps.MD.ul(); break;
      case "ol": deps.MD.ol(); break;
      case "task": deps.MD.task(); break;
      case "formula": deps.MD.formula(); break;
      case "image": deps.MD.image(); break;
      case "table": deps.MD.table(); break;
      case "hr": deps.MD.hr(); break;
      case "toggle-theme": deps.toggleTheme(); break;
      case "sync-scroll": deps.toggleSync(); break;
      case "load-bib": deps.loadBib(); break;
      case "clear-bib": deps.unloadBib(); break;
      case "cite-example": deps.openCiteExample(); break;
      case "mermaid-example": deps.openMermaidExample(); break;
      case "wiki-example": deps.openWikiExample(); break;
      case "mdex-example": deps.openMdexExample(); break;
      default:
        if (id.indexOf("lang-") === 0) deps.setLang(id.slice(5));
        break;
      case "view-split": deps.setViewMode("split"); break;
      case "toggle-sidebar": deps.toggleWorkspace(); break;      // 视图菜单/⌘⇧B：隐藏后唯一恢复入口
      case "close-workspace": deps.closeWorkspace(); break;      // 视图菜单：删掉 vault（清状态+索引+侧栏）
      case "view-editor": deps.setViewMode("editor"); break;
      case "view-preview": deps.setViewMode("preview"); break;
    }
  }
  if (deps.T && deps.T.event && deps.T.event.listen) {
    deps.T.event.listen("menu-action", (e) => {
      const id = String(e.payload);
      handleMenu(id);
    });
    deps.T.event.listen("file-drop", (e) => {
      const paths = Array.isArray(e.payload) ? e.payload : [];
      if (paths.length) deps.handleDropPaths(paths);
    });
    // 文件已在某窗口打开、再次双击时，后端置顶该窗口并 emit "focus-file"。
    // 仅切到【本窗口已存在的同路径标签】；本窗口没有则忽略——绝不在此创建新标签，避免多窗口重复开标签。
    deps.T.event.listen("focus-file", (e) => {
      const p = String(e.payload);
      const dup = p && deps.tabs.find((x) => x.path === p);
      if (dup) deps.switchTab(dup.id);
    });
    // #3 关窗 dirty 确认：拦截原生关闭请求，若有未保存标签则逐个走"保存/不保存/取消"，
    // 全部处理完才放行；用户取消任一则中止关窗。API 不可用时优雅降级（行为同改前：直接关 + pagehide 刷盘）。
    // 结构性根因修法：viewer 窗口（mermaid-*）根本【不注册】本拦截器——而非注册后运行时判断。
    // 处理器内仍保留 isViewerWindow 兜底，覆盖"winLabel 检测失败（viewer 误判为 main）仍注册"的边界。
    if (!deps.winLabel.startsWith("mermaid-") && !deps.winLabel.startsWith("ai-panel-")) {
    let windowCloseConfirmed = false;
    try {
      const wm = deps.T.window || (deps.T.webviewWindow || {});
      const cwin = wm.getCurrentWindow ? wm.getCurrentWindow() : (wm.getCurrentWebviewWindow ? wm.getCurrentWebviewWindow() : null);
      if (cwin && typeof cwin.onCloseRequested === "function") {
        cwin.onCloseRequested(async (event) => {
          if (deps.isViewerWindow || deps.winLabel.startsWith("mermaid-")) return; // viewer 窗口无编辑内容，绝不拦截关闭
          if (windowCloseConfirmed) return;                  // 本轮已确认 → 放行默认关闭
          if (!deps.tabs.some((x) => x.dirty)) return;             // 无未保存标签 → 放行
          if (event && typeof event.preventDefault === "function") event.preventDefault();
          else return;                                         // 无法拦截 → 不阻拦（降级为改前行为）
          // 临时取消 AI 窗口置顶，否则 always_on_top 的 AI 窗会遮盖本未保存确认弹窗(请求：确认弹窗须在 AI 窗之上)
          try { await deps.invoke("set_ai_panels_on_top", { onTop: false }); } catch (e) { console.warn("[close] set_ai_panels_on_top 不可用(需重新编译 Rust 二进制):", e); }
          const pending = deps.tabs.filter((x) => x.dirty).slice();
          try {
            for (const tab of pending) {
              if (deps.activeId !== tab.id) deps.switchTab(tab.id);
              const choice = await deps.confirmCloseDialog();
              if (!choice || choice === "cancel") return;       // 取消 → 中止关窗，保持现状
              if (choice === "save") {
                const ok = await deps.saveFile(tab);
                if (!ok || tab.dirty) return;                   // 保存取消/失败 → 中止关窗
              }
              // choice === "discard" → 丢弃（继续关）
            }
            windowCloseConfirmed = true;
            deps.writeDraftNow();                                     // 落盘最终会话后再关
            try { await cwin.close(); } catch (e) { swallow("toplevel#15", e); }            // 再次关闭（本次 windowCloseConfirmed=true 直接放行）
          } finally {
            // 恢复 AI 窗口置顶（取消关窗时必要；确认关窗时 AI 窗随后被级联关闭，无副作用）
            try { await deps.invoke("set_ai_panels_on_top", { onTop: true }); } catch (e) { swallow("toplevel#16", e); }
          }
        });
      }
    } catch (e) { swallow("toplevel#17", e); }
    } // end if (!winLabel.startsWith("mermaid-")) —— viewer 窗口不注册 close 拦截
    // 其它窗口切换语言时同步本窗口工具栏文案
    deps.T.event.listen("lang-changed", (e) => {
      setCurLang(String(e.payload));
      try { localStorage.setItem("md-lang", getLang()); } catch (e) { swallow("toplevel#18", e); }
      deps.applyLang();
      deps.initMermaid();   // C9: 与 setLang 同步——mermaid 主题随语言刷新
      deps.scheduleRender(); // C9: 预览中渲染时烘焙的文案（如「参考文献」标题、示例模板）随之刷新
    });
  }

  return { handleMenu };
}
