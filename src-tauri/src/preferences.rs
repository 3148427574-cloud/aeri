use tauri::{AppHandle, Emitter, Manager};
use tauri_plugin_autostart::ManagerExt;

#[tauri::command]
pub fn open_settings(app: AppHandle, page: Option<String>) -> Result<(), String> {
    let window = app.get_webview_window("settings").ok_or("找不到设置窗口")?;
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
