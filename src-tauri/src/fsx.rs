//! 文件系统底层：原子写入、多编码兜底解码、图片 MIME 魔数判定、递归拷贝。
//!
//! 从 lib.rs 拆出（改造路线 reports/06 阶段 4，纯搬家，行为未变）。

use std::fs;

/// 原子写入：写同目录临时文件 <name>.mdex-tmp-<pid> → fsync → rename 覆盖目标（D1）。
/// 同目录保证 rename 在同一文件系统上（POSIX 原子；Windows std::fs::rename 内部用
/// MoveFileEx(REPLACE_EXISTING)）。崩溃/断电/磁盘满时，要么旧文件完好、要么新文件完整，
/// 绝不出现 truncate-write 那种半截写入导致原内容丢失。
pub(crate) fn atomic_write(path: &std::path::Path, bytes: &[u8]) -> std::io::Result<()> {
    use std::io::Write;
    let parent = path
        .parent()
        .ok_or_else(|| std::io::Error::new(std::io::ErrorKind::InvalidInput, "路径无父目录"))?;
    let file_name = path
        .file_name()
        .ok_or_else(|| std::io::Error::new(std::io::ErrorKind::InvalidInput, "路径无文件名"))?;
    let tmp_name = {
        let mut s = std::ffi::OsString::from(file_name);
        s.push(format!(".mdex-tmp-{}", std::process::id()));
        s
    };
    let tmp_path = parent.join(&tmp_name);
    // 写 + 落盘。若中途失败，清理临时文件后向上传播错误（目标文件保持原样）。
    if let Err(e) = (|| -> std::io::Result<()> {
        let mut f = std::fs::File::create(&tmp_path)?;
        f.write_all(bytes)?;
        f.sync_all()?;
        drop(f);
        Ok(())
    })() {
        let _ = std::fs::remove_file(&tmp_path);
        return Err(e);
    }
    // 原子替换。失败则清理临时文件。
    if let Err(e) = std::fs::rename(&tmp_path, path) {
        let _ = std::fs::remove_file(&tmp_path);
        return Err(e);
    }
    Ok(())
}

/// 把字节解码为字符串：UTF-8 优先；失败按 BOM/编码兜底；并剥前导 BOM（D6）。
///
/// - UTF-8 BOM / 无 BOM 的合法 UTF-8 → UTF-8
/// - UTF-16 LE/BE BOM → encoding_rs 解码
/// - 非 UTF-8 → 先试 GBK（中文环境最常见的传统编码），无 U+FFFD 即采用；
///   否则退回 windows-1252（每个字节都有码位，永不失败、不丢字节）。
///
/// 保证任意文件都能打开编辑（保存时统一以 UTF-8 落盘）。
pub(crate) fn decode_bytes_lossless(bytes: &[u8]) -> String {
    match bytes {
        [0xEF, 0xBB, 0xBF, rest @ ..] => return String::from_utf8_lossy(rest).into_owned(),
        [0xFE, 0xFF, rest @ ..] => {
            return encoding_rs::UTF_16BE.decode_without_bom_handling(rest).0.into_owned()
        }
        [0xFF, 0xFE, rest @ ..] => {
            return encoding_rs::UTF_16LE.decode_without_bom_handling(rest).0.into_owned()
        }
        _ => {}
    }
    if let Ok(s) = std::str::from_utf8(bytes) {
        return s.to_string();
    }
    let gbk = encoding_rs::GBK.decode_without_bom_handling(bytes).0;
    if !gbk.contains('\u{FFFD}') {
        return gbk.into_owned();
    }
    encoding_rs::WINDOWS_1252
        .decode_without_bom_handling(bytes)
        .0
        .into_owned()
}

/// 读取文本文件（UTF-8 优先 + 编码兜底 + 去 BOM）。
pub(crate) fn read_text_lossless(path: &std::path::Path) -> std::io::Result<String> {
    let bytes = std::fs::read(path)?;
    Ok(decode_bytes_lossless(&bytes))
}

/// 仅当判定为真实图片时返回其 MIME；否则 None（S1）。
/// 二进制 magic bytes 优先（防止把 `.png` 后缀的 `/etc/passwd` 当图片读出 base64）；
/// SVG/ICO/TIFF 无可靠二进制 magic，按扩展名白名单认定。
pub(crate) fn detect_image_mime(path: &std::path::Path, bytes: &[u8]) -> Option<&'static str> {
    // AVIF/HEIF（ISOBMFF）：[size 4B]["ftyp"][brand]——brand 在偏移 8。
    if bytes.len() >= 12 && &bytes[4..8] == b"ftyp"
        && matches!(&bytes[8..12], b"avif" | b"avis" | b"mif1" | b"heic" | b"heix")
    {
        return Some("image/avif");
    }
    let by_magic = match bytes {
        [0x89, b'P', b'N', b'G', ..] => Some("image/png"),
        [0xFF, 0xD8, 0xFF, ..] => Some("image/jpeg"),
        [0x47, b'I', b'F', 0x38, ..] => Some("image/gif"),
        [b'R', b'I', b'F', b'F', ..]
            if bytes.len() >= 12 && &bytes[8..12] == b"WEBP" =>
        {
            Some("image/webp")
        }
        [b'B', b'M', ..] => Some("image/bmp"),
        _ => None,
    };
    if let Some(m) = by_magic {
        return Some(m);
    }
    let ext = path
        .extension()
        .and_then(|e| e.to_str())
        .map(|s| s.to_ascii_lowercase())
        .unwrap_or_default();
    match ext.as_str() {
        "svg" => Some("image/svg+xml"),
        "ico" => Some("image/x-icon"),
        "tif" | "tiff" => Some("image/tiff"),
        "avif" | "heic" => Some("image/avif"),
        _ => None,
    }
}

