//! 窗口：文件→窗口路由与注册表（同一文件不双开）、mermaid 查看器窗口、AI 辅助面板窗口、窗口级打印。
//!
//! 从 lib.rs 拆出（改造路线 reports/06 阶段 4，纯搬家，行为未变）。

use crate::state::WindowState;
use crate::state::lock;
use tauri::Manager;
use crate::menu::build_menu;
use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::atomic::Ordering;
use tauri::menu::Menu;
use tauri::{Emitter, WebviewWindow};

/// 从命令行参数中提取已存在的文件路径（Windows/Linux 双击文件时系统以 argv 传入；macOS 为空）。
pub(crate) fn args_to_files() -> Vec<String> {
    existing_files(std::env::args_os().skip(1))
}

/// 参数列表 → 其中确实存在的文件（转成 UTF-8 路径；非 UTF-8 或不存在的丢弃）。
/// 冷启动（本进程的 argv）与暖启动（single-instance 插件转来的第二个进程的 argv）共用。
/// 【不做平台门控】两个调用方都只在 Windows / Linux 用，但函数本身在 macOS 上也参与编译：
/// 只在别的平台才编译的代码，缺导入之类的错误要到用户的机器上才暴露（BUG-198）。
pub(crate) fn existing_files<I>(args: I) -> Vec<String>
where
    I: IntoIterator,
    I::Item: Into<PathBuf>,
{
    args.into_iter()
        .filter_map(|a| {
            let p: PathBuf = a.into();
            if p.is_file() {
                p.to_str().map(|s| s.to_string())
            } else {
                None
            }
        })
        .collect()
}

/// 规范化路径作为去重键（解析符号链接；失败回退原串，避免 panic）。
pub(crate) fn canon_key(path: &str) -> String {
    std::fs::canonicalize(path)
        .map(|p| p.to_string_lossy().into_owned())
        .unwrap_or_else(|_| path.to_string())
}

/// 前端启动后调用：取走本窗口待打开的文件路径（取后清空）。主窗口无论取到与否都标记为已占用。
#[tauri::command]
pub(crate) fn take_window_file(window: WebviewWindow, state: tauri::State<WindowState>) -> Option<String> {
    let label = window.label().to_string();
    if label == "main" {
        state.main_taken.store(true, Ordering::SeqCst);
    }
    lock(&state.pending).remove(&label)
}

/// 点击预览区的 mermaid 图或普通图片：新建独立 OS 窗口显示该内容（SVG 或 <img>，可移动/缩放/全屏）。
/// 内容经 viewer_content 暂存，新窗口启动后用 take_viewer_content 取走（避开冷启动 emit 丢失）。
#[tauri::command]
pub(crate) async fn open_viewer_window(
    content: String,
    app: tauri::AppHandle,
    state: tauri::State<'_, WindowState>,
) -> Result<String, String> {
    let label = {
        let mut idg = lock(&state.next_id);
        *idg += 1;
        format!("mermaid-{}", *idg)
    };
    lock(&state.viewer_content)
        .insert(label.clone(), content);
    tauri::webview::WebviewWindowBuilder::new(
        &app,
        &label,
        tauri::WebviewUrl::App("index.html".into()),
    )
    .title("MDeX Viewer")
    .inner_size(960.0, 720.0)
    .min_inner_size(360.0, 280.0)
    .center()
    .focused(true)
    .build()
    .map_err(|e| e.to_string())?;
    Ok(label)
}

/// 查看器窗口启动后取走其内容（SVG/<img>，取后清空）。返回 None 表示本窗口是普通编辑器窗口。
#[tauri::command]
pub(crate) fn take_viewer_content(window: WebviewWindow, state: tauri::State<WindowState>) -> Option<String> {
    let label = window.label().to_string();
    lock(&state.viewer_content).remove(&label)
}

/// 编辑区重渲后：把某 mermaid 块的最新 SVG 定向推给已打开的查看器窗口（live update）。
/// 返回 false 表示目标窗口已关闭，前端据此清跟踪。emit_to 仅投递给目标 label，不广播。
#[tauri::command]
pub(crate) fn emit_viewer_update(target: String, content: String, app: tauri::AppHandle) -> bool {
    if app.get_webview_window(&target).is_some() {
        let _ = app.emit_to(&target, "viewer-update", content);
        true
    } else {
        false
    }
}

