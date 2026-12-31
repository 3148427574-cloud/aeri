use crate::desktop;
use tauri::{AppHandle, Manager, WebviewUrl, WebviewWindowBuilder, Window};

pub(crate) const PETS: [&str; 5] = ["puppy", "cat", "bunny", "panda", "chick"];

pub fn pet_label(label: &str) -> Option<&str> {
    label
        .strip_prefix("companion-")
        .filter(|id| PETS.contains(id))
}

fn roster<'a>(main: &str, requested: &'a [String]) -> Vec<&'a str> {
    let mut result = Vec::new();
    for pet in requested.iter().map(String::as_str) {
        if pet != main && PETS.contains(&pet) && !result.contains(&pet) {
            result.push(pet);
            if result.len() == 4 {
                break;
            }
        }
    }
    result
}

// Build off the event loop. WebView2 can deadlock if created in a synchronous command.
#[tauri::command]
pub async fn sync_companion_windows(
    app: AppHandle,
    window: Window,
    pets: Vec<String>,
    main_pet: String,
    visible: bool,
    on_top: bool,
) -> Result<(), String> {
    if window.label() != "main" {
        return Err("main window only".into());
    }
    let wanted = if visible { roster(&main_pet, &pets) } else { Vec::new() };
    let err = |e: tauri::Error| e.to_string();
    if !visible {
        window.hide().map_err(err)?;
    } else if !window.is_visible().map_err(err)? {
        window.unminimize().map_err(err)?;
        desktop::recall(&window).map_err(err)?;
        window.set_always_on_top(true).map_err(err)?;
        window.show().map_err(err)?;
        window.set_focus().map_err(err)?;
        if !on_top {
            window.set_always_on_top(false).map_err(err)?;
        }
    }
    let mut occupied = Vec::new();
    for (label, host) in app.webview_windows() {
        if let Some(id) = pet_label(&label) {
            if !wanted.contains(&id) {
                host.hide().map_err(err)?;
            } else if host.is_visible().map_err(err)? {
                let p = host
                    .outer_position()
                    .map_err(err)?
                    .to_logical::<i32>(host.scale_factor().map_err(err)?);
                occupied.push((p.x + 74, p.y + 110));
            }
        }
    }
    for id in wanted {
        let label = format!("companion-{id}");
        let host = match app.get_webview_window(&label) {
            Some(w) if w.is_visible().map_err(err)? => continue,
            Some(w) => w,
            None => WebviewWindowBuilder::new(
                &app,
                label,
                WebviewUrl::App(format!("/?window=companion&pet={id}").into()),
            )
            .title("Aeri")
            .inner_size(148., 148.)
            .resizable(false)
            .transparent(true)
            .decorations(false)
            .shadow(false)
            .always_on_top(true)
            .skip_taskbar(true)
            .focused(false)
            .focusable(false)
            .accept_first_mouse(true)
            .visible(false)
            .build()
            .map_err(err)?,
        };
        let (x, y) = desktop::spawn(&window, &occupied)?;
        occupied.push((x + 74, y + 110));
        host.set_position(tauri::LogicalPosition::new(x, y))
            .map_err(err)?;
        host.set_ignore_cursor_events(false).map_err(err)?;
        host.show().map_err(err)?;
    }
    Ok(())
}

#[tauri::command]
pub fn move_companion_window(window: Window, x: i32, y: i32) -> Result<(), String> {
    if pet_label(window.label()).is_none() {
        return Err("companion window only".into());
    }
    desktop::move_clamped(window, x, y)
}

#[tauri::command]
pub fn companion_passthrough(window: Window, ignore: bool) -> Result<(), String> {
    if pet_label(window.label()).is_none() {
        return Err("companion window only".into());
    }
    window
        .set_ignore_cursor_events(ignore)
        .map_err(|e| e.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn only_known_companion_labels() {
        for name in ["main", "chat", "settings", "companion-", "companion-cat-2"] {
            assert!(pet_label(name).is_none());
        }
        for pet in PETS {
            assert_eq!(pet_label(&format!("companion-{pet}")), Some(pet));
        }
    }
    #[test]
    fn switching_main_never_duplicates_a_pet() {
        let ids = ["cat", "cat", "bad", "puppy", "panda", "bunny", "chick"].map(String::from);
        assert_eq!(roster("cat", &ids), ["puppy", "panda", "bunny", "chick"]);
        assert_eq!(roster("puppy", &ids), ["cat", "panda", "bunny", "chick"]);
        assert_eq!(roster("custom", &ids).len(), 4);
    }
}
