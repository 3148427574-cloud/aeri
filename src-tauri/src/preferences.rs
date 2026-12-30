use tauri::{AppHandle, Emitter, Manager};
use tauri_plugin_autostart::ManagerExt;

pub fn ensure_window(
    app: &AppHandle,
    label: &str,
    page: Option<&str>,
) -> Result<tauri::WebviewWindow, String> {
    if let Some(window) = app.get_webview_window(label) {
        return Ok(window);
    }
    let mut config = app
        .config()
        .app
        .windows
        .iter()
        .find(|w| w.label == label)
        .ok_or("找不到窗口配置")?
        .clone();
    // The first navigation happens before the settings-page listener mounts.
    if let Some(page) = page.filter(|p| p.chars().all(|c| c.is_ascii_lowercase())) {
        config.url = tauri::WebviewUrl::App(format!("/#{page}").into());
    }
    tauri::WebviewWindowBuilder::from_config(app, &config)
        .and_then(|builder| builder.build())
        .map_err(|e| e.to_string())
}

// The native file writer is a second boundary after the frontend schema check.
fn safe_archive(json: &str) -> bool {
    use serde_json::Value;
    fn redacted(value: &Value) -> bool {
        match value {
            Value::Object(fields) => fields.iter().all(|(key, v)| {
                if key.eq_ignore_ascii_case("apiKey") {
                    v == ""
                } else {
                    redacted(v)
                }
            }),
            Value::Array(items) => items.iter().all(redacted),
            _ => true,
        }
    }
    let Ok(archive) = serde_json::from_str::<Value>(json) else {
        return false;
    };
    archive["format"] == "aeri-backup"
        && archive["version"] == 1
        && archive["data"]["aeri_connection"]["state"]["config"]["apiKey"] == ""
        && redacted(&archive)
}

#[tauri::command]
pub async fn save_backup(window: tauri::Window, json: String) -> Result<String, String> {
    use std::io::Write;
    if window.label() != "settings" || json.len() > 10 * 1024 * 1024 || !safe_archive(&json) {
        return Err("备份文件无效".into());
    }
    let dir = window
        .path()
        .document_dir()
        .map_err(|_| "无法访问文稿文件夹")?;
    let date = chrono::Local::now().format("%Y-%m-%d").to_string();
    for n in 0..1000 {
        let suffix = if n == 0 {
            String::new()
        } else {
            format!("-{n}")
        };
        let name = format!("aeri-backup-{date}{suffix}.json");
        let path = dir.join(&name);
        let mut options = std::fs::OpenOptions::new();
        options.create_new(true).write(true);
        #[cfg(unix)]
        {
            use std::os::unix::fs::OpenOptionsExt;
            options.mode(0o600);
        }
        match options.open(&path) {
            Ok(mut file) => {
                if file
                    .write_all(json.as_bytes())
                    .and_then(|_| file.sync_all())
                    .is_err()
                {
                    let _ = std::fs::remove_file(path);
                    return Err("无法完成备份，请检查剩余空间".into());
                }
                return Ok(name);
            }
            Err(e) if e.kind() == std::io::ErrorKind::AlreadyExists => continue,
            Err(_) => break,
        }
    }
    Err("无法保存备份，请检查文稿文件夹的写入权限".into())
}

#[tauri::command]
pub async fn open_settings(app: AppHandle, page: Option<String>) -> Result<(), String> {
    let window = ensure_window(&app, "settings", page.as_deref())?;
    if let Some(page) = page {
        window
            .emit("settings-page", page)
            .map_err(|e| e.to_string())?;
    }
    window.unminimize().map_err(|e| e.to_string())?;
    window.show().map_err(|e| e.to_string())?;
    window.set_focus().map_err(|e| e.to_string())
}

#[tauri::command]
pub fn autostart(app: AppHandle, enabled: Option<bool>) -> Result<bool, String> {
    let launcher = app.autolaunch();
    if let Some(enabled) = enabled {
        let result = if enabled {
            launcher.enable()
        } else {
            launcher.disable()
        };
        result.map_err(|e| e.to_string())?;
    }
    launcher.is_enabled().map_err(|e| e.to_string())
}

#[tauri::command]
pub fn set_pet_on_top(app: AppHandle, enabled: bool) -> Result<(), String> {
    app.get_webview_window("main")
        .ok_or("找不到桌宠窗口")?
        .set_always_on_top(enabled)
        .map_err(|e| e.to_string())
}

/// Prefer the right of the pet, then the left, within the current monitor's work area.
pub fn chat_position(
    work: tauri::PhysicalRect<i32, u32>,
    pet: tauri::PhysicalPosition<i32>,
    pet_size: tauri::PhysicalSize<u32>,
    chat: tauri::PhysicalSize<u32>,
) -> tauri::PhysicalPosition<i32> {
    let left = work.position.x;
    let top = work.position.y;
    let right = left + work.size.width as i32;
    let bottom = top + work.size.height as i32;
    let width = chat.width as i32;
    let height = chat.height as i32;
    let mut x = pet.x + pet_size.width as i32 + 8;
    if x + width > right {
        x = pet.x - width - 8;
    }
    let y = pet.y + (pet_size.height as i32 - height) / 2;
    tauri::PhysicalPosition {
        x: x.clamp(left, (right - width).max(left)),
        y: y.clamp(top, (bottom - height).max(top)),
    }
}

#[cfg(test)]
mod tests {
    use super::chat_position;
    use tauri::{PhysicalPosition as Pos, PhysicalRect, PhysicalSize as Size};

    #[test]
    fn backup_writer_refuses_nested_keys() {
        let mut archive = serde_json::json!({
            "format":"aeri-backup","version":1,
            "data":{"aeri_connection":{"state":{"config":{"apiKey":""}}}}
        });
        assert!(super::safe_archive(&archive.to_string()));
        archive["data"]["aeri_chat_store"] = serde_json::json!([{"apiKey":"legacy"}]);
        assert!(!super::safe_archive(&archive.to_string()));
    }

    fn position(x: i32, y: i32, w: u32, h: u32) -> Pos<i32> {
        chat_position(
            PhysicalRect {
                position: Pos::new(-1280, 25),
                size: Size::new(1280, 800),
            },
            Pos::new(x, y),
            Size::new(260, 280),
            Size::new(w, h),
        )
    }

    #[test]
    fn right_when_space_is_available() {
        assert_eq!(position(-1100, 200, 360, 500), Pos::new(-832, 90));
    }

    #[test]
    fn switches_sides_and_respects_menu_bar_and_dock() {
        assert_eq!(position(-280, 10, 360, 500), Pos::new(-648, 25));
        assert_eq!(position(-280, 540, 360, 500), Pos::new(-648, 325));
    }

    #[test]
    fn oversized_chat_keeps_title_bar_accessible() {
        assert_eq!(position(-640, 150, 1500, 950), Pos::new(-1280, 25));
    }
}
