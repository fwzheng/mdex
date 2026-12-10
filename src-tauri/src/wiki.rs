//! 工作区跨文件索引：扫描 wiki 页、生成示例、解析文档内相对链接。
//!
//! 从 lib.rs 拆出（改造路线 reports/06 阶段 4，纯搬家，行为未变）。

use crate::fsx::read_text_lossless;
use std::fs;
use std::path::PathBuf;

/// 工作区：全 vault wikilink 索引（反向链接用）。异步命令跑 Tokio worker，不阻塞 UI。
/// 递归收集所有 .md/.markdown 的 [[目标]]（行级正则，与前端 scanWikilinks 语法一致：
/// 排除 ![[嵌入]] / \[[ / [[[ / [[x]](url)；# 开头 heading 链接不计入跨文件索引），
/// 返回 { files: [{path, mtime}], links: [{src, target, alias}] }——links 供反链查询，
/// files 的 mtime 供前端做增量重扫（只重读变化的文件）。
#[tauri::command]
pub(crate) async fn scan_wiki_index(root: String) -> Result<serde_json::Value, String> {
    let root_p = std::path::PathBuf::from(&root);
    if !root_p.is_dir() {
        return Err(format!("不是目录: {root}"));
    }
    // 递归收集 md 文件（隐藏目录/node_modules 等跳过，与 list_dir 规则一致）
    fn collect_md(dir: &std::path::Path, out: &mut Vec<PathBuf>) {
        let entries = match fs::read_dir(dir) {
            Ok(e) => e,
            Err(_) => return,
        };
        for entry in entries.flatten() {
            let name = entry.file_name().to_string_lossy().into_owned();
            if name.starts_with('.') || name == "node_modules" || name == "__pycache__" || name == "target" {
                continue;
            }
            let path = entry.path();
            if entry.file_type().map(|t| t.is_dir()).unwrap_or(false) {
                collect_md(&path, out);
            } else {
                let lower = name.to_lowercase();
                if lower.ends_with(".md") || lower.ends_with(".markdown") {
                    out.push(path);
                }
            }
        }
    }
    let md_files = tokio::task::spawn_blocking(move || {
        let mut files = Vec::new();
        collect_md(&root_p, &mut files);
        files
    })
    .await
    .map_err(|e| e.to_string())?;

    // 行级正则抽 [[目标]]（与前端 scanWikilinks 同款语境排斥；(?!\() 需 look-ahead，用手写扫描替代）
    fn extract_links(text: &str) -> Vec<(String, Option<String>)> {
        let mut links = Vec::new();
        let bytes: Vec<char> = text.chars().collect();
        let n = bytes.len();
        let mut i = 0;
        while i + 1 < n {
            if bytes[i] == '[' && bytes[i + 1] == '[' {
                // 语境排斥：前一个字符是 '!' 或 '[' 或 '\' → 不是 wikilink
                if i > 0 {
                    let prev = bytes[i - 1];
                    if prev == '!' || prev == '[' || prev == '\\' {
                        i += 2;
                        continue;
                    }
                }
                // 找 "]]"（单行内，不许换行——与前端 [^\n] 一致）
                let start = i + 2;
                let mut j = start;
                let mut close = None;
                while j < n && bytes[j] != '\n' {
                    if bytes[j] == ']' && j + 1 < n && bytes[j + 1] == ']' {
                        close = Some(j);
                        break;
                    }
                    if bytes[j] == '[' {
                        break; // 内层 [ → 非法（与前端 [^\[\]] 一致）
                    }
                    j += 1;
                }
                if let Some(end) = close {
                    let inner: String = bytes[start..end].iter().collect();
                    // 排斥 [[x]](url)：紧跟 '('
                    let after = end + 2;
                    if after < n && bytes[after] == '(' {
                        i = after;
                        continue;
                    }
                    // 拆 |别名
                    let (target, alias) = match inner.find('|') {
                        Some(p) => (inner[..p].trim().to_string(), Some(inner[p + 1..].trim().to_string())),
                        None => (inner.trim().to_string(), None),
                    };
                    if !target.is_empty() && !target.starts_with('#') {
                        links.push((target, alias.filter(|a| !a.is_empty())));
                    }
                    i = after;
                } else {
                    i += 2;
                }
            } else {
                i += 1;
            }
        }
        links
    }

    let root_path = std::path::PathBuf::from(&root);
    let mut files = Vec::with_capacity(md_files.len());
    let mut links = Vec::new();
    for f in &md_files {
        let mtime = f
            .metadata()
            .and_then(|m| m.modified())
            .ok()
            .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
            .map(|d| d.as_secs())
            .unwrap_or(0);
        let text = match read_text_lossless(f) {
            Ok(t) => t,
            Err(_) => continue, // 读不了的文件跳过（不阻断整库索引）
        };
        let src = match f.strip_prefix(&root_path) {
            Ok(rel) => rel.to_string_lossy().replace('\\', "/"),
            Err(_) => f.to_string_lossy().into_owned(),
        };
        for (target, alias) in extract_links(&text) {
            links.push(serde_json::json!({ "src": src, "target": target, "alias": alias }));
        }
        files.push(serde_json::json!({ "path": src, "mtime": mtime }));
    }
    Ok(serde_json::json!({ "files": files, "links": links }))
}

