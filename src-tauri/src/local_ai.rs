use reqwest::{redirect::Policy, Client, Response, StatusCode, Url};
use serde::Serialize;
use serde_json::{json, Value};
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter, WebviewWindow};

const INVALID: &str =
    "仅支持 HTTP 本机地址 localhost、127.0.0.1 或 [::1]，不能含认证信息、查询参数或片段。";
const OFFLINE: &str = "未检测到本机服务，请确认 Ollama / LM Studio 已启动。";

// Check the original authority too. URL parsers normalize short, octal and
// percent-encoded hosts before exposing host_str().
fn is_loopback_url(base: &str) -> bool {
    if base.contains(['?', '#', '@', '\\'])
        || base.chars().any(|c| c.is_control() || c.is_whitespace())
    {
        return false;
    }
    let Some((scheme, rest)) = base.split_once("://") else {
        return false;
    };
    let authority = rest
        .split('/')
        .next()
        .unwrap_or_default()
        .to_ascii_lowercase();
    let Ok(url) = Url::parse(base) else {
        return false;
    };
    let Some(host) = url.host_str() else {
        return false;
    };
    scheme.eq_ignore_ascii_case("http")
        && matches!(host, "127.0.0.1" | "localhost" | "[::1]")
        && url.port() != Some(0)
        && (authority == host
            || authority
                .strip_prefix(host)
                .and_then(|s| s.strip_prefix(':'))
                .is_some_and(|p| !p.is_empty() && p.bytes().all(|b| b.is_ascii_digit())))
}

fn endpoint(base: &str, timeout: Duration) -> Result<(Client, String), String> {
    if !is_loopback_url(base) {
        return Err(INVALID.into());
    }
    let client = Client::builder()
        .no_proxy()
        .redirect(Policy::none())
        .resolve_to_addrs(
            "localhost",
            &[
                ([127, 0, 0, 1], 0).into(),
                ([0, 0, 0, 0, 0, 0, 0, 1], 0).into(),
            ],
        )
        .connect_timeout(Duration::from_secs(3))
        .timeout(timeout)
        .build()
        .map_err(|_| "无法初始化本机连接")?;
    Ok((client, base.trim_end_matches('/').to_owned()))
}

fn models(data: &Value) -> Vec<String> {
    let mut names = Vec::new();
    for (key, field) in [("data", "id"), ("models", "name")] {
        if let Some(items) = data[key].as_array() {
            for item in items {
                if let Some(name) = item[field]
                    .as_str()
                    .map(str::trim)
                    .filter(|s| !s.is_empty())
                {
                    if !names.iter().any(|n| n == name) {
                        names.push(name.to_owned());
                    }
                }
            }
        }
    }
    names
}

fn checked(response: Response) -> Result<Response, String> {
    if response.status().is_success() {
        Ok(response)
    } else {
        Err(format!(
            "本机服务返回 {}，请检查接口地址和模型名称。",
            response.status()
        ))
    }
}

async fn list_models(base: &str) -> Result<Vec<String>, String> {
    let (client, base) = endpoint(base, Duration::from_secs(8))?;
    let res = client
        .get(format!("{base}/models"))
        .send()
        .await
        .map_err(|_| OFFLINE)?;
    if res.status() != StatusCode::NOT_FOUND {
        let names = models(&checked(res)?.json().await.unwrap_or(Value::Null));
        if !names.is_empty() {
            return Ok(names);
        }
    }
    let origin = Url::parse(&base)
        .map_err(|_| INVALID)?
        .origin()
        .ascii_serialization();
    let res = client
        .get(format!("{origin}/api/tags"))
        .send()
        .await
        .map_err(|_| OFFLINE)?;
    let names = models(&checked(res)?.json().await.map_err(|_| "无法解析模型列表")?);
    if names.is_empty() {
        Err("未找到模型，请先安装或载入模型。".into())
    } else {
        Ok(names)
    }
}

#[tauri::command]
pub async fn probe_local_models(base_url: String) -> Value {
    let start = Instant::now();
    let result = list_models(&base_url).await;
    let ms = start.elapsed().as_millis();
    match result {
        Ok(names) => json!({"ok":true,"models":names,"latencyMs":ms}),
        Err(error) => json!({"ok":false,"models":[],"latencyMs":ms,"error":error}),
    }
}

