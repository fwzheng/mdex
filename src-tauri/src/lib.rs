// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 <fw@spinss.cn>
//
// MDeX — Tauri v2 主进程
// 提供：原生菜单、文件打开/保存（原生对话框）、窗口控制、界面语言切换。
// 另含【可选 AI 改写】：仅当用户在前端配置 API Key/端点并主动触发时，才发起外部网络请求
// （ai_rewrite 流式调用 OpenAI 兼容接口）。应用本身默认离线；AI 是用户显式开启的能力。


use std::collections::{HashMap, HashSet};
use crate::state::lock;
use tauri::Manager;
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::Mutex;
use std::time::Duration;
use tauri::{Emitter};

mod path_guard;
mod fsx;
mod state;
mod windows;
mod files;
mod wiki;
mod menu;
mod ai;
mod logging;
use state::WindowState;
use windows::{args_to_files, set_ai_panels_level, route_file};
use menu::build_menu;
use ai::AiState;
use logging::install_panic_logger;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    install_panic_logger();
    let builder = tauri::Builder::default()
        // 日志：stdout + webview 控制台 + 应用日志目录（macOS: ~/Library/Logs/com.mdex.app/mdex.log）。
        // debug 构建记到 debug 级，发布版 info 级。前端的 error 级日志经 write_log 命令落到同一处。
        // 只记元数据（窗口去向、字节数、provider/model），不记文档内容、密钥与完整路径。
        .plugin(
            tauri_plugin_log::Builder::new()
                .level(if cfg!(debug_assertions) {
                    log::LevelFilter::Debug
                } else {
                    log::LevelFilter::Info
                })
                .targets([
                    tauri_plugin_log::Target::new(tauri_plugin_log::TargetKind::Stdout),
                    tauri_plugin_log::Target::new(tauri_plugin_log::TargetKind::LogDir {
                        file_name: Some("mdex".into()),
                    }),
                    tauri_plugin_log::Target::new(tauri_plugin_log::TargetKind::Webview),
                ])
                .build(),
        )
        .plugin(tauri_plugin_dialog::init())
        // 用系统浏览器打开帮助文档里的外部链接（GitHub / 下载站点）。应用本身仍完全离线。
        .plugin(tauri_plugin_opener::init())
        .manage(WindowState {
            open: Mutex::new(HashMap::new()),
            pending: Mutex::new(HashMap::new()),
            viewer_content: Mutex::new(HashMap::new()),
            ai_panel_content: Mutex::new(HashMap::new()),
            ai_panel_main: Mutex::new(None),
            loaded_ai_panels: Mutex::new(HashSet::new()),
            main_taken: AtomicBool::new(false),
            next_id: Mutex::new(0),
            lang: Mutex::new("zh".into()),
            focused: Mutex::new(None),
            ai_auto_top: AtomicBool::new(true),
            ai_focus_token: AtomicU64::new(0),
        })
        .manage(AiState::default()) // AI 任务取消通道表（ai_rewrite / ai_cancel 共用）
        .invoke_handler(tauri::generate_handler![files::pick_and_read, files::pick_and_read_bib, files::save_as, files::pick_save_path, files::pick_folder, files::list_dir, wiki::scan_wiki_index, wiki::create_wiki_example, files::write_bytes_at, files::read_file_at, wiki::resolve_doc_link, files::write_file_at, files::read_image_data_url, menu::change_language, windows::print_webview, windows::take_window_file, windows::register_file, windows::claim_file, windows::unregister_file, windows::open_viewer_window, windows::take_viewer_content, windows::emit_viewer_update, windows::open_ai_panel, windows::take_ai_panel_content, windows::ai_panel_loaded, windows::set_ai_panel_main, windows::is_ai_panel_main, windows::set_ai_panels_on_top, windows::apply_ai_edit, files::draft_images_base, files::move_dir, files::remove_dir, files::path_exists, files::file_mtime, files::copy_dir, files::copy_file, files::app_version, files::app_icon_path, logging::write_log, ai::ai_rewrite, ai::ai_cancel])
        .on_menu_event(|app, event| {
            // 转发到【当前活动窗口】（emit 广播会让每个窗口都响应，多窗口下必须定向）。
            // 优先用 Focused 事件维护的 focused 记录（可靠，远早于快捷键触发）；
            // 缺失时回退 is_focused()，再回退 main。
            let id = event.id().as_ref().to_string();
            let label = app
                .try_state::<WindowState>()
                .and_then(|s| s.focused.lock().ok().and_then(|g| g.clone()))
                .or_else(|| {
                    app.webview_windows()
                        .into_values()
                        .find(|w| w.is_focused().unwrap_or(false))
                        .map(|w| w.label().to_string())
                })
                .unwrap_or_else(|| "main".to_string());
            let _ = app.emit_to(&label, "menu-action", id);
        })
        .on_window_event(|window, event| {
            // OS 文件拖入窗口：WKWebView 的 HTML5 drop 拿不到 dataTransfer.files（安全限制），
            // 故捕获原生 DragDropEvent，把落点路径转发给【本窗口】前端（emit 广播会泄漏到所有窗口，须 emit_to）。
            if let tauri::WindowEvent::DragDrop(drag) = event {
                if let tauri::DragDropEvent::Drop { paths, .. } = drag {
                    let ps: Vec<String> = paths
                        .iter()
                        .filter_map(|p| p.to_str().map(|s| s.to_string()))
                        .collect();
                    if !ps.is_empty() {
                        let _ = window.emit_to(window.label(), "file-drop", ps);
                    }
                }
            }
            // 窗口销毁：清理其占用的 open/pending 记录（main_taken 不重置——避免向已销毁的主窗口路由）
            if let tauri::WindowEvent::Destroyed = event {
                let label = window.label().to_string();
                if let Some(st) = window.app_handle().try_state::<WindowState>() {
                    lock(&st.pending).remove(&label);
                    lock(&st.viewer_content).remove(&label);
                    lock(&st.ai_panel_content).remove(&label);
                    lock(&st.loaded_ai_panels).remove(&label);
                    lock(&st.open).retain(|_, v| *v != label);
                    // 若销毁的正是焦点窗口，清空焦点记录（回退到 is_focused/main）
                    let mut f = lock(&st.focused);
                    if f.as_deref() == Some(label.as_str()) {
                        *f = None;
                    }
                }
                // AI 辅助窗口关闭 → 通知主窗口清掉 hl 上的选区/光标标记
                if label.starts_with("ai-panel-") {
                    let _ = window.app_handle().emit_to("main", "ai-panel-closed", label.clone());
                }
                // 主窗口关闭 = 用户退出程序 → 关闭所有子窗口(ai-panel/file/mermaid)，否则它们会残留、app 不退出
                if label == "main" {
                    for (lbl, w) in window.app_handle().webview_windows() {
                        if lbl != "main" { let _ = w.close(); }
                    }
                }
            }
            // 窗口获得键盘焦点：记录其 label。该事件在用户点击/切换窗口时可靠触发，
            // 远早于任何菜单快捷键，故 on_menu_event 据此定向到真正活动的窗口。
            if let tauri::WindowEvent::Focused(true) = event {
                let label = window.label().to_string();
                let app = window.app_handle().clone();
                if let Some(st) = app.try_state::<WindowState>() {
                    *lock(&st.focused) = Some(label);
                    // BUG-151 方案D：任意 MDeX 窗口聚焦 = app 激活 → 作废旧失焦去抖 + AI 升 floating
                    if st.ai_auto_top.load(Ordering::Relaxed) {
                        st.ai_focus_token.fetch_add(1, Ordering::Relaxed);
                        set_ai_panels_level(&app, true);
                    }
                }
            }
            // BUG-151 方案D：窗口失焦 → 去抖判定 app 是否整体失活(无任何 MDeX 窗口聚焦)；是则降 AI 到
            // normal，被别的 App 盖住。去抖 150ms 防"主窗→AI窗"焦点切换瞬间把 AI 误降。令牌作废旧线程。
            if let tauri::WindowEvent::Focused(false) = event {
                let app = window.app_handle().clone();
                if let Some(st) = app.try_state::<WindowState>() {
                    if st.ai_auto_top.load(Ordering::Relaxed) {
                        let token = st.ai_focus_token.fetch_add(1, Ordering::Relaxed) + 1;
                        std::thread::spawn(move || {
                            std::thread::sleep(Duration::from_millis(150));
                            let st2 = match app.try_state::<WindowState>() { Some(s) => s, None => return };
                            if st2.ai_focus_token.load(Ordering::Relaxed) != token { return; } // 已被新焦点事件作废
                            let any_focused = app.webview_windows().values().any(|w| w.is_focused().unwrap_or(false));
                            if !any_focused { set_ai_panels_level(&app, false); } // app 失活 → AI 降级被别的 App 盖住
                        });
                    }
                }
            }
        })
        .setup(|app| {
            log::info!(
                target: "app",
                "start v{} on {} ({})",
                env!("CARGO_PKG_VERSION"),
                std::env::consts::OS,
                if cfg!(debug_assertions) { "debug" } else { "release" }
            );
            let menu = build_menu(app.handle(), "zh")?;
            app.set_menu(menu)?;
            // Windows/Linux 冷启动 argv：逐个路由（macOS argv 为空，文件走 RunEvent::Opened）
            for p in args_to_files() {
                route_file(app.handle(), &p);
            }
            Ok(())
        });

    // Windows/Linux：应用已运行时再双击文件，系统会拉起第二个进程（新 argv）。
    // 用 single-instance 拦截，把 argv 转给已运行实例，复用 file-drop 通道打开。
    // macOS 天然单实例、走 Apple Event（见下方 RunEvent::Opened），故此插件仅在这两个平台启用。
    //
    // 这个块在 macOS 上【不进编译器】：本机的 cargo check / test 看不到里面的错误（v3.0.0 的源码包就带着
    // "PathBuf 未导入"发出去了，BUG-198）。所以块里只留调用，逻辑放在不做门控的 windows::existing_files；
    // 改动任何平台门控块之后跑 `npm run check:xplatform`（按 Windows / Linux 的编译单元检查一遍）。
    #[cfg(any(target_os = "windows", target_os = "linux"))]
    let builder = builder.plugin(tauri_plugin_single_instance::init(|app, argv, _cwd| {
        // 暖启动：第二个进程的 argv 转给已运行实例，按 route_file 决定置顶已有窗口或开新窗口
        for p in windows::existing_files(argv.into_iter().skip(1)) {
            route_file(app, &p);
        }
    }));

    builder
        .build(tauri::generate_context!())
        .expect("构建 Tauri 应用失败")
        .run(|app, event| {
            // macOS：双击文件由系统经 application:openFiles: 投递，对应 RunEvent::Opened。
            // 该变体仅 macos/ios/android 存在，故按平台门控，避免另外两个平台编译失败。
            #[cfg(any(target_os = "macos", target_os = "ios", target_os = "android"))]
            {
                // macOS：双击文件由系统经 application:openFiles: 投递，按 route_file 路由
                if let tauri::RunEvent::Opened { urls } = event {
                    let paths: Vec<String> = urls
                        .iter()
                        .filter_map(|u| {
                            u.to_file_path()
                                .ok()
                                .and_then(|p| p.to_str().map(|s| s.to_string()))
                        })
                        .collect();
                    for p in &paths {
                        route_file(app, p);
                    }
                }
            }

            #[cfg(not(any(target_os = "macos", target_os = "ios", target_os = "android")))]
            {
                // Windows/Linux 走 argv（见 setup 与 single-instance），此处无需处理。
                let _ = (app, event);
            }
        });
}
