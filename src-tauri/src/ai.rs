//! 可选的 AI 改写：流式调用 OpenAI 兼容接口（SSE）与取消。网络只在这一处发生；应用默认离线。
//!
//! 从 lib.rs 拆出（改造路线 reports/06 阶段 4，纯搬家，行为未变）。

use std::collections::HashMap;
use std::sync::Mutex;
use tauri::{Emitter, WebviewWindow};
use futures_util::StreamExt;
use tokio::sync::oneshot;

// ============================ 可选 AI 改写 ============================
// 仅当用户在前端配置 Key/端点并触发时才联网。流式调用 OpenAI 兼容 /chat/completions，
// 逐 token 经 Tauri event 推回【发起窗口】（ai-token）；结束/取消/出错分别发
// ai-done / ai-cancelled / ai-error。Key 存前端 localStorage（用户决定），每次随 invoke 传入，
// Rust 侧不持久化任何凭据。

/// 复用的 HTTP 客户端（#性能5）：连接池/TLS 会话跨 ai_rewrite 调用复用，省每次 DNS/TCP/TLS 握手。
/// reqwest::Client 内部用 Arc、是 Send+Sync，可安全作进程级 static。
pub(crate) static AI_CLIENT: std::sync::OnceLock<reqwest::Client> = std::sync::OnceLock::new();

/// 进行中的 AI 任务：job_id → 取消通道。ai_cancel 取出并 drop 该 oneshot::Sender，
/// select! 的 cancel 分支随即解析 → 中断流式循环。Mutex 守卫只在插入/移除时短暂持有，不跨 await。
#[derive(Default)]
pub(crate) struct AiState {
    pub(crate) cancel: Mutex<HashMap<String, oneshot::Sender<()>>>,
}

/// ai-token 事件载荷：增量文本片段。
#[derive(Clone, serde::Serialize)]
pub(crate) struct AiToken {
    pub(crate) job_id: String,
    pub(crate) delta: String,
}

/// ai-done / ai-cancelled / ai-error 事件载荷。message 仅 ai-error 用。
#[derive(Clone, serde::Serialize)]
pub(crate) struct AiSignal {
    pub(crate) job_id: String,
    pub(crate) message: Option<String>,
}

/// 多轮对话历史的一条消息。assistant 的 content 含 EDIT: 前缀（若该轮是改写），保持与模型产出一致。
#[derive(serde::Deserialize)]
pub(crate) struct ChatMsg {
    pub(crate) role: String,
    pub(crate) content: String,
}

/// 解析单行 SSE：`data: {json}` → 取 choices[0].delta.content → emit ai-token。
/// `data: [DONE]` / 空行 / 注释行（以 `:` 开头的 keepalive）/ 半包 JSON 一律静默跳过。
/// 解析单行 SSE，返回其中的增量文本（OpenAI choices[].delta.content 或 Anthropic delta.text）。
/// 非 data 行 / [DONE] / 空 / 注释行 / 半包 JSON → None。纯函数，便于单测。
pub(crate) fn parse_sse_line(line: &str) -> Option<String> {
    let payload = line.trim().strip_prefix("data:")?.trim();
    if payload.is_empty() || payload == "[DONE]" {
        return None;
    }
    let v: serde_json::Value = serde_json::from_str(payload).ok()?;
    let content = v
        .get("choices")
        .and_then(|c| c.get(0))
        .and_then(|c| c.get("delta"))
        .and_then(|d| d.get("content"))
        .and_then(|x| x.as_str())
        // Anthropic 流式：content_block_delta 事件的 delta.text
        .or_else(|| v.get("delta").and_then(|d| d.get("text")).and_then(|x| x.as_str()))?;
    if content.is_empty() { None } else { Some(content.to_string()) }
}

/// 从字节缓冲取出所有以 \n 结尾的完整行（剥 \r），未结束的半行留在 buf。纯函数，便于单测。
/// 按 b'\n' 切分（UTF-8 续字节均 ≥0x80，永不会与 \n 混淆）→ 半行里即便含残半多字节字符也安全保留，
/// 等下一块补全后再整体 from_utf8，杜绝跨 TCP 分块的中文乱码。
pub(crate) fn drain_complete_lines(buf: &mut Vec<u8>) -> Vec<String> {
    let mut lines = Vec::new();
    // 游标 start 记已消费偏移，循环末尾一次性 drain（#性能6）：
    // 原实现每行 buf.drain(0..=nl) 都把尾部整体左移，k 行的块为 O(k·B)；突发大块 SSE 时劣化明显。
    let mut start = 0;
    while let Some(rel) = buf[start..].iter().position(|&b| b == b'\n') {
        let nl = start + rel;
        if let Ok(line) = std::str::from_utf8(&buf[start..nl]) {
            lines.push(line.trim_end_matches('\r').to_string());
        }
        start = nl + 1;
    }
    if start > 0 {
        buf.drain(..start); // 只留未结束的半行
    }
    lines
}