/// AI 辅助弹窗独立窗口：主窗口把选区数据(JSON)暂存，新建独立 OS 窗口加载 index.html，
/// 启动后用 take_ai_panel_content 取走（避冷启动 emit 丢失，同 viewer 范式 BUG-067）。
/// 单例：已有 ai-panel-* 窗口则聚焦它并把新选区定向推过去（不新开），否则开新窗。窗口居中
/// 出现（不接收屏幕坐标——getBoundingClientRect 是 CSS 像素而窗口定位用物理像素，HiDPI 下
/// 换算易错；居中最稳，用户可自由拖出主界面到任意位置）。
#[tauri::command]
pub(crate) async fn open_ai_panel(
    payload: String,
    dark: bool,
    app: tauri::AppHandle,
    state: tauri::State<'_, WindowState>,
) -> Result<String, String> {
    // 单例：已开 ai-panel 窗口 → 聚焦 + 推新选区（不新开）
    // 有"主 AI 窗口" -> 新选区发给它(替换上下文)，不新开
    {
        let main = lock(&state.ai_panel_main).clone();
        if let Some(ml) = &main {
            if let Some(win) = app.get_webview_window(ml) {
                let _ = win.show();
                let _ = win.set_focus();
                let _ = app.emit_to(ml, "ai-panel-payload", payload);
                return Ok(ml.clone());
            }
            *lock(&state.ai_panel_main) = None;
        }
    }
    // 无主窗口 -> 开新窗口(非主，独立保内容)
    let label = {
        let mut idg = lock(&state.next_id);
        *idg += 1;
        format!("ai-panel-{}", *idg)
    };
    lock(&state.ai_panel_content)
        .insert(label.clone(), payload);
    // 级联定位：按已有 ai-panel 窗口数偏移，避免新窗完全盖住旧窗。基于主窗口 outer_position(物理)
    // 换算成逻辑坐标 + 偏移，给 builder.position(逻辑)——与 inner_size 同为逻辑像素，HiDPI 一致。
    let main_win = app.get_webview_window("main");
    let scale = main_win
        .as_ref()
        .and_then(|m| m.scale_factor().ok())
        .unwrap_or(1.0) as f64;
    let cascade = app
        .webview_windows()
        .keys()
        .filter(|k| k.starts_with("ai-panel-"))
        .count() as i32; // 已有数(本窗尚未 build)
    let (lx, ly) = main_win
        .as_ref()
        .and_then(|m| m.outer_position().ok())
        .map(|p| ((p.x as f64 + 96.0) / scale, (p.y as f64 + 96.0) / scale))
        .unwrap_or((120.0, 120.0));
    let off = ((cascade % 6) as f64) * 36.0;
    // 创建时即用空菜单覆盖全局 app 菜单继承：避免窗口创建瞬间先闪现带菜单栏的窗口(remove_menu 在 build 后才生效)。
    let empty_menu = Menu::with_items(&app, &[]).map_err(|e| e.to_string())?;
    let win = tauri::webview::WebviewWindowBuilder::new(
        &app,
        &label,
        tauri::WebviewUrl::App("index.html".into()),
    )
    .title("MDeX AI")
    .inner_size(380.0, 200.0)       // 紧凑起始；JS maybeFitWindow 按内容贴合(撑大或缩到最小)。不设大默认窗——贴合必须真正生效
    .min_inner_size(300.0, 120.0)   // 最小高度放宽：允许缩到紧凑(仅输入框档)
    .position(lx + off, ly + off)   // 级联偏移：每个新窗右下错开 36px(模 6 重置)，不完全盖住已有 AI 窗
    .focused(true)
    .always_on_top(true)          // floating 级：MDeX 激活时浮在主窗之上；切到别的 App 时由焦点处理器降级(BUG-151 方案D)
    // 消除 Windows WebView2 创建期白闪：AI 窗加载 6.8MB index.html，解析前的"空内容白帧"在 head 主题脚本生效前已可见。
    // builder background_color 在 webview 创建时即设，首帧即为主题底色。颜色随主窗当前主题(前端传 dark)：深色 #0d1117 / 浅色 #ffffff，与 --bg 一致。
    .background_color(if dark { tauri::webview::Color(13, 17, 23, 255) } else { tauri::webview::Color(255, 255, 255, 255) })
    // 窗口 appearance 跟随主题：控制标题栏底色。background_color 只管 webview，不管标题栏——独立新窗不设 theme 会落回 light。
    .theme(if dark { Some(tauri::Theme::Dark) } else { Some(tauri::Theme::Light) })
    .menu(empty_menu)             // 空菜单(创建即无菜单项)，避免闪现继承的菜单栏
    .build()
    .map_err(|e| e.to_string())?;
    let _ = win.remove_menu();      // AI 面板窗不需要原生菜单栏(双保险)；语言切换同步也跳过 ai-panel
    Ok(label)
}