async fn chat(
    base: &str,
    model: String,
    messages: Value,
    stream: bool,
    temperature: Option<f64>,
    timeout_ms: Option<u64>,
) -> Result<Response, String> {
    let timeout = timeout_ms.filter(|ms| *ms > 0).unwrap_or(180_000);
    let (client, base) = endpoint(base, Duration::from_millis(timeout))?;
    if model.trim().is_empty() || !messages.is_array() {
        return Err("请填写模型名称和消息".into());
    }
    let mut body = json!({"model":model,"messages":messages,"stream":stream});
    if let Some(t) = temperature {
        body["temperature"] = json!(t);
    }
    let response = client
        .post(format!("{base}/chat/completions"))
        .json(&body)
        .send()
        .await
        .map_err(|e| {
            if e.is_timeout() {
                "本机模型响应超时"
            } else {
                OFFLINE
            }
        })?;
    checked(response)
}

#[tauri::command]
pub async fn local_chat_complete(
    base_url: String,
    model: String,
    messages: Value,
    temperature: Option<f64>,
    timeout_ms: Option<u64>,
) -> Result<String, String> {
    let response = chat(&base_url, model, messages, false, temperature, timeout_ms).await?;
    let data: Value = response.json().await.map_err(|_| "无法解析本机模型回复")?;
    data["choices"][0]["message"]["content"]
        .as_str()
        .filter(|s| !s.trim().is_empty())
        .map(str::to_owned)
        .ok_or_else(|| "本机模型未返回内容，请检查模型名称。".into())
}

#[derive(Debug, PartialEq)]
enum Delta {
    Text(String),
    Done,
    Ignore,
}

fn parse_line(bytes: &[u8]) -> Result<Delta, String> {
    let line = std::str::from_utf8(bytes)
        .map_err(|_| "模型回复编码异常")?
        .trim();
    let Some(data) = line.strip_prefix("data:").map(str::trim) else {
        return Ok(Delta::Ignore);
    };
    if data == "[DONE]" {
        return Ok(Delta::Done);
    }
    let value: Value = serde_json::from_str(data).map_err(|_| "模型流式回复格式异常")?;
    if value.get("error").is_some() {
        return Err("本机模型生成失败".into());
    }
    Ok(match value["choices"][0]["delta"]["content"].as_str() {
        Some(s) if !s.is_empty() => Delta::Text(s.to_owned()),
        _ => Delta::Ignore,
    })
}

async fn forward(
    mut response: Response,
    send: impl Fn(String) -> Result<(), String>,
) -> Result<(), String> {
    // Preserve incomplete UTF-8 characters until the whole SSE line arrives.
    let mut line = Vec::new();
    let mut received = false;
    loop {
        let chunk = response.chunk().await.map_err(|_| "本机模型连接中断")?;
        let bytes = chunk.as_deref().unwrap_or(b"\n");
        for part in bytes.split_inclusive(|b| *b == b'\n') {
            line.extend_from_slice(part);
            if line.len() > 1024 * 1024 {
                return Err("模型回复行过长".into());
            }
            if !line.ends_with(b"\n") {
                continue;
            }
            match parse_line(&line)? {
                Delta::Text(text) => {
                    send(text)?;
                    received = true;
                }
                Delta::Done if received => return Ok(()),
                Delta::Done => return Err("本机模型未返回内容".into()),
                Delta::Ignore => {}
            }
            line.clear();
        }
        if chunk.is_none() {
            break;
        }
    }
    if received {
        Ok(())
    } else {
        Err("没有收到流式回复，请确认服务兼容 OpenAI。".into())
    }
}

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
struct Chunk<'a> {
    request_id: &'a str,
    text: String,
    done: bool,
    error: Option<String>,
}