pub(crate) fn emit_sse_line(window: &WebviewWindow, job_id: &str, line: &str) {
    if let Some(delta) = parse_sse_line(line) {
        let _ = window.emit("ai-token", AiToken { job_id: job_id.to_string(), delta });
    }
}

/// 流式改写。system 强约束「只输出改写后片段」，避免把解释/围栏写进文档。
/// invoke 始终返回 Ok(())：结果、取消、错误全部经事件传达，前端按 job_id 归属过滤。
/// 预检失败（缺端点/Key/空选区）直接返回 Err，前端 invoke 的 catch 即时提示。
#[tauri::command]
pub(crate) async fn ai_rewrite(
    window: WebviewWindow,
    ai: tauri::State<'_, AiState>,
    job_id: String,
    provider: String,
    endpoint: String,
    api_key: String,
    model: String,
    temperature: f64,
    selected: String,
    instruction: String,
    context_before: String,
    context_after: String,
    history: Vec<ChatMsg>,
) -> Result<(), String> {
    // 只记元数据：provider / model / 选区与上下文的【字符数】。绝不记正文、指令内容、密钥、完整 endpoint。
    log::info!(
        target: "ai",
        "job {job_id} start provider={provider} model={model} sel={} ctx={} history={}",
        selected.chars().count(),
        context_before.chars().count() + context_after.chars().count(),
        history.len()
    );
    // —— 1. 预检：给前端可读错误 ——
    if endpoint.trim().is_empty() {
        return Err("未配置 AI 端点（endpoint）。请在设置中填写。".into());
    }
    if api_key.trim().is_empty() {
        return Err("未配置 API Key。请在设置中填写。".into());
    }

    // —— 2. 注册取消通道（守卫不跨 await，用作用域包裹）——
    let (cancel_tx, cancel_rx) = oneshot::channel::<()>();
    {
        let mut g = ai.cancel.lock().map_err(|e| format!("内部状态错误: {e}"))?;
        g.insert(job_id.clone(), cancel_tx);
    }
    tokio::pin!(cancel_rx); // 让 oneshot::Receiver 可在 select! 中按 &mut 反复轮询

    // —— 3. 构造请求（按 provider 分支；system/user 文案两协议共用）——
    // 统一多轮对话：system 自适应——编辑/生成类指令输出 EDIT: 前缀（前端据此路由到编辑区），
    // 仅明确提问才作答（进对话区）。history 为之前各轮（assistant 含 EDIT: 前缀，保持与产出一致）。
    let system = "你是 Markdown 文本助手。用户正在编辑一篇文档（【待编辑文本】即编辑区当前内容，随对话演进）。\
**默认大多数指令都是要修改或生成编辑区内容的**——只有用户明确【提问、要求解释概念、闲聊】时才作答（不加 EDIT:）。\
根据每条用户指令判断意图：\
(1) 编辑/生成类——改写、润色、翻译、扩写、缩写、修正、续写，以及「写一段/添加一段/生成/创作/介绍/替换 X」\
等要求【产出内容】的指令（含「加到编辑区/放进编辑区」等元指令）→ 输出新的编辑区完整内容，以 EDIT: 开头作标记，\
EDIT: 后紧跟内容本身，不要解释/前言/后缀，不要 ```markdown 围栏，保持原文 Markdown 标题层级与语法；\
(2) 仅当用户明确【提问、要求解释、闲聊】（如「什么是/为什么/有没有/解释一下」）→ 直接回答，不要 EDIT: 前缀；\
(3) 用与上下文一致的语言。当前【待编辑文本】以用户本轮提供的内容为准。";
    let user = format!(
        "【上下文（仅供参考，禁止改写）】\n前：{context_before}\n后：{context_after}\n\n\
【待编辑文本（编辑类请基于它改写；问答类请基于它回答；若为空则是要在光标处生成新内容）】\n{selected}\n\n\
【本轮指令】{instruction}"
    );
    // 复用进程级 Client（#性能5）：连接池/TLS 会话跨调用复用，首次构建后不再重建。
    let client = AI_CLIENT.get_or_init(|| {
        reqwest::Client::builder()
            .connect_timeout(std::time::Duration::from_secs(30))
            .timeout(std::time::Duration::from_secs(300)) // 单轮上限 5 分钟；用户可随时 Esc 取消
            .build()
            .unwrap_or_else(|_| reqwest::Client::new())
    });

    // Anthropic：x-api-key + anthropic-version 鉴权，system 为顶层字段，max_tokens 必填，
    // 端点 {base}/v1/messages（base 已含 /v1 时只追加 /messages）。
    // 其它（含 "openai" / OpenAI 兼容）：Bearer 鉴权，system 作首条 message，端点 {base}/chat/completions。
    // 两协议都把 history（之前各轮）拼到本轮 user 之前；history 由前端保证 user/assistant 交替、以 user 开头。
    let req = if provider == "anthropic" {
        let base = endpoint.trim_end_matches('/');
        let url = if base.ends_with("/v1") {
            format!("{base}/messages")
        } else {
            format!("{base}/v1/messages")
        };
        let mut msgs = Vec::with_capacity(history.len() + 1);
        for h in &history {
            msgs.push(serde_json::json!({ "role": h.role, "content": h.content }));
        }
        msgs.push(serde_json::json!({ "role": "user", "content": user }));
        client
            .post(&url)
            .header("x-api-key", api_key.trim())
            .header("anthropic-version", "2023-06-01")
            .json(&serde_json::json!({
                "model": model,
                "max_tokens": 2048,
                "system": system,
                "messages": msgs,
                "temperature": temperature,
                "stream": true,
            }))
    } else {
        // 防御：用户可能把完整 /chat/completions 填进 endpoint，避免重复拼接 → 405
        let base = endpoint.trim_end_matches('/');
        let url = if base.ends_with("/chat/completions") { base.to_string() } else { format!("{base}/chat/completions") };
        let mut msgs = vec![serde_json::json!({ "role": "system", "content": system })];
        for h in &history {
            msgs.push(serde_json::json!({ "role": h.role, "content": h.content }));
        }
        msgs.push(serde_json::json!({ "role": "user", "content": user }));
        client.post(&url).bearer_auth(api_key.trim()).json(&serde_json::json!({
            "model": model,
            "messages": msgs,
            "temperature": temperature,
            "stream": true,
        }))
    };

    let resp = req.send().await;
    let resp = match resp {
        Ok(r) => r,
        Err(e) => {
            let _ = window.emit(
                "ai-error",
                AiSignal { job_id, message: Some(format!("连接 AI 服务失败: {e}")) },
            );
            return Ok(());
        }
    };
    if !resp.status().is_success() {
        let status = resp.status();
        let text = resp.text().await.unwrap_or_default();
        let snippet: String = text.chars().take(500).collect();
        let _ = window.emit(
            "ai-error",
            AiSignal { job_id, message: Some(format!("AI 服务返回 {status}: {snippet}")) },
        );
        return Ok(());
    }

    // —— 4. 逐块读 SSE，按字节 \n 切行解析；半行留在 buf 等下一块 ——
    // 用字节缓冲（而非 String）的原因：多字节 UTF-8（如中文）可能被 TCP 分块切成两半，
    // 逐块 from_utf8_lossy 会把残半字符变成 U+FFFD。按 b'\n' 切行时，半行（含残半字符）
    // 因尚无换行符而留在缓冲，等下一块补全后再整体 from_utf8——而 b'\n' 永不落在多字节
    // 字符内部（UTF-8 续字节均 ≥0x80），故按字节切行天然安全。
    let mut stream = resp.bytes_stream();
    let mut buf: Vec<u8> = Vec::new();
    let mut got_data = false; // 是否已收到过数据（末尾解码错误时据此区分"流末关闭"与"真错误"）
    loop {
        tokio::select! {
            // 取消：oneshot Sender 被 ai_cancel 取走并 drop → rx 解析（含 Err）→ 退出循环
            _ = &mut cancel_rx => {
                let _ = window.emit("ai-cancelled", AiSignal { job_id: job_id.clone(), message: None });
                break;
            }
            chunk = stream.next() => match chunk {
                None => {
                    // 流结束：冲刷缓冲里可能的残余半行，再发 ai-done
                    if !buf.is_empty() {
                        if let Ok(line) = std::str::from_utf8(&buf) {
                            emit_sse_line(&window, &job_id, line.trim_end_matches('\r'));
                        }
                        buf.clear();
                    }
                    let _ = window.emit("ai-done", AiSignal { job_id: job_id.clone(), message: None });
                    break;
                }
                Some(Err(e)) => {
                    // 已收到数据却在此报错（常见于服务端在流末尾关闭连接，reqwest 误判为响应体不完整：
                    // "error decoding response body"）→ 当作正常结束：冲刷残余 + ai-done。
                    // 仅从未收到过数据时才视为真正的连接/协议错误。
                    if got_data {
                        if !buf.is_empty() {
                            if let Ok(line) = std::str::from_utf8(&buf) {
                                emit_sse_line(&window, &job_id, line.trim_end_matches('\r'));
                            }
                            buf.clear();
                        }
                        let _ = window.emit("ai-done", AiSignal { job_id: job_id.clone(), message: None });
                    } else {
                        let _ = window.emit(
                            "ai-error",
                            AiSignal { job_id: job_id.clone(), message: Some(format!("读取流失败: {e}")) },
                        );
                    }
                    break;
                }
                Some(Ok(bytes)) => {
                    if !bytes.is_empty() { got_data = true; }
                    buf.extend_from_slice(&bytes);
                    for line in drain_complete_lines(&mut buf) {
                        emit_sse_line(&window, &job_id, &line);
                    }
                }
            },
        }
    }

    // —— 5. 收尾：注销任务（若已被 ai_cancel 取走则为空操作）——
    if let Ok(mut g) = ai.cancel.lock() {
        g.remove(&job_id);
    }
    Ok(())
}

