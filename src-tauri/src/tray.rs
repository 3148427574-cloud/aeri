use crate::{companions::PETS, preferences, toggle_chat_window};
use tauri::{
    image::Image,
    menu::{CheckMenuItem, Menu, MenuItem, PredefinedMenuItem, Submenu},
    tray::TrayIconBuilder,
    App, AppHandle, Emitter, Manager, Window, Wry,
};

const NAMES: [&str; 5] = ["小边牧", "橘子猫", "雪团兔", "小熊猫", "小黄鸡"];

#[derive(Debug, PartialEq)]
enum Action<'a> {
    Chat,
    Settings,
    Quit,
    Main(&'a str),
}

fn action(id: &str) -> Option<Action<'_>> {
    let key = id.strip_prefix("aeri-")?;
    Some(match key {
        "chat" => Action::Chat,
        "settings" => Action::Settings,
        "quit" => Action::Quit,
        "visibility" | "multi" | "focus" | "play" | "ambient" | "drink" => Action::Main(key),
        _ if PETS.contains(&key.strip_prefix("pet-")?) => Action::Main(key),
        _ => return None,
    })
}

fn play_enabled(pet: &str, visible: bool, focus: bool) -> bool {
    visible && !focus && PETS.contains(&pet)
}

fn labels(visible: bool, multi: bool, focus: bool, ambient: bool) -> [&'static str; 4] {
    [
        if visible {
            "隐藏桌宠"
        } else {
            "显示桌宠"
        },
        if multi {
            "多宠同屏：开"
        } else {
            "多宠同屏：关"
        },
        if focus {
            "结束专注"
        } else {
            "专注陪伴（25 分钟）"
        },
        if ambient {
            "环境轻音：开"
        } else {
            "环境轻音：关"
        },
    ]
}

struct Items {
    switches: [MenuItem<Wry>; 4],
    play: MenuItem<Wry>,
    pets: Vec<CheckMenuItem<Wry>>,
}

#[tauri::command]
pub fn sync_tray_state(
    window: Window,
    pet: String,
    visible: bool,
    multi_pet: bool,
    focus_active: bool,
    ambient_on: bool,
) -> Result<(), String> {
    if window.label() != "main" || !(pet == "custom" || PETS.contains(&pet.as_str())) {
        return Err("invalid tray state".into());
    }
    let items = window.state::<Items>();
    for (item, text) in
        items
            .switches
            .iter()
            .zip(labels(visible, multi_pet, focus_active, ambient_on))
    {
        item.set_text(text).map_err(|e| e.to_string())?;
    }
    items.switches[2]
        .set_enabled(pet != "custom")
        .map_err(|e| e.to_string())?;
    items
        .play
        .set_enabled(play_enabled(&pet, visible, focus_active))
        .map_err(|e| e.to_string())?;
    for (item, id) in items.pets.iter().zip(PETS) {
        item.set_checked(id == pet).map_err(|e| e.to_string())?;
    }
    Ok(())
}

fn dispatch(app: &AppHandle, id: &str) {
    match action(id) {
        Some(Action::Quit) => app.exit(0),
        Some(Action::Main(key)) => {
            if let Err(e) = app.emit_to("main", "tray-action", key) {
                eprintln!("tray: {e}");
            }
        }
        Some(which @ (Action::Chat | Action::Settings)) => {
            let app = app.clone();
            let chat = which == Action::Chat;
            tauri::async_runtime::spawn(async move {
                let result = if chat {
                    // Opening an already visible chat should bring it forward.
                    match app
                        .get_webview_window("chat")
                        .filter(|w| w.is_visible().unwrap_or(false))
                    {
                        Some(w) => w
                            .unminimize()
                            .and_then(|_| w.set_focus())
                            .map_err(|e| e.to_string()),
                        None => toggle_chat_window(app).await,
                    }
                } else {
                    preferences::open_settings(app, None).await
                };
                if let Err(e) = result {
                    eprintln!("tray: {e}");
                }
            });
        }
        None => {}
    }
}

