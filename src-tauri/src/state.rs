//! 应用级共享状态的结构定义（窗口注册表等）。
//!
//! 从 lib.rs 拆出（改造路线 reports/06 阶段 4，纯搬家，行为未变）。

use std::collections::{HashMap, HashSet};
use std::sync::atomic::{AtomicBool, AtomicU64};
use std::sync::Mutex;

#[derive(serde::Serialize)]
pub(crate) struct LoadedFile {
    pub(crate) name: String,
    pub(crate) path: String,
    pub(crate) content: String,
}

/// 多窗口文件打开状态。
/// - `open`：已打开文件的规范化路径 → 所在窗口 label（跨窗口去重：已开则置顶该窗口）。
/// - `pending`：窗口 label → 该窗口待打开文件路径（前端启动后用 take_window_file 取走）。
/// - `main_taken`：主窗口是否已被占用（首个 OS 文件占用主窗口，之后都开新窗口）。
/// - `next_id`：新窗口 label 的单调计数器（file-<N>）。
/// - `lang`：当前界面语言（新建窗口菜单按它构建）。
/// - `focused`：最近获得键盘焦点的窗口 label。用可靠的 Focused 事件维护，
///   供菜单快捷键（Cmd+S/B/W…）定向到【真正活动的窗口】——比 is_focused() 在
///   加速键触发瞬间的取值更稳定，避免快捷键作用到错误/全部窗口。
pub(crate) struct WindowState {
    pub(crate) open: Mutex<HashMap<String, String>>,
    pub(crate) pending: Mutex<HashMap<String, String>>,
    /// 查看器窗口待取的内容（SVG/<img>，key=窗口 label "mermaid-<N>"，前端 take_viewer_content 取走）
    pub(crate) viewer_content: Mutex<HashMap<String, String>>,
    /// AI 独立窗口待取的选区数据（JSON，key=窗口 label "ai-panel-<N>"，前端 take_ai_panel_content 取走）
    pub(crate) ai_panel_content: Mutex<HashMap<String, String>>,
    /// 当前"主 AI 窗口"的 label(用户右键设置)；主窗口跟随新选区(替换上下文)，非主窗口独立保内容
    pub(crate) ai_panel_main: Mutex<Option<String>>,
    /// 已完成首屏加载的 ai-panel 窗口 label 集合。BUG-154b: always_on_top 在 webview 导航期间设置会卡死
    /// 页面加载(卡 about:blank)，故 builder 不设 always_on_top；窗口加载后由前端 ai_panel_loaded 标记，
    /// 此后焦点驱动的 set_ai_panels_level 才会对它生效。
    pub(crate) loaded_ai_panels: Mutex<HashSet<String>>,
    pub(crate) main_taken: AtomicBool,
    pub(crate) next_id: Mutex<u64>,
    pub(crate) lang: Mutex<String>,
    pub(crate) focused: Mutex<Option<String>>,
    /// 焦点驱动的 AI 置顶自动管理是否启用(关闭主窗口的确认弹窗期间临时禁用，防焦点事件把 AI 重新抬起)
    pub(crate) ai_auto_top: AtomicBool,
    /// 失焦去抖令牌：新焦点事件 fetch_add 使旧去抖线程捕获的令牌失效(防"主窗→AI窗"焦点切换瞬间误降 AI)
    pub(crate) ai_focus_token: AtomicU64,
}

/// 不 panic 的 Mutex 加锁：锁中毒（持锁线程曾 panic）时照样取出数据继续用。
/// 发布版是 `panic = "abort"`，进程在 panic 处直接终止、根本走不到 unwrap；但在 debug 构建（unwind）里，
/// 一次中毒会让之后每一次 .lock().unwrap() 再 panic——一处出错、处处连坐。数据未必不一致，先继续用并留一条日志。
pub(crate) fn lock<T>(m: &Mutex<T>) -> std::sync::MutexGuard<'_, T> {
    m.lock().unwrap_or_else(|poisoned| {
        log::warn!(target: "lock", "中毒的锁已恢复使用");
        poisoned.into_inner()
    })
}