// 递归复制目录（move_dir 跨文件系统时用）。任何文件复制失败都向上传播（D2）：
// 调用方（move_dir）据此决定是否删源——绝不能在复制吞错后还删源，否则丢数据。
pub(crate) fn copy_dir_recursive(from: &std::path::Path, to: &std::path::Path) -> std::io::Result<()> {
    fs::create_dir_all(to)?;
    for entry in fs::read_dir(from)? {
        let e = entry?;
        let p = e.path();
        let dest = to.join(e.file_name());
        if p.is_dir() {
            copy_dir_recursive(&p, &dest)?;
        } else {
            fs::copy(&p, &dest)?;
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::tempdir;

        #[test]
        fn atomic_write_creates_file_and_leaves_no_tmp() {
            let dir = tempdir().unwrap();
            let target = dir.path().join("a.md");
            atomic_write(&target, b"hello").unwrap();
            assert_eq!(fs::read_to_string(&target).unwrap(), "hello");
            // 成功后目录里只剩目标文件，无 .mdex-tmp-* 残留
            let entries: Vec<String> = fs::read_dir(dir.path())
                .unwrap()
                .filter_map(|e| e.ok())
                .map(|e| e.file_name().into_string().unwrap_or_default())
                .collect();
            assert_eq!(entries, vec!["a.md".to_string()]);
        }

        #[test]
        fn atomic_write_replaces_existing() {
            let dir = tempdir().unwrap();
            let target = dir.path().join("a.md");
            fs::write(&target, "old").unwrap();
            atomic_write(&target, b"new content").unwrap();
            assert_eq!(fs::read_to_string(&target).unwrap(), "new content");
        }

        #[test]
        fn atomic_write_failed_target_untouched() {
            // 写到不存在的父目录 → 失败，且不产生残留临时文件
            let dir = tempdir().unwrap();
            let target = dir.path().join("nope").join("a.md");
            assert!(atomic_write(&target, b"x").is_err());
            assert!(!dir.path().join("nope").exists());
        }

        #[test]
        fn decode_utf8_plain() {
            assert_eq!(decode_bytes_lossless("你好".as_bytes()), "你好");
        }

        #[test]
        fn decode_utf8_bom_stripped() {
            let mut b = vec![0xEF, 0xBB, 0xBF];
            b.extend_from_slice(b"hi");
            assert_eq!(decode_bytes_lossless(&b), "hi");
        }

        #[test]
        fn decode_gbk() {
            // "中文" 的 GBK 编码：中=D6D0, 文=CEC4
            assert_eq!(decode_bytes_lossless(&[0xD6, 0xD0, 0xCE, 0xC4]), "中文");
        }

        #[test]
        fn decode_utf16le_bom() {
            // BOM FF FE + 'A','B' 的 UTF-16LE
            let b = [0xFF, 0xFE, b'A', 0x00, b'B', 0x00];
            assert_eq!(decode_bytes_lossless(&b), "AB");
        }

        #[test]
        fn decode_windows1252_fallback_never_fails() {
            // 单字节 0xFF：UTF-8 非法、GBK 也非法（U+FFFD）→ 退回 windows-1252 → ÿ (U+00FF)
            assert_eq!(decode_bytes_lossless(&[0xFF]), "\u{00FF}");
        }

        #[test]
        fn detect_png_by_magic_even_with_wrong_ext() {
            // 扩展名故意非 png，但 magic 命中 PNG → 认定为 png（防 /etc/passwd 伪装的核心）
            let png = [0x89, b'P', b'N', b'G', 0x0D, 0x0A, 0x1A, 0x0A];
            assert_eq!(
                detect_image_mime(std::path::Path::new("x.dat"), &png),
                Some("image/png")
            );
        }

        #[test]
        fn detect_non_image_text_rejected() {
            // 纯文本、无图片扩展名 → None（堵 <img src="/etc/passwd">）
            assert_eq!(
                detect_image_mime(std::path::Path::new("passwd"), b"root:x:0:0\n"),
                None
            );
        }

        #[test]
        fn detect_svg_by_extension() {
            assert_eq!(
                detect_image_mime(std::path::Path::new("d.svg"), b"<svg/>"),
                Some("image/svg+xml")
            );
        }

        #[test]
        fn detect_avif_by_ftyp_magic() {
            // AVIF: [size]["ftyp"]["avif"…]
            let avif = [0x00, 0x00, 0x00, 0x20, b'f', b't', b'y', b'p', b'a', b'v', b'i', b'f'];
            assert_eq!(
                detect_image_mime(std::path::Path::new("x.avif"), &avif),
                Some("image/avif")
            );
        }

        #[test]
        fn copy_dir_recursive_copies_tree() {
            let dir = tempdir().unwrap();
            let from = dir.path().join("from");
            let to = dir.path().join("to");
            fs::create_dir_all(from.join("sub")).unwrap();
            fs::write(from.join("a.txt"), "a").unwrap();
            fs::write(from.join("sub").join("b.txt"), "b").unwrap();
            copy_dir_recursive(&from, &to).unwrap();
            assert_eq!(fs::read_to_string(to.join("a.txt")).unwrap(), "a");
            assert_eq!(fs::read_to_string(to.join("sub").join("b.txt")).unwrap(), "b");
        }
}