/// 把所有 ai-panel 窗口的 always_on_top 统一设为 on_top(floating↔normal)。底层 set_level_async 线程安全。
pub(crate) fn set_ai_panels_level(app: &tauri::AppHandle, on_top: bool) {
    // BUG-154b: 跳过未完成首屏加载的 ai-panel 窗口 -- 导航期间 set_always_on_top 会卡死页面加载。
    let loaded = app
        .try_state::<WindowState>()
        .map(|s| lock(&s.loaded_ai_panels).clone())
        .unwrap_or_default();
    for (label, win) in app.webview_windows() {
        if label.starts_with("ai-panel-") && loaded.contains(&label) { let _ = win.set_always_on_top(on_top); }
    }
}

/// 关闭主窗口的未保存确认弹窗时用(BUG-147 契约)：on_top=false 降 AI 到 normal + 抬主窗到 floating，使
/// 确认弹窗(主窗 DOM 内 overlay)盖在 AI 之上；on_top=true 还原。AI 窗为 floating(BUG-151 方案D)，靠
/// always_on_top 切 normal/floating 控制层级即可。on_top=false 时临时关焦点自动管理(防 main 聚焦事件把
/// AI 重新抬起)；on_top=true 时仅在 app 当前仍激活才升 AI(用户可能在弹窗期间切到别的 App)。
#[tauri::command]
pub(crate) fn set_ai_panels_on_top(on_top: bool, app: tauri::AppHandle) {
    if let Some(main) = app.get_webview_window("main") {
        let _ = main.set_always_on_top(!on_top); // false→主窗 floating 抬到 AI 之上；true→主窗还原 normal
        if !on_top { let _ = main.set_focus(); }
    }
    if let Some(st) = app.try_state::<WindowState>() {
        if !on_top {
            st.ai_auto_top.store(false, Ordering::Relaxed);
            st.ai_focus_token.fetch_add(1, Ordering::Relaxed); // 作废 pending 失焦去抖
            set_ai_panels_level(&app, false);
        } else {
            let active = app.webview_windows().values().any(|w| w.is_focused().unwrap_or(false));
            set_ai_panels_level(&app, active); // 仅 app 激活才升 AI
            st.ai_auto_top.store(true, Ordering::Relaxed);
        }
    }
}

/// AI 独立窗口启动后取走选区数据（JSON，取后清空）。返回 None 表示本窗口非 AI 窗口。
#[tauri::command]
pub(crate) fn take_ai_panel_content(window: WebviewWindow, state: tauri::State<WindowState>) -> Option<String> {
    let label = window.label().to_string();
    lock(&state.ai_panel_content).remove(&label)
}

/// BUG-154b: ai-panel 窗口首屏加载完成时由前端调用。标记该窗口已加载(此后焦点驱动的 set_ai_panels_level
/// 对它生效)，并立即设其 always_on_top=true 还原 floating 行为(此时导航已完成，不会再卡死)。
#[tauri::command]
pub(crate) fn ai_panel_loaded(window: WebviewWindow, app: tauri::AppHandle, state: tauri::State<WindowState>) {
    let label = window.label().to_string();
    lock(&state.loaded_ai_panels).insert(label.clone());
    // 仅当 app 当前仍有窗口聚焦时才升 floating(用户可能已切到别的 App，此时不应浮在别的 App 之上)
    let active = app.webview_windows().values().any(|w| w.is_focused().unwrap_or(false));
    if active { let _ = window.set_always_on_top(true); }
}

/// 设置/取消某 AI 窗口为"主窗口"(主窗口跟随新选区、替换上下文；非主窗口独立保内容)。
#[tauri::command]
pub(crate) fn set_ai_panel_main(label: String, is_main: bool, state: tauri::State<WindowState>) -> Result<(), String> {
    let mut m = lock(&state.ai_panel_main);
    if is_main { *m = Some(label); } else if m.as_deref() == Some(&label) { *m = None; }
    Ok(())
}

/// 查询某 AI 窗口是否为"主窗口"(前端右键菜单显示用)。
#[tauri::command]
pub(crate) fn is_ai_panel_main(label: String, state: tauri::State<WindowState>) -> bool {
    lock(&state.ai_panel_main).as_deref() == Some(&label)
}

