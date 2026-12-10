//! 文件读写类 Tauri 命令：打开 / 保存 / 另存为 / 目录操作 / 图片读取 / 应用信息。
//!
//! 从 lib.rs 拆出（改造路线 reports/06 阶段 4，纯搬家，行为未变）。

use crate::path_guard::assert_safe_path;
use tauri::Manager;
use crate::fsx::{atomic_write, read_text_lossless, detect_image_mime, copy_dir_recursive};
use crate::state::LoadedFile;
use std::fs;
use std::path::PathBuf;
use tauri_plugin_dialog::DialogExt;
use base64::Engine as _;

/// 弹出原生「打开文件」对话框，读取选中的 Markdown 文件内容。
/// 注意：必须用异步 pick_file(回调) + oneshot。若用 blocking_pick_file，会阻塞调用线程，
/// 而 macOS 的 NSOpenPanel 又必须在主线程跑模态 → 互相等待 → 整窗卡死（海滩球）。
#[tauri::command]
pub(crate) async fn pick_and_read(app: tauri::AppHandle) -> Result<Option<LoadedFile>, String> {
    let (tx, rx) = tokio::sync::oneshot::channel();
    app.dialog()
        .file()
        .add_filter("Markdown", &["md", "markdown", "txt"])
        .add_filter("HTML", &["html", "htm"])
        .add_filter("所有文件", &["*"])
        .pick_file(move |file_path| {
            let _ = tx.send(file_path);
        });
    let picked = rx.await.map_err(|e| e.to_string())?;
    match picked {
        Some(file_path) => {
            let path: PathBuf = file_path.into_path().map_err(|e| e.to_string())?;
            let content = read_text_lossless(&path).map_err(|e| format!("读取失败: {e}"))?;
            let name = path
                .file_name()
                .map(|n| n.to_string_lossy().into_owned())
                .unwrap_or_else(|| "未命名.md".to_string());
            Ok(Some(LoadedFile {
                name,
                path: path.to_string_lossy().into_owned(),
                content,
            }))
        }
        None => Ok(None), // 用户取消
    }
}

/// 弹出原生「打开 .bib 文献库」对话框，读取 BibTeX 文件内容（供前端渲染 [@key] 引用与参考文献表）。
/// 同样用异步回调 + oneshot，避免阻塞主线程（与 pick_and_read 同一模式）。
#[tauri::command]
pub(crate) async fn pick_and_read_bib(app: tauri::AppHandle) -> Result<Option<LoadedFile>, String> {
    let (tx, rx) = tokio::sync::oneshot::channel();
    app.dialog()
        .file()
        .add_filter("BibTeX", &["bib"])
        .add_filter("所有文件", &["*"])
        .pick_file(move |file_path| {
            let _ = tx.send(file_path);
        });
    let picked = rx.await.map_err(|e| e.to_string())?;
    match picked {
        Some(file_path) => {
            let path: PathBuf = file_path.into_path().map_err(|e| e.to_string())?;
            let content = read_text_lossless(&path).map_err(|e| format!("读取失败: {e}"))?;
            let name = path
                .file_name()
                .map(|n| n.to_string_lossy().into_owned())
                .unwrap_or_else(|| "references.bib".to_string());
            Ok(Some(LoadedFile {
                name,
                path: path.to_string_lossy().into_owned(),
                content,
            }))
        }
        None => Ok(None), // 用户取消
    }
}

/// 弹出原生「另存为」对话框，将内容写入用户选择的位置（同样用异步回调，避免阻塞死锁）。
/// 返回写入的完整路径（前端据此更新标签的路径/文件名）；用户取消则返回 None。
/// 仅用于 Markdown 源文件保存（保存 / 关闭前保存的回退路径）。
#[tauri::command]
pub(crate) async fn save_as(
    app: tauri::AppHandle,
    content: String,
    default_name: Option<String>,
) -> Result<Option<String>, String> {
    let (tx, rx) = tokio::sync::oneshot::channel();
    app.dialog()
        .file()
        .add_filter("Markdown", &["md", "markdown"])
        .set_file_name(&default_name.unwrap_or_else(|| "未命名.md".to_string()))
        .save_file(move |file_path| {
            let _ = tx.send(file_path);
        });
    let picked = rx.await.map_err(|e| e.to_string())?;
    match picked {
        Some(file_path) => {
            let path: PathBuf = file_path.into_path().map_err(|e| e.to_string())?;
            atomic_write(&path, content.as_bytes()).map_err(|e| format!("写入失败: {e}"))?;
            Ok(Some(path.to_string_lossy().into_owned()))
        }
        None => Ok(None), // 用户取消
    }
}

