//! Global top-left logical points (the same units as CoreGraphics and CSS).
//! Tao's physical window origin is scaled by the *window* factor; each
//! monitor's work area uses its own scale, including negative origins.
use serde::Serialize;
use tauri::{LogicalPosition, Window};

#[derive(Clone, Copy, Debug, Serialize, PartialEq)]
struct Rect {
    left: i32,
    right: i32,
    top: i32,
    bottom: i32,
}

#[derive(Clone, Copy, Debug, Serialize, PartialEq)]
struct Point {
    x: i32,
    y: i32,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct PetRect {
    x: i32,
    y: i32,
    width: i32,
    height: i32,
    scale_factor: f64,
}

#[derive(Clone, Copy, Serialize)]
#[serde(rename_all = "camelCase")]
struct Ledge {
    id: u32,
    // Keep the anchor independent of clipping when a foreground window moves.
    origin_left: i32,
    #[serde(flatten)]
    bounds: Rect,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Scene {
    ledges: Vec<Ledge>,
    // Includes small foreground windows that can block a leap but cannot be landed on.
    obstacles: Vec<Ledge>,
    cursor: Option<Point>,
    pet_rect: PetRect,
    work_area: Rect,
}

fn logical(n: i32, scale: f64) -> i32 {
    (n as f64 / scale).round() as i32
}

fn area(m: &tauri::Monitor) -> Rect {
    let work = m.work_area();
    let scale = m.scale_factor();
    let left = logical(work.position.x, scale);
    let top = logical(work.position.y, scale);
    Rect {
        left,
        top,
        right: left + logical(work.size.width as i32, scale),
        bottom: top + logical(work.size.height as i32, scale),
    }
}

// Front to back. Even a window too small for a perch can cover a lower ledge.
fn visible(windows: &[(u32, Rect)], screen: Rect) -> Vec<Ledge> {
    let mut result = Vec::new();
    for (i, &(id, r)) in windows.iter().enumerate() {
        if r.right - r.left < 140
            || r.bottom - r.top < 80
            || r.top < screen.top
            || r.top >= screen.bottom
        {
            continue;
        }
        let mut spans = vec![(r.left.max(screen.left), r.right.min(screen.right))];
        for &(_, cover) in &windows[..i] {
            if cover.top > r.top || cover.bottom <= r.top {
                continue;
            }
            spans = spans
                .into_iter()
                .flat_map(|(a, b)| [(a, b.min(cover.left)), (a.max(cover.right), b)])
                .filter(|(a, b)| b - a >= 32)
                .collect();
            if spans.is_empty() {
                break;
            }
        }
        for (left, right) in spans {
            if right - left >= 32 {
                result.push(Ledge {
                    id,
                    origin_left: r.left,
                    bounds: Rect { left, right, ..r },
                });
            }
        }
    }
    result
}

#[cfg(any(target_os = "macos", test))]
fn external_owner(pid: u32) -> bool {
    pid != std::process::id()
}

#[cfg(target_os = "macos")]
mod mac {
    use super::{Point, Rect};
    use std::ffi::c_void;
    use std::ptr::null;

    type Ref = *const c_void;
    #[repr(C)]
    struct Location {
        x: f64,
        y: f64,
    }
    #[repr(C)]
    #[derive(Default)]
    struct Bounds {
        x: f64,
        y: f64,
        width: f64,
        height: f64,
    }

    #[link(name = "CoreGraphics", kind = "framework")]
    extern "C" {
        fn CGWindowListCopyWindowInfo(options: u32, relative_to: u32) -> Ref;
        fn CGRectMakeWithDictionaryRepresentation(dict: Ref, rect: *mut Bounds) -> bool;
        fn CGEventCreate(source: Ref) -> Ref;
        fn CGEventGetLocation(event: Ref) -> Location;
        static kCGWindowLayer: Ref;
        static kCGWindowOwnerPID: Ref;
        static kCGWindowNumber: Ref;
        static kCGWindowBounds: Ref;
        static kCGWindowAlpha: Ref;
    }