/// 工作区「Wikilink 示例」：在系统临时目录写一份完整示例 vault（多文件），返回其根路径。
/// 前端随后 openWorkspace(root) 显示侧栏、openPath 打开入口文件——跨文件 [[页面]] 链接
/// 与反向链接因此真正可用（单文件示例无法演示 vault）。每次调用覆盖重写，内容保持最新。
/// 示例文件内容硬编码中文（演示文档，非 UI 文案，无需多语言）。
#[tauri::command]
pub(crate) fn create_wiki_example() -> Result<String, String> {
    let base = std::env::temp_dir().join("mdex-wiki-example");
    fs::create_dir_all(&base).map_err(|e| format!("创建示例目录失败: {e}"))?;
    let files: [(&str, &str); 4] = [
        (
            "wiki-example.md",
            r#"# Wikilink 工作区示例

本示例已自动建立一个 vault（含多个 Markdown 文件）。左侧侧栏显示文件树与反向链接。

## 文档内跳转

点下面的链接，编辑器光标会跳到对应标题、预览滚到该标题：

- 跳到「[[#核心概念]]」
- 带别名的写法：[[#核心概念|看这里]]

## 跨文件链接（点击在新标签打开）

- [[术语表]]（同目录）
- [[注意力机制]]（子目录）

## 反向链接

打开侧栏「反链」页签，可看到哪些文件链接到当前文件。也可以打开「笔记/ideas」，它链接回本文件。

## 语法排斥（不会被误伤）

- `![[image.png]]` 嵌入语法原样透传
- [[示例]](https://example.com) 是 markdown 链接，不受影响
- `\[[不是链接]]` 转义后不解析

## 核心概念

这是 `[[#核心概念]]` 跳转的目标标题。点击上面的链接会回到这里。
"#,
        ),
        (
            "术语表.md",
            r#"# 术语表

一些 LLM Wiki 常用术语。

## 注意力机制

见 [[注意力机制]]。

返回：[[wiki-example|入口]]
"#,
        ),
        (
            "概念/注意力机制.md",
            r#"# 注意力机制

Transformer 模型的核心组件，用于让模型在生成时关注输入的不同部分。

相关：[[术语表]]

返回：[[wiki-example|入口]]
"#,
        ),
        (
            "笔记/ideas.md",
            r#"# 想法

- 用 wikilink 把知识组织成网状结构
- 从 [[wiki-example|入口文档]] 了解完整功能

相关：[[术语表]]
"#,
        ),
    ];
    for (rel, content) in files {
        let p = base.join(rel);
        if let Some(parent) = p.parent() {
            fs::create_dir_all(parent).map_err(|e| format!("创建目录失败: {e}"))?;
        }
        fs::write(&p, content).map_err(|e| format!("写入失败: {e}"))?;
    }
    Ok(base.to_string_lossy().into_owned())
}

/// 解析 Markdown 内的链接（相对 base_dir 或绝对），返回指向【已存在文件】的规范路径；
/// 目录(如 `./`)、失效链接、带协议(http/mailto/...)、锚点(#x) 一律返回 None。
/// 用于「渲染区点链接 → 新标签页打开」，避免误把目录/外链当文件打开后替换当前文档。
#[tauri::command]
pub(crate) fn resolve_doc_link(base_dir: String, href: String) -> Option<String> {
    use std::path::PathBuf;
    let href = href.trim();
    if href.is_empty() || href.starts_with('#') || href.contains("://") {
        return None;
    }
    let href = href.strip_prefix("file://").unwrap_or(href);
    let pb = PathBuf::from(href);
    let abs = if pb.is_absolute() {
        PathBuf::from(href)
    } else {
        PathBuf::from(&base_dir).join(href)
    };
    // canonicalize 顺便消解 `./`、`../`、符号链接；不存在则 None
    match abs.canonicalize() {
        Ok(c) if c.is_file() => Some(c.to_string_lossy().into_owned()),
        _ => None,
    }
}