/// 「另存为」多格式：仅弹出对话框选择路径，不写文件。前端先通过自绘弹窗选好格式，
/// 再以 `format`（"md" | "pdf" | "tex"）调用本命令：按格式设置单一过滤器与默认扩展名。
/// 注意：macOS 的 NSSavePanel 不会显示「文件格式」下拉，故格式选择放在前端弹窗完成，
/// 这里只负责按已选格式约束扩展名并返回路径。
#[tauri::command]
pub(crate) async fn pick_save_path(
    app: tauri::AppHandle,
    default_name: Option<String>,
    format: Option<String>,
) -> Result<Option<String>, String> {
    let fmt = format.as_deref().unwrap_or("md");
    let (label, ext): (&str, &str) = match fmt {
        "pdf" => ("PDF", "pdf"),
        "tex" => ("LaTeX", "tex"),
        "html" => ("HTML", "html"),
        _ => ("Markdown", "md"),
    };
    // 默认文件名去掉旧扩展名，再补当前格式扩展名，避免叠加成 a.md.pdf
    let mut name = default_name.unwrap_or_else(|| "未命名".to_string());
    for bad in &["md", "markdown", "tex", "pdf", "html", "htm", "txt"] {
        let with_dot = format!(".{}", bad);
        if name.to_lowercase().ends_with(&with_dot) {
            name.truncate(name.len() - with_dot.len());
            break;
        }
    }
    name.push('.');
    name.push_str(ext);

    let (tx, rx) = tokio::sync::oneshot::channel();
    app.dialog()
        .file()
        .add_filter(label, &[ext])
        .set_file_name(&name)
        .save_file(move |file_path| {
            let _ = tx.send(file_path);
        });
    let picked = rx.await.map_err(|e| e.to_string())?;
    match picked {
        Some(file_path) => {
            let path: PathBuf = file_path.into_path().map_err(|e| e.to_string())?;
            Ok(Some(path.to_string_lossy().into_owned()))
        }
        None => Ok(None), // 用户取消
    }
}

/// 按完整路径写入二进制（用于 PDF、粘贴图片落盘等）。data 为 base64 编码的字节。
/// 自动创建父目录（粘贴图片写到 markdown_images/ 时父目录可能不存在）。
/// async + spawn_blocking：大 PDF/图片（数十 MB）的 base64 解码 + fsync 走阻塞线程池，
/// 不占主线程（Tauri v2 sync 命令内联主线程执行，会造成 UI 卡顿）。
#[tauri::command]
pub(crate) async fn write_bytes_at(path: String, data: String) -> Result<(), String> {
    assert_safe_path(&path)?;
    tokio::task::spawn_blocking(move || {
        let bytes = base64::engine::general_purpose::STANDARD
            .decode(data)
            .map_err(|e| format!("解码失败: {e}"))?;
        if let Some(parent) = std::path::Path::new(&path).parent() {
            let _ = fs::create_dir_all(parent); // 父目录已存在时为 no-op
        }
        atomic_write(std::path::Path::new(&path), &bytes).map_err(|e| format!("写入失败: {e}"))
    })
    .await
    .map_err(|e| format!("任务失败: {e}"))?
}

/// 草稿（未保存文档）粘贴图片的临时目录基址：<app_cache_dir>/mdex_draft_images（自动创建）。
/// 每个草稿在其下用 tab.id 子目录区分。保存时由 move_dir 迁移到文档目录下的 <文件名>_images。
#[tauri::command]
pub(crate) fn draft_images_base(app: tauri::AppHandle) -> Result<String, String> {
    let base = app
        .path()
        .app_cache_dir()
        .unwrap_or_else(|_| std::env::temp_dir().join("mdex"))
        .join("mdex_draft_images");
    fs::create_dir_all(&base).map_err(|e| format!("创建目录失败: {e}"))?;
    Ok(base.to_string_lossy().into_owned())
}