    #[link(name = "CoreFoundation", kind = "framework")]
    extern "C" {
        fn CFRelease(value: Ref);
        fn CFArrayGetCount(array: Ref) -> isize;
        fn CFArrayGetValueAtIndex(array: Ref, i: isize) -> Ref;
        fn CFDictionaryGetValue(dict: Ref, key: Ref) -> Ref;
        fn CFNumberGetValue(number: Ref, kind: isize, out: *mut f64) -> u8;
    }

    unsafe fn number(dict: Ref, key: Ref) -> Option<f64> {
        let value = CFDictionaryGetValue(dict, key);
        let mut n = 0.0;
        // kCFNumberFloat64Type
        (!value.is_null() && CFNumberGetValue(value, 6, &mut n) != 0).then_some(n)
    }

    unsafe fn geometry(dict: Ref) -> Option<(u32, Rect)> {
        if number(dict, kCGWindowLayer)? != 0.0
            || !super::external_owner(number(dict, kCGWindowOwnerPID)? as u32)
            || number(dict, kCGWindowAlpha).unwrap_or(1.0) <= 0.0
        {
            return None;
        }
        let id = number(dict, kCGWindowNumber)? as u32;
        let bounds = CFDictionaryGetValue(dict, kCGWindowBounds);
        let mut r = Bounds::default();
        if bounds.is_null() || !CGRectMakeWithDictionaryRepresentation(bounds, &mut r) {
            return None;
        }
        Some((
            id,
            Rect {
                left: r.x.round() as i32,
                top: r.y.round() as i32,
                right: (r.x + r.width).round() as i32,
                bottom: (r.y + r.height).round() as i32,
            },
        ))
    }

    pub(super) fn windows() -> Vec<(u32, Rect)> {
        // Only fetch the numeric keys above. Never enumerate dictionary entries.
        // Array elements and their values are borrowed until the Copy is released.
        unsafe {
            const ON_SCREEN_ONLY: u32 = 1;
            const EXCLUDE_DESKTOP: u32 = 1 << 4;
            let list = CGWindowListCopyWindowInfo(ON_SCREEN_ONLY | EXCLUDE_DESKTOP, 0);
            if list.is_null() {
                return Vec::new();
            }
            let windows = (0..CFArrayGetCount(list))
                .filter_map(|i| geometry(CFArrayGetValueAtIndex(list, i)))
                .collect();
            CFRelease(list);
            windows
        }
    }