/// AI 独立窗口点"应用/插入"：把编辑数据(JSON)定向推给主窗口执行 editor 写回。
/// 返回 false 表示主窗口已关闭。emit_to 仅投递给 main，不广播（BUG-039）。
#[tauri::command]
pub(crate) fn apply_ai_edit(payload: String, app: tauri::AppHandle) -> bool {
    if app.get_webview_window("main").is_some() {
        let _ = app.emit_to("main", "apply-ai-edit", payload);
        true
    } else {
        false
    }
}

/// D4 文件所有权判定结果（纯逻辑，可单测）。
#[derive(Debug, PartialEq)]
pub(crate) enum Claim {
    OpenFresh,            // 未被任何窗口占用
    AlreadyMine,          // 已被本窗口占用
    OwnedByOther(String), // 已被别的窗口占用（值为该窗口 label）
}

/// 判定某规范化 key 在当前 open 映射中的归属（D4 纯逻辑，单测覆盖三种分支）。
pub(crate) fn classify_claim(open: &HashMap<String, String>, my_label: &str, key: &str) -> Claim {
    match open.get(key) {
        None => Claim::OpenFresh,
        Some(o) if o == my_label => Claim::AlreadyMine,
        Some(o) => Claim::OwnedByOther(o.clone()),
    }
}

/// 前端打开某文件后登记：本窗口持有该文件（跨窗口去重——之后双击同一文件会置顶本窗口而非开新窗口）。
/// 用 or_insert：不抢占已被【别的窗口】持有的所有权（D4，防本窗口重复打开同文件覆盖所有权）。
#[tauri::command]
pub(crate) fn register_file(window: WebviewWindow, state: tauri::State<WindowState>, path: String) {
    let key = canon_key(&path);
    let label = window.label().to_string();
    lock(&state.open).entry(key).or_insert(label);
}

/// D4 文件所有权闸门（前端 openPath/openFile 打开前调用）：
/// - 未被占用 → 登记本窗口，返回 false（前端继续打开）；
/// - 已被本窗口占用 → 返回 false（前端走本窗口去重/切标签）；
/// - 已被【别的窗口】占用 → 置顶那个窗口并向其 emit focus-file（切到对应标签），返回 true
///   （前端放弃在本窗口打开）。杜绝同一文件在两个窗口同时打开、并发存盘互相覆盖。
#[tauri::command]
pub(crate) fn claim_file(window: WebviewWindow, state: tauri::State<WindowState>, path: String) -> bool {
    let key = canon_key(&path);
    let my_label = window.label().to_string();
    let decision = classify_claim(&lock(&state.open), &my_label, &key);
    match decision {
        Claim::OpenFresh => {
            lock(&state.open).insert(key, my_label);
            false
        }
        Claim::AlreadyMine => false,
        Claim::OwnedByOther(other) => {
            if let Some(w) = window.app_handle().get_webview_window(&other) {
                // 持有窗口存活 → 置顶它并切标签，本窗口不重复打开
                let _ = w.show();
                let _ = w.unminimize();
                let _ = w.set_focus();
                let _ = window.app_handle().emit_to(&other, "focus-file", path);
                true
            } else {
                // 僵尸所有权：登记指向的窗口已不存在（崩溃未触发 Destroyed 清理）→
                // 清除残留并接管本窗口，正常打开（与 route_file 的僵尸清理同款）
                lock(&state.open).remove(&key);
                lock(&state.open).insert(key, my_label);
                false
            }
        }
    }
}

/// 前端关闭某文件标签后注销（仅当注册项仍指向本窗口时才删，避免误删别窗口的同名登记）。
#[tauri::command]
pub(crate) fn unregister_file(window: WebviewWindow, state: tauri::State<WindowState>, path: String) {
    let key = canon_key(&path);
    let label = window.label().to_string();
    let mut open = lock(&state.open);
    let owned = open.get(&key).map(|s| s.as_str()) == Some(&label);
    if owned {
        open.remove(&key);
    }
}