/// 把内置应用图标(32x32 PNG)写到缓存目录 mdex_icon.png 并返回绝对路径。
/// MDeX 示例文档的图片引用占位 @ICON@ 会解析到此路径——草稿无目录、相对路径不渲染(见前端 resolveImages)，
/// 故示例图标须用绝对路径。已存在则跳过，避免每次启动重写。
#[tauri::command]
pub(crate) fn app_icon_path(app: tauri::AppHandle) -> Result<String, String> {
    let dir = app
        .path()
        .app_cache_dir()
        .unwrap_or_else(|_| std::env::temp_dir().join("mdex"));
    let _ = fs::create_dir_all(&dir);
    let p = dir.join("mdex_icon.png");
    if !p.exists() {
        fs::write(&p, include_bytes!("../icons/32x32.png"))
            .map_err(|e| format!("写入图标失败: {e}"))?;
    }
    Ok(p.to_string_lossy().into_owned())
}

/// 移动目录：同文件系统 fs::rename（原子、快）；跨文件系统则递归复制后删源。
/// 用于草稿保存时把临时图片目录迁移到文档目录下的 <文件名>_images。
/// async + spawn_blocking：跨卷递归复制大图片目录耗时，走阻塞线程池防 UI 卡顿。
#[tauri::command]
pub(crate) async fn move_dir(from: String, to: String) -> Result<(), String> {
    assert_safe_path(&from)?;
    assert_safe_path(&to)?;
    tokio::task::spawn_blocking(move || {
        let from_p = std::path::Path::new(&from);
        let to_p = std::path::Path::new(&to);
        if !from_p.exists() {
            return Ok(()); // 源不存在（无图片落盘）→ 视为成功
        }
        if fs::rename(from_p, to_p).is_ok() {
            return Ok(()); // 同文件系统：直接重命名
        }
        // 跨文件系统：递归复制后删源
        fs::create_dir_all(to_p).map_err(|e| format!("创建目录失败: {e}"))?;
        copy_dir_recursive(from_p, to_p).map_err(|e| format!("复制失败: {e}"))?;
        let _ = fs::remove_dir_all(from_p); // 删源失败不致命（目标已就绪）
        Ok(())
    })
    .await
    .map_err(|e| format!("任务失败: {e}"))?
}

/// 删除目录（递归）。用于关闭未保存草稿时清理其临时图片目录。
/// async + spawn_blocking：目录树可大，走阻塞线程池防 UI 卡顿。
#[tauri::command]
pub(crate) async fn remove_dir(path: String) -> Result<(), String> {
    assert_safe_path(&path)?;
    tokio::task::spawn_blocking(move || {
        let p = std::path::Path::new(&path);
        if p.exists() {
            fs::remove_dir_all(p).map_err(|e| format!("删除失败: {e}"))?;
        }
        Ok(())
    })
    .await
    .map_err(|e| format!("任务失败: {e}"))?
}

/// 路径是否存在（文件或目录）。用于另存为时检测目标图片文件夹重名。
#[tauri::command]
pub(crate) fn path_exists(path: String) -> bool {
    std::path::Path::new(&path).exists()
}

/// 返回文件最后修改时间（Unix 秒）。不存在/无法访问返回 None。
/// 外部修改检测（D8）：前端打开时记录、保存前比对——文件被外部程序改过则提示，
/// 不静默覆盖。秒级精度匹配 HFS+/FAT 等常见文件系统粒度，避免亚秒级误报。
#[tauri::command]
pub(crate) fn file_mtime(path: String) -> Option<u64> {
    std::fs::metadata(&path)
        .ok()
        .and_then(|m| m.modified().ok())
        .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
        .map(|d| d.as_secs())
}