    pub(super) fn cursor() -> Option<Point> {
        unsafe {
            let event = CGEventCreate(null());
            if event.is_null() {
                return None;
            }
            let p = CGEventGetLocation(event);
            CFRelease(event);
            Some(Point {
                x: p.x.round() as i32,
                y: p.y.round() as i32,
            })
        }
    }
}

#[tauri::command]
pub fn get_desktop_scene(
    window: Window,
    include_ledges: Option<bool>,
    include_cursor: Option<bool>,
) -> Result<Scene, String> {
    if window.label() != "main" && crate::companions::pet_label(window.label()).is_none() {
        return Err("pet windows only".into());
    }
    let scale = window.scale_factor().map_err(|e| e.to_string())?;
    let pos = window.outer_position().map_err(|e| e.to_string())?;
    let size = window.outer_size().map_err(|e| e.to_string())?;
    let monitor = window
        .current_monitor()
        .map_err(|e| e.to_string())?
        .ok_or("No monitor")?;
    let work_area = area(&monitor);
    #[cfg(target_os = "macos")]
    let (windows, cursor) = (
        if include_ledges.unwrap_or(true) {
            mac::windows()
        } else {
            Vec::new()
        },
        if include_cursor.unwrap_or(true) {
            mac::cursor()
        } else {
            None
        },
    );
    #[cfg(not(target_os = "macos"))]
    let (windows, cursor) = {
        let _ = (include_ledges, include_cursor);
        (Vec::new(), None)
    };
    Ok(Scene {
        ledges: visible(&windows, work_area),
        obstacles: windows
            .into_iter()
            .filter(|(_, r)| {
                r.left < work_area.right
                    && r.right > work_area.left
                    && r.bottom > work_area.top
                    && r.top < work_area.bottom
            })
            .map(|(id, bounds)| Ledge {
                id,
                origin_left: bounds.left,
                bounds,
            })
            .collect(),
        cursor,
        work_area,
        pet_rect: PetRect {
            x: logical(pos.x, scale),
            y: logical(pos.y, scale),
            width: logical(size.width as i32, scale),
            height: logical(size.height as i32, scale),
            scale_factor: scale,
        },
    })
}

// Project onto the closest usable monitor. A rectangular union alone leaves
// unreachable holes between staggered displays.
fn nearest(
    p: Point,
    width: i32,
    height: i32,
    screens: impl Iterator<Item = Rect>,
) -> Option<Point> {
    screens
        .map(|r| Point {
            x: p.x.clamp(r.left, (r.right - width).max(r.left)),
            y: p.y.clamp(r.top, (r.bottom - height).max(r.top)),
        })
        .min_by_key(|q| i128::from(p.x.abs_diff(q.x)).pow(2) + i128::from(p.y.abs_diff(q.y)).pow(2))
}

#[tauri::command]
pub fn move_pet_window(window: Window, x: i32, y: i32) -> Result<(), String> {
    if window.label() != "main" {
        return Err("main window only".into());
    }
    move_clamped(window, x, y)
}

pub fn move_clamped(window: Window, x: i32, y: i32) -> Result<(), String> {
    let monitors = window.available_monitors().map_err(|e| e.to_string())?;
    let scale = window.scale_factor().map_err(|e| e.to_string())?;
    let size = window
        .outer_size()
        .map_err(|e| e.to_string())?
        .to_logical::<i32>(scale);
    let p = nearest(
        Point { x, y },
        size.width,
        size.height,
        monitors.iter().map(area),
    )
    .ok_or("No monitor")?;
    window
        .set_position(LogicalPosition::new(p.x, p.y))
        .map_err(|e| e.to_string())
}

fn slot(screen: Rect, main: Point, occupied: &[(i32, i32)]) -> Point {
    // Start close enough to meet. Search in both directions near screen edges.
    (1..=5)
        .flat_map(|i| [i, -i])
        .map(|i| {
            nearest(
                Point {
                    x: main.x + i * 106 - 74,
                    y: main.y - 110,
                },
                148,
                148,
                [screen].into_iter(),
            )
            .unwrap()
        })
        .max_by_key(|p| {
            let x = p.x + 74;
            let space = occupied
                .iter()
                .filter(|(_, y)| (p.y + 110).abs_diff(*y) < 85)
                .map(|(other, _)| x.abs_diff(*other))
                .min()
                .unwrap_or(u32::MAX);
            (
                space.min(x.abs_diff(main.x)).min(95),
                std::cmp::Reverse(x.abs_diff(main.x)),
            )
        })
        .unwrap()
}

// CoreGraphics reports the cursor in global logical points, including on mixed-DPI desktops.
pub fn recall(window: &Window) -> tauri::Result<()> {
    #[cfg(target_os = "macos")]
    if let Some(cursor) = mac::cursor() {
        for monitor in window.available_monitors()? {
            let scale = monitor.scale_factor();
            let pos = monitor.position().to_logical::<i32>(scale);
            let size = monitor.size().to_logical::<i32>(scale);
            // The menu bar itself is outside the work area.
            if (pos.x..pos.x + size.width).contains(&cursor.x)
                && (pos.y..pos.y + size.height).contains(&cursor.y)
            {
                let work = area(&monitor);
                let pet = window.outer_size()?.to_logical::<i32>(window.scale_factor()?);
                return window.set_position(LogicalPosition::new(
                    work.left + (work.right - work.left - pet.width).max(0) / 2,
                    (work.bottom - pet.height).max(work.top),
                ));
            }
        }
    }
    window.center()
}

pub fn spawn(window: &Window, occupied: &[(i32, i32)]) -> Result<(i32, i32), String> {
    let scale = window.scale_factor().map_err(|e| e.to_string())?;
    let pos = window
        .outer_position()
        .map_err(|e| e.to_string())?
        .to_logical::<i32>(scale);
    let m = window
        .current_monitor()
        .map_err(|e| e.to_string())?
        .ok_or("No monitor")?;
    let p = slot(
        area(&m),
        Point {
            x: pos.x + 130,
            y: pos.y + 220,
        },
        occupied,
    );
    Ok((p.x, p.y))
}

#[cfg(test)]
mod tests {
    use super::*;
    const SCREEN: Rect = Rect {
        left: 0,
        top: 25,
        right: 1000,
        bottom: 800,
    };