/// 核心：处理一个 OS 投递的文件路径——已在某窗口打开则置顶该窗口并切标签；否则占用主窗口或新建窗口。
pub(crate) fn route_file(app: &tauri::AppHandle, raw_path: &str) {
    let st = match app.try_state::<WindowState>() {
        Some(s) => s,
        None => return,
    };
    let key = canon_key(raw_path);

    // (a) 已在某窗口打开 → 置顶该窗口 + 通知前端切到对应标签
    if let Some(label) = lock(&st.open).get(&key).cloned() {
        if let Some(w) = app.get_webview_window(&label) {
            log::info!(target: "window", "route_file → focus existing window {label}"); // 不记路径，只记去向
            let _ = w.show();
            let _ = w.unminimize();
            let _ = w.set_focus();
            let _ = app.emit_to(&label, "focus-file", raw_path.to_string());
            return;
        }
        // 注册项指向的窗口已不存在（销毁时的残留）→ 清除后继续走新建分支
        lock(&st.open).remove(&key);
    }

    // (b) 主窗口尚未被占用 → 首个 OS 文件占用它（pending 待主窗口前端取走）
    if !st.main_taken.load(Ordering::SeqCst) {
        st.main_taken.store(true, Ordering::SeqCst);
        lock(&st.pending)
            .insert("main".into(), raw_path.to_string());
        lock(&st.open).insert(key, "main".into());
        log::info!(target: "window", "route_file → main window");
        return;
    }

    // (c) 新建独立窗口
    let label = {
        let mut idg = lock(&st.next_id);
        *idg += 1;
        format!("file-{}", *idg)
    };
    if build_new_file_window(app, &label, raw_path).is_ok() {
        lock(&st.pending)
            .insert(label.clone(), raw_path.to_string());
        lock(&st.open).insert(key, label.clone());
        log::info!(target: "window", "route_file → new window {label}");
    } else {
        log::error!(target: "window", "route_file → new window {label} FAILED");
    }
}

/// 新建一个只显示某文件的窗口（显式挂菜单，确保 Win/Linux 新窗口也有菜单；macOS 应用级菜单共享，无害）。
pub(crate) fn build_new_file_window(app: &tauri::AppHandle, label: &str, path: &str) -> tauri::Result<()> {
    let title = std::path::Path::new(path)
        .file_name()
        .map(|n| n.to_string_lossy().into_owned())
        .unwrap_or_else(|| "MDeX".into());
    let lang = app
        .try_state::<WindowState>()
        .and_then(|s| s.lang.lock().ok().map(|g| g.clone()))
        .unwrap_or_else(|| "zh".into());
    let menu = build_menu(app, &lang)?;
    tauri::webview::WebviewWindowBuilder::new(
        app,
        label,
        tauri::WebviewUrl::App("index.html".into()),
    )
    .title(&title)
    .inner_size(1200.0, 750.0)
    .min_inner_size(720.0, 450.0)
    .center()
    .focused(true)
    .menu(menu)
    .build()?;
    Ok(())
}

/// 矢量 PDF：调用 WebviewWindow::print()，触发系统打印对话框（macOS WKWebView 的
/// window.print() 是 no-op，必须走 Tauri 的打印才能弹出对话框、矢量输出）。
#[tauri::command]
pub(crate) fn print_webview(window: WebviewWindow) -> Result<(), String> {
    window.print().map_err(|e| format!("打印失败: {e}"))
}

#[cfg(test)]
mod tests {
    use super::*;

        #[test]
        fn classify_claim_three_branches() {
            // D4 所有权判定三分支：未占用 / 本窗口已持有 / 别窗口持有。
            let mut m: HashMap<String, String> = HashMap::new();
            assert_eq!(classify_claim(&m, "main", "k"), Claim::OpenFresh);
            m.insert("k".into(), "main".into());
            assert_eq!(classify_claim(&m, "main", "k"), Claim::AlreadyMine);
            assert_eq!(
                classify_claim(&m, "file-1", "k"),
                Claim::OwnedByOther("main".into())
            );
        }

        #[test]
        fn existing_files_keeps_only_files() {
            // 冷启动 / 暖启动共用的参数过滤（BUG-198 把它从不参与 macOS 编译的块里挪了出来）：
            // 存在的文件按原顺序留下，目录与不存在的路径丢弃。这个测试在 macOS 上也跑，所以它坏了本机就知道。
            let dir = std::env::temp_dir();
            let file = dir.join(format!("mdex-existing-files-{}.txt", std::process::id()));
            std::fs::write(&file, b"x").unwrap();
            let want = file.to_string_lossy().into_owned();
            let got = existing_files([
                "/nonexistent/mdex-no-such-file.md".to_string(),
                want.clone(),
                dir.to_string_lossy().into_owned(),
            ]);
            let _ = std::fs::remove_file(&file);
            assert_eq!(got, vec![want]);
        }
}