#[tauri::command]
pub async fn local_chat_stream(
    app: AppHandle,
    window: WebviewWindow,
    request_id: String,
    base_url: String,
    model: String,
    messages: Value,
) -> Result<(), String> {
    let emit = |text, done, error| {
        app.emit_to(
            window.label(),
            "local-chat-chunk",
            Chunk {
                request_id: &request_id,
                text,
                done,
                error,
            },
        )
        .map_err(|_| "无法发送模型回复".to_owned())
    };
    let result = match chat(&base_url, model, messages, true, None, None).await {
        Ok(res) => forward(res, |text| emit(text, false, None)).await,
        Err(e) => Err(e),
    };
    emit(String::new(), true, result.err())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn local_only() {
        for base in [
            "http://localhost:1234/v1",
            "http://127.0.0.1:11434",
            "http://[::1]/v1/",
        ] {
            assert!(is_loopback_url(base), "{base}");
        }
    }
    #[test]
    fn rejects_ssrf_and_ambiguous_authorities() {
        for base in [
            "https://localhost",
            "http://0.0.0.0",
            "http://127.1",
            "http://2130706433",
            "http://[::ffff:127.0.0.1]",
            "http://localhost.test",
            "http://127.0.0.2",
            "http://169.254.169.254",
            "http://evil@localhost",
            "http://localhost:80@evil",
            "http://@localhost",
            "http://localhost?token=x",
            "http://localhost/#x",
            "http://%6cocalhost",
            "http://localhost\\@evil",
            "http://localhost:0",
            "http://localhost:99999",
        ] {
            assert!(!is_loopback_url(base), "{base}");
        }
    }
    #[test]
    fn model_formats() {
        assert_eq!(
            models(&json!({"data":[{"id":"q"},{"id":" q "},{"id":null}]})),
            ["q"]
        );
        assert_eq!(
            models(&json!({"models":[{"name":"llama:3b"}]})),
            ["llama:3b"]
        );
        assert!(models(&json!({})).is_empty());
    }
    #[test]
    fn stream_events() {
        assert_eq!(
            parse_line("data:{\"choices\":[{\"delta\":{\"content\":\"啾\"}}]}\r\n".as_bytes())
                .unwrap(),
            Delta::Text("啾".into())
        );
        assert_eq!(parse_line(b": ping").unwrap(), Delta::Ignore);
        assert_eq!(parse_line(b"data: [DONE]").unwrap(), Delta::Done);
        assert!(parse_line(b"data: {\"error\":{}}").is_err());
        assert!(parse_line(b"data: ???").is_err());
    }

    #[tokio::test]
    async fn local_check_times_out_on_an_unresponsive_listener() {
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let base = format!("http://{}/v1", listener.local_addr().unwrap());
        let result = local_chat_complete(base, "m".into(), json!([]), Some(0.0), Some(100)).await;
        assert_eq!(result.unwrap_err(), "本机模型响应超时");
    }

    #[tokio::test]
    async fn loopback_http_probe_complete_stream_and_redirect() {
        use tokio::io::{AsyncBufReadExt, AsyncReadExt, AsyncWriteExt, BufReader};
        use tokio::net::TcpListener;
        let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
        let base = format!(
            "http://localhost:{}/v1",
            listener.local_addr().unwrap().port()
        );
        let server = tokio::spawn(async move {
            for (path, status, reply) in [
                ("GET /v1/models", "404 Not Found", ""),
                ("GET /api/tags", "200 OK", r#"{"models":[{"name":"m"}]}"#),
                (
                    "POST /v1/chat/completions",
                    "200 OK",
                    r#"{"choices":[{"message":{"content":"OK"}}]}"#,
                ),
                (
                    "POST /v1/chat/completions",
                    "200 OK",
                    "data: {\"choices\":[{\"delta\":{\"content\":\"啾\"}}]}\r\n\r\ndata:[DONE]",
                ),
                ("GET /v1/models", "302 Found\r\nLocation: /api/tags", ""),
            ] {
                let (socket, _) = listener.accept().await.unwrap();
                let mut io = BufReader::new(socket);
                let mut headers = String::new();
                while !headers.ends_with("\r\n\r\n") {
                    assert!(io.read_line(&mut headers).await.unwrap() > 0);
                }
                assert!(headers.starts_with(path));
                let headers = headers.to_ascii_lowercase();
                assert!(!headers.contains("authorization:"));
                if let Some(len) = headers
                    .lines()
                    .find_map(|l| l.strip_prefix("content-length: "))
                {
                    let mut bytes = vec![0; len.parse().unwrap()];
                    io.read_exact(&mut bytes).await.unwrap();
                    let body: Value = serde_json::from_slice(&bytes).unwrap();
                    assert_eq!(body["stream"], reply.starts_with("data:"));
                    assert_eq!(body["model"], "m");
                }
                let head = format!(
                    "HTTP/1.1 {status}\r\nConnection: close\r\nContent-Length: {}\r\n\r\n",
                    reply.len()
                );
                io.write_all(head.as_bytes()).await.unwrap();
                for bytes in reply.as_bytes().chunks(2) {
                    io.write_all(bytes).await.unwrap();
                }
            }
        });
        assert_eq!(list_models(&base).await.unwrap(), ["m"]);
        assert_eq!(
            local_chat_complete(base.clone(), "m".into(), json!([]), Some(0.1), None)
                .await
                .unwrap(),
            "OK"
        );
        let res = chat(&base, "m".into(), json!([]), true, None, None)
            .await
            .unwrap();
        forward(res, |text| {
            assert_eq!(text, "啾");
            Ok(())
        })
        .await
        .unwrap();
        assert!(list_models(&base).await.unwrap_err().contains("302"));
        server.await.unwrap();
    }
}