/// 递归复制目录（不删源）。用于「另存为」把图片文件夹拷一份到目标（保留原件）。
/// async + spawn_blocking：整目录复制耗时，走阻塞线程池防 UI 卡顿。
#[tauri::command]
pub(crate) async fn copy_dir(from: String, to: String) -> Result<(), String> {
    assert_safe_path(&from)?;
    assert_safe_path(&to)?;
    tokio::task::spawn_blocking(move || {
        let from_p = std::path::Path::new(&from);
        let to_p = std::path::Path::new(&to);
        if !from_p.exists() {
            return Ok(()); // 源不存在（无图片）→ 视为成功
        }
        copy_dir_recursive(from_p, to_p).map_err(|e| format!("复制失败: {e}"))
    })
    .await
    .map_err(|e| format!("任务失败: {e}"))?
}

/// 复制单个文件（自动建父目录）。用于「另存为」拷贝文档目录下的散图。
/// async + spawn_blocking：散图可大，走阻塞线程池防 UI 卡顿。
#[tauri::command]
pub(crate) async fn copy_file(from: String, to: String) -> Result<(), String> {
    assert_safe_path(&from)?;
    assert_safe_path(&to)?;
    tokio::task::spawn_blocking(move || {
        let from_p = std::path::Path::new(&from);
        let to_p = std::path::Path::new(&to);
        if !from_p.exists() {
            return Ok(());
        }
        if let Some(parent) = to_p.parent() {
            let _ = fs::create_dir_all(parent);
        }
        fs::copy(from_p, to_p).map_err(|e| format!("复制失败: {e}"))?;
        Ok(())
    })
    .await
    .map_err(|e| format!("任务失败: {e}"))?
}

/// 按完整路径读取（用于「最近打开」等场景）。UTF-8 优先 + 编码兜底 + 去 BOM（D6）。
/// async + spawn_blocking：大文档（MB 级）读取 + 编码探测走阻塞线程池防 UI 卡顿。
#[tauri::command]
pub(crate) async fn read_file_at(path: String) -> Result<String, String> {
    assert_safe_path(&path)?;
    tokio::task::spawn_blocking(move || {
        read_text_lossless(std::path::Path::new(&path)).map_err(|e| format!("读取失败: {e}"))
    })
    .await
    .map_err(|e| format!("任务失败: {e}"))?
}

/// 工作区（Phase 1b）：选文件夹（原生对话框）。用户取消返回 None。
#[tauri::command]
pub(crate) async fn pick_folder(app: tauri::AppHandle) -> Result<Option<String>, String> {
    let (tx, rx) = tokio::sync::oneshot::channel();
    app.dialog().file().pick_folder(move |file_path| {
        let _ = tx.send(file_path);
    });
    let picked = rx.await.map_err(|e| e.to_string())?;
    match picked {
        Some(file_path) => {
            let path: PathBuf = file_path.into_path().map_err(|e| e.to_string())?;
            Ok(Some(path.to_string_lossy().into_owned()))
        }
        None => Ok(None),
    }
}

/// 工作区：枚举单层目录（文件树懒加载——展开才枚举子目录，大 vault 不全量扫）。
/// 只返回 .md/.markdown/.html 与子目录（隐藏目录 .xxx、node_modules、.git 跳过）。
/// 条目：{name, path, isDir}，目录在前、按名排序（自然序，中文按 Unicode 码点）。
#[tauri::command]
pub(crate) fn list_dir(dir: String) -> Result<Vec<serde_json::Value>, String> {
    let p = std::path::Path::new(&dir);
    if !p.is_dir() {
        return Err(format!("不是目录: {dir}"));
    }
    let mut dirs: Vec<(String, String)> = Vec::new();
    let mut files: Vec<(String, String)> = Vec::new();
    let entries = fs::read_dir(p).map_err(|e| format!("读取目录失败: {e}"))?;
    for entry in entries.flatten() {
        let name = entry.file_name().to_string_lossy().into_owned();
        if name.starts_with('.') {
            continue;
        }
        let path = entry.path();
        let is_dir = entry.file_type().map(|t| t.is_dir()).unwrap_or(false);
        if is_dir {
            // 常见非内容目录跳过（对齐 Obsidian 习惯）
            if name == "node_modules" || name == "__pycache__" || name == "target" {
                continue;
            }
            dirs.push((name, path.to_string_lossy().into_owned()));
        } else {
            let lower = name.to_lowercase();
            if lower.ends_with(".md") || lower.ends_with(".markdown") || lower.ends_with(".html") || lower.ends_with(".htm") {
                files.push((name, path.to_string_lossy().into_owned()));
            }
        }
    }
    dirs.sort_by(|a, b| a.0.cmp(&b.0));
    files.sort_by(|a, b| a.0.cmp(&b.0));
    let mut out = Vec::with_capacity(dirs.len() + files.len());
    for (name, path) in dirs {
        out.push(serde_json::json!({ "name": name, "path": path, "isDir": true }));
    }
    for (name, path) in files {
        out.push(serde_json::json!({ "name": name, "path": path, "isDir": false }));
    }
    Ok(out)
}

