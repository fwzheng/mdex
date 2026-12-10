//! 路径安全：自定义 #[tauri::command] 不受 capabilities 约束，凡接受 path 的命令入口都要过 assert_safe_path（BUG-109）。
//!用黑名单而非根白名单：用户可在任意位置存文件、拖入任意来源素材。
//!
//! 从 lib.rs 拆出（改造路线 reports/06 阶段 4，纯搬家，行为未变）。

use std::fs;
use std::path::PathBuf;

/// 敏感目录字面量（S1 加固）。自定义 fs 命令的 path 直接来自前端 webview，一旦发生
/// DOMPurify/marked 等库的 CVE 导致脚本注入，攻击者可把任意路径交给 std::fs 读写删。
/// 这里拒绝 markdown 编辑器正常绝不会触碰的"秘密/持久化/系统"目录，把"webview 脚本执行"
/// 的爆炸半径从"全用户文件系统"收窄到"非敏感路径"。采用黑名单而非根目录白名单：
/// 用户可在任意位置打开/保存 .md、从任意来源拖入图片，无法锁定单一根目录。
pub(crate) fn sensitive_literals() -> Vec<PathBuf> {
    let mut v: Vec<PathBuf> = Vec::new();
    if let Some(home) = std::env::var_os("HOME") {
        let home = PathBuf::from(home);
        for s in [".ssh", ".gnupg", ".aws", ".config/gcloud", ".docker", ".kube",
                  ".config/gh", ".netrc", ".npmrc"] {
            v.push(home.join(s));
        }
        v.push(home.join("Library/LaunchAgents"));
        v.push(home.join("Library/Keychains"));
        v.push(home.join("Library/Cookies"));
    }
    if let Some(appdata) = std::env::var_os("APPDATA") {
        // Windows 启动项（持久化）
        v.push(PathBuf::from(appdata)
            .join("Microsoft/Windows/Start Menu/Programs/Startup"));
    }
    for s in ["/etc", "/private/etc", "/var/db", "/usr", "/sbin", "/bin",
              "/System", "/boot", "/efi", "C:\\Windows", "C:\\Program Files"] {
        v.push(PathBuf::from(s));
    }
    v
}

/// 解析目标用于敏感目录比对的规范路径。目标已存在 → 直接 canonicalize；
/// 目标不存在（新建文件）→ 规范最近的已存在祖先，再把不存在的尾部相对它解析（含 `..` 折叠），
/// 防止 `/Users/z/Documents/../.ssh/id_rsa` 式遍历绕过。
pub(crate) fn safe_candidate(p: &std::path::Path) -> PathBuf {
    use std::path::Component;
    if let Ok(c) = fs::canonicalize(p) {
        return c;
    }
    let comps: Vec<Component> = p.components().collect();
    for split in (1..comps.len()).rev() {
        let ancestor: PathBuf = comps[..split].iter().copied().collect();
        if let Ok(mut resolved) = fs::canonicalize(&ancestor) {
            for comp in comps[split..].iter().copied() {
                match comp {
                    Component::CurDir => {}
                    Component::ParentDir => {
                        resolved.pop();
                    }
                    Component::Normal(s) => resolved.push(s),
                    _ => {} // Prefix/RootDir 不会出现在尾部（祖先已是绝对路径）
                }
            }
            return resolved;
        }
    }
    p.to_path_buf()
}

/// 校验前端传入的路径不在敏感目录内（含符号链接与 `..` 遍历解析后的真实位置）。
pub(crate) fn assert_safe_path(raw: &str) -> Result<(), String> {
    let candidate = safe_candidate(std::path::Path::new(raw));
    for lit in sensitive_literals() {
        if candidate.starts_with(&lit) {
            return Err(format!("拒绝访问受限路径: {raw}"));
        }
        // 敏感目录本身可能是符号链接（如 macOS /etc → /private/etc），用其规范形式再比对一次。
        if let Ok(canon) = fs::canonicalize(&lit) {
            if canon != lit && candidate.starts_with(&canon) {
                return Err(format!("拒绝访问受限路径: {raw}"));
            }
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

        // ---- 路径安全校验（assert_safe_path）：合法另存为/草稿图路径不得被误拒，敏感目录须拒 ----
        #[test]
        fn assert_safe_path_allows_legit_save_paths() {
            let home = std::env::var("HOME").unwrap_or_else(|_| "/Users/test".into());
            let cases = vec![
                "/Users/z/Documents/doc.md".to_string(),
                "/Users/z/Documents/doc_images/pic.png".to_string(),          // 目标图文件夹尚不存在
                "/var/folders/xx/T/mdex_tmp/a.png".to_string(),               // $TMPDIR 草稿(macOS symlink→/private/var)
                format!("{}/Library/Caches/com.mdex.app/mdex_draft_images/1/pic.png", home), // app_cache_dir 草稿
                format!("{}/Documents/my.md", home),
                format!("{}/Desktop/proj/fig.png", home),
                "C:\\Users\\me\\Docs\\img.png".to_string(),
            ];
            for p in &cases {
                assert_eq!(assert_safe_path(p), Ok(()), "误拒合法路径: {}", p);
            }
        }

        #[test]
        fn assert_safe_path_rejects_sensitive() {
            let home = std::env::var("HOME").unwrap_or_else(|_| "/Users/test".into());
            for p in &[
                format!("{}/.ssh/id_rsa", home),
                "/etc/passwd".to_string(),
                format!("{}/.aws/credentials", home),
            ] {
                assert!(assert_safe_path(p).is_err(), "应拒绝却放行: {}", p);
            }
        }
}