    #[test]
    fn own_process_is_neither_ledge_nor_obstacle() {
        assert!(!external_owner(std::process::id()));
        assert!(external_owner(std::process::id().wrapping_add(1)));
    }

    #[test]
    fn companion_slots_avoid_each_other_and_stay_on_screen() {
        let mut used = vec![];
        for _ in 0..4 {
            let p = slot(SCREEN, Point { x: 130, y: 780 }, &used);
            assert!((0..=852).contains(&p.x));
            assert_eq!(p.y, 652);
            assert!(used.iter().all(|(x, _)| x.abs_diff(p.x + 74) >= 95));
            used.push((p.x + 74, p.y + 110));
        }
        let p = nearest(
            Point {
                x: i32::MIN,
                y: i32::MAX,
            },
            148,
            148,
            [SCREEN].into_iter(),
        );
        assert_eq!(p, Some(Point { x: 0, y: 652 }));
    }

    #[cfg(target_os = "macos")]
    #[test]
    fn native_scene_smoke() {
        // A headless runner may have no on-screen application windows.
        let windows = super::mac::windows();
        assert!(windows
            .iter()
            .all(|(_, r)| r.left <= r.right && r.top <= r.bottom));
        assert!(super::mac::cursor().is_some());
    }

    #[test]
    fn clipping_and_occlusion() {
        let back = Rect {
            left: -20,
            right: 1050,
            top: 200,
            bottom: 500,
        };
        let front = Rect {
            left: 120,
            right: 220,
            top: 160,
            bottom: 210,
        };
        let result = visible(&[(1, front), (2, back), (3, back)], SCREEN);
        assert_eq!(
            result
                .iter()
                .map(|l| (l.id, l.bounds.left, l.bounds.right, l.origin_left))
                .collect::<Vec<_>>(),
            [(2, 0, 120, -20), (2, 220, 1000, -20)]
        );
    }

    #[test]
    fn dimensions_and_offscreen() {
        let r = Rect {
            left: 0,
            right: 140,
            top: 25,
            bottom: 105,
        };
        assert_eq!(visible(&[(1, r)], SCREEN).len(), 1);
        for rect in [
            Rect { right: 139, ..r },
            Rect { bottom: 104, ..r },
            Rect { top: 24, ..r },
            Rect {
                left: 990,
                right: 1150,
                ..r
            },
        ] {
            assert!(visible(&[(2, rect)], SCREEN).is_empty());
        }
    }

    #[test]
    fn retina_negative_origin_and_monitor_gaps() {
        let second = Rect {
            left: logical(-2560, 2.0),
            right: 0,
            top: 200,
            bottom: 960,
        };
        let clamp = |x, y| nearest(Point { x, y }, 260, 280, [SCREEN, second].into_iter()).unwrap();
        assert_eq!(clamp(-1400, 1000), Point { x: -1280, y: 680 });
        assert_eq!(clamp(-30, 0), Point { x: 0, y: 25 });
        assert_eq!(clamp(900, 720), Point { x: 740, y: 520 });
        assert_eq!(clamp(-500, 350), Point { x: -500, y: 350 });
    }
}