/// 按完整路径写入（原子写，D1）。
/// async + spawn_blocking：atomic_write 含 fsync，大文档落盘走阻塞线程池防 UI 卡顿。
#[tauri::command]
pub(crate) async fn write_file_at(path: String, content: String) -> Result<(), String> {
    assert_safe_path(&path)?;
    tokio::task::spawn_blocking(move || {
        atomic_write(std::path::Path::new(&path), content.as_bytes())
            .map_err(|e| format!("写入失败: {e}"))
    })
    .await
    .map_err(|e| format!("任务失败: {e}"))?
}

/// 读取本地图片并以 data URL 返回（仅图片，S1）。
/// 用于渲染 markdown 中引用的本地相对路径图片（前端按 .md 所在目录拼绝对路径后调用）。
/// 仅当判定为真实图片（magic bytes 优先 + 扩展名白名单）才返回 data:image/* URL，
/// 否则返回错误——防止构造 <img src="/etc/passwd"> 把任意可读文件以 base64 读进预览/导出。
/// async + spawn_blocking：大图（数十 MB）读取 + base64 编码走阻塞线程池，防 UI 卡顿。
#[tauri::command]
pub(crate) async fn read_image_data_url(path: String) -> Result<String, String> {
    tokio::task::spawn_blocking(move || {
        let canon = fs::canonicalize(&path).map_err(|e| format!("无法访问 {path}: {e}"))?;
        let bytes = fs::read(&canon).map_err(|e| format!("读取失败: {e}"))?;
        let mime = detect_image_mime(&canon, &bytes)
            .ok_or_else(|| format!("不支持的图片格式: {}", canon.display()))?;
        // 拼进预分配的 String（#性能8）：原 format!("data:{mime};base64,{b64}") 不预分配，
        // 写入时会多次 realloc 并整体拷贝 base64 段（大图可达数十 MB）。这里一次到位，省拷贝。
        let b64 = base64::engine::general_purpose::STANDARD.encode(&bytes);
        let mut url = String::with_capacity(5 + mime.len() + 8 + b64.len()); // "data:" + mime + ";base64," + b64
        url.push_str("data:");
        url.push_str(mime);
        url.push_str(";base64,");
        url.push_str(&b64);
        Ok(url)
    })
    .await
    .map_err(|e| format!("任务失败: {e}"))?
}

/// 返回应用版本号（编译期取自 Cargo.toml 的 CARGO_PKG_VERSION）。
/// 供帮助文档等处动态显示版本，避免把版本号写死在多语言文案里、升级时漏改。
#[tauri::command]
pub(crate) fn app_version() -> String {
    env!("CARGO_PKG_VERSION").to_string()
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::tempdir;

        #[test]
        fn file_mtime_present_and_absent() {
            // D8：存在文件返回 Some，不存在返回 None。
            let dir = tempdir().unwrap();
            let f = dir.path().join("x.md");
            assert_eq!(file_mtime(f.to_string_lossy().into_owned()), None); // 尚未创建
            std::fs::write(&f, "hi").unwrap();
            assert!(file_mtime(f.to_string_lossy().into_owned()).is_some());
        }
}
