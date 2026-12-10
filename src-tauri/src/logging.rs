//! 日志：panic 先写日志再中止；前端 error 级日志经 write_log 落到同一个文件。
//!
//! 从 lib.rs 拆出（改造路线 reports/06 阶段 4，纯搬家，行为未变）。


/// 把 panic 写进日志后再走原 hook。
///
/// 发布版 `panic = "abort"`（Cargo.toml）：任何 panic 都会直接终止进程，用户只看到"应用突然消失"。
/// Mutex 加锁统一走 state::lock()（不 panic）；其余 panic 仍会到这里。这里先记录 panic 信息与位置，再调用原 hook（打印 stderr）。
pub(crate) fn install_panic_logger() {
    let default_hook = std::panic::take_hook();
    std::panic::set_hook(Box::new(move |info| {
        let msg = info
            .payload()
            .downcast_ref::<&str>()
            .map(|s| s.to_string())
            .or_else(|| info.payload().downcast_ref::<String>().cloned())
            .unwrap_or_else(|| "<non-string payload>".into());
        let loc = info
            .location()
            .map(|l| format!("{}:{}", l.file(), l.line()))
            .unwrap_or_default();
        log::error!(target: "panic", "panic at {loc}: {msg}");
        default_hook(info);
    }));
}

/// 前端日志落盘：src/log.js 的 sink 把 webview 侧的 error 级日志经此命令写进同一个日志文件。
/// 只含元数据（级别 / 标签 / 消息 / 相对时间戳），不接收任何路径。单条截断、单次限条数，防止刷爆日志。
#[tauri::command]
pub(crate) fn write_log(lines: Vec<serde_json::Value>) -> Result<(), String> {
    const MAX_LINES: usize = 200;
    const MAX_MSG_CHARS: usize = 2000;
    for line in lines.iter().take(MAX_LINES) {
        let s = |k: &str| line.get(k).and_then(|v| v.as_str()).unwrap_or("");
        let tag = if s("tag").is_empty() { "web" } else { s("tag") };
        let msg: String = s("msg").chars().take(MAX_MSG_CHARS).collect();
        let t = line.get("t").map(|v| v.to_string()).unwrap_or_default();
        match s("level") {
            "warn" => log::warn!(target: tag, "[web t={t}] {msg}"),
            "info" => log::info!(target: tag, "[web t={t}] {msg}"),
            "debug" => log::debug!(target: tag, "[web t={t}] {msg}"),
            _ => log::error!(target: tag, "[web t={t}] {msg}"),
        }
    }
    Ok(())
}