// The white paw on the app icon becomes an alpha mask for both menu bar themes.
// Crop the purple tile's margins so the paw fills the 18 pt status item.
fn template(icon: &Image<'_>) -> Image<'static> {
    let (w, h) = (icon.width(), icon.height());
    let mut rgba = Vec::new();
    for y in h / 6..h - h / 6 {
        for x in w / 6..w - w / 6 {
            let i = ((y * w + x) * 4) as usize;
            let alpha = icon.rgba()[i + 1].saturating_sub(150).saturating_mul(3);
            rgba.extend([0, 0, 0, alpha.min(icon.rgba()[i + 3])]);
        }
    }
    Image::new_owned(rgba, w - 2 * (w / 6), h - 2 * (h / 6))
}

pub fn setup(app: &mut App) -> Result<(), Box<dyn std::error::Error>> {
    let item = |id: &str, text: &str| {
        MenuItem::with_id(app, format!("aeri-{id}"), text, true, None::<&str>)
    };
    let [visibility, multi, focus, ambient] = labels(true, false, false, false);
    let switches = [
        item("visibility", visibility)?,
        item("multi", multi)?,
        item("focus", focus)?,
        item("ambient", ambient)?,
    ];
    let play = MenuItem::with_id(app, "aeri-play", "抛玩具逗玩", false, None::<&str>)?;
    let submenu = Submenu::new(app, "切换主伙伴", true)?;
    let mut pets = Vec::new();
    for (id, name) in PETS.into_iter().zip(NAMES) {
        let check = CheckMenuItem::with_id(
            app,
            format!("aeri-pet-{id}"),
            name,
            true,
            id == "puppy",
            None::<&str>,
        )?;
        submenu.append(&check)?;
        pets.push(check);
    }
    let menu = Menu::with_items(
        app,
        &[
            &switches[0],
            &item("chat", "打开聊天窗")?,
            &item("settings", "打开设置与小屋")?,
            &PredefinedMenuItem::separator(app)?,
            &submenu,
            &switches[1],
            &switches[2],
            &play,
            &switches[3],
            &item("drink", "记录喝了一杯水")?,
            &PredefinedMenuItem::separator(app)?,
            &item("quit", "退出 Aeri")?,
        ],
    )?;
    app.manage(Items {
        switches,
        play,
        pets,
    });
    let icon = app.default_window_icon().ok_or("missing app icon")?;
    TrayIconBuilder::with_id("aeri")
        .tooltip("Aeri 2.13")
        .icon(if cfg!(target_os = "macos") {
            template(icon)
        } else {
            icon.clone()
        })
        .icon_as_template(true)
        .menu(&menu)
        .show_menu_on_left_click(true)
        .on_menu_event(|app, event| dispatch(app, event.id().as_ref()))
        .build(app)?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn menu_routes_only_its_own_actions() {
        assert_eq!(action("aeri-chat"), Some(Action::Chat));
        assert_eq!(action("aeri-settings"), Some(Action::Settings));
        assert_eq!(action("aeri-quit"), Some(Action::Quit));
        for key in ["visibility", "multi", "focus", "play", "ambient", "drink"] {
            assert_eq!(action(&format!("aeri-{key}")), Some(Action::Main(key)));
        }
        assert_eq!(action("quit"), None);
        assert_eq!(action("aeri-unknown"), None);
        assert_eq!(action("aeri-play "), None);
        assert_eq!(action("aeri-ambient-on"), None);
    }

    #[test]
    fn play_requires_a_visible_builtin_outside_focus() {
        for id in PETS {
            assert!(play_enabled(id, true, false));
            assert!(!play_enabled(id, false, false));
            assert!(!play_enabled(id, true, true));
            assert!(!play_enabled(id, false, true));
        }
        for id in ["custom", "puppy ", "unknown", ""] {
            assert!(!play_enabled(id, true, false));
        }
    }

    #[test]
    fn only_builtin_pets_can_be_selected() {
        for id in ["puppy", "cat", "bunny", "panda", "chick"] {
            let key = format!("pet-{id}");
            assert_eq!(action(&format!("aeri-{key}")), Some(Action::Main(&key)));
        }
        for id in ["custom", "", "CAT", "cat-2", "dog", "chick "] {
            assert_eq!(action(&format!("aeri-pet-{id}")), None);
        }
    }

    #[test]
    fn labels_follow_independent_switches() {
        assert_eq!(
            labels(true, false, false, false),
            [
                "隐藏桌宠",
                "多宠同屏：关",
                "专注陪伴（25 分钟）",
                "环境轻音：关"
            ]
        );
        assert_eq!(
            labels(false, true, true, true),
            ["显示桌宠", "多宠同屏：开", "结束专注", "环境轻音：开"]
        );
        assert_eq!(
            labels(true, false, true, false)[2..],
            ["结束专注", "环境轻音：关"]
        );
        assert_eq!(labels(true, false, false, true)[3], "环境轻音：开");
    }
}