/// 取消进行中的 ai_rewrite：取出并 drop oneshot::Sender，触发该任务 select! 的 cancel 分支。
#[tauri::command]
pub(crate) fn ai_cancel(ai: tauri::State<'_, AiState>, job_id: String) -> Result<bool, String> {
    let removed = ai
        .cancel
        .lock()
        .map_err(|e| format!("内部状态错误: {e}"))?
        .remove(&job_id)
        .is_some();
    Ok(removed)
}

#[cfg(test)]
mod tests {
    use super::*;

        // ---- AI SSE 解析（parse_sse_line / drain_complete_lines）----
        #[test]
        fn sse_openai_delta() {
            assert_eq!(parse_sse_line(r#"data: {"choices":[{"delta":{"content":"hello"}}]}"#), Some("hello".into()));
        }

        #[test]
        fn sse_openai_absent_content_is_none() {
            // role-only delta（流式首块）：content 缺省 → None，不吐空 token
            assert_eq!(parse_sse_line(r#"data: {"choices":[{"delta":{"role":"assistant"}}]}"#), None);
        }

        #[test]
        fn sse_anthropic_text_delta() {
            assert_eq!(
                parse_sse_line(r#"data: {"type":"content_block_delta","index":0,"delta":{"type":"text_delta","text":"你好"}}"#),
                Some("你好".into())
            );
        }

        #[test]
        fn sse_done_nondata_malformed() {
            assert_eq!(parse_sse_line("data: [DONE]"), None);
            assert_eq!(parse_sse_line(": keepalive"), None); // SSE 注释行
            assert_eq!(parse_sse_line("event: content_block_delta"), None);
            assert_eq!(parse_sse_line("data: "), None);
            assert_eq!(parse_sse_line("data: {半截 json"), None);
        }

        #[test]
        fn drain_basic_crlf_and_partial() {
            let mut buf = b"data: a\ndata: b\r\npartial".to_vec();
            let lines = drain_complete_lines(&mut buf);
            assert_eq!(lines, vec!["data: a".to_string(), "data: b".to_string()]);
            assert_eq!(buf, b"partial"); // 半行保留
        }

        #[test]
        fn drain_cjk_split_across_chunks() {
            // 模拟「中」(E4 B8 AD) 被 TCP 切到只剩前两字节、且整行尚无换行符。
            let full = "data: {\"x\":\"中\"}\n";
            let mid = full.as_bytes();
            let zhong = full.find('中').unwrap(); // 「中」起始字节下标
            let mut buf = mid[..zhong + 2].to_vec(); // 含 E4 B8，缺末字节 AD，且无 \n
            assert!(drain_complete_lines(&mut buf).is_empty(), "半字符的半行不应产出任何行");
            assert!(!buf.is_empty(), "半行应保留在缓冲");
            // 续上剩余字节（AD + 后续 + \n）→ 行完整、UTF-8 完整，应正确产出且无乱码
            buf.extend_from_slice(&mid[zhong + 2..]);
            let lines = drain_complete_lines(&mut buf);
            assert_eq!(lines.len(), 1);
            assert!(lines[0].contains('中'), "拼接后应得到完整中文，无乱码");
            assert!(buf.is_empty());
        }
}
