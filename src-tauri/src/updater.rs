use reqwest::{redirect::Policy, Client, StatusCode};
use semver::Version;
use serde::{Deserialize, Serialize};
use std::time::Duration;
use tauri_plugin_opener::OpenerExt;

const CURRENT: &str = env!("CARGO_PKG_VERSION");
const API: &str = "https://api.github.com/repos/3148427574-cloud/aeri/releases/latest";
const RELEASES: &str = "https://github.com/3148427574-cloud/aeri/releases";

#[derive(Deserialize)]
struct Release {
    tag_name: String,
    body: Option<String>,
    published_at: Option<String>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Update {
    current_version: &'static str,
    latest_version: Option<String>,
    has_update: bool,
    release_url: String,
    notes: String,
    published_at: Option<String>,
    status: &'static str,
}

fn version(tag: &str) -> Option<Version> {
    Version::parse(tag.strip_prefix('v').unwrap_or(tag)).ok()
}

fn result(status: &'static str) -> Update {
    Update {
        current_version: CURRENT,
        latest_version: None,
        has_update: false,
        release_url: RELEASES.to_owned(),
        notes: String::new(),
        published_at: None,
        status,
    }
}

fn compare(release: Release) -> Update {
    let Some(latest) = version(&release.tag_name) else {
        return result("unavailable");
    };
    let newer = latest
        .cmp_precedence(&Version::parse(CURRENT).unwrap())
        .is_gt();
    Update {
        latest_version: Some(latest.to_string()),
        has_update: newer,
        // Construct from a strictly parsed tag. Never follow a URL supplied by the API.
        release_url: format!("{RELEASES}/tag/{}", release.tag_name),
        notes: release
            .body
            .unwrap_or_default()
            .chars()
            .take(4096)
            .collect(),
        published_at: release.published_at,
        ..result(if newer { "update" } else { "current" })
    }
}

async fn fetch() -> Result<Update, reqwest::Error> {
    let mut response = Client::builder()
        .user_agent(concat!("Aeri/", env!("CARGO_PKG_VERSION")))
        .https_only(true)
        .redirect(Policy::none())
        .timeout(Duration::from_secs(8))
        .build()?
        .get(API)
        .send()
        .await?;
    match response.status() {
        StatusCode::NOT_FOUND => return Ok(result("preview")),
        StatusCode::OK => (),
        _ => return Ok(result("unavailable")),
    }
    let mut body = Vec::new();
    while let Some(chunk) = response.chunk().await? {
        if body.len() + chunk.len() > 1024 * 1024 {
            return Ok(result("unavailable"));
        }
        body.extend_from_slice(&chunk);
    }
    Ok(serde_json::from_slice(&body)
        .map(compare)
        .unwrap_or_else(|_| result("unavailable")))
}

#[tauri::command]
pub async fn check_for_update() -> Update {
    fetch().await.unwrap_or_else(|_| result("offline"))
}

fn allowed(url: &str) -> bool {
    url == RELEASES
        || url
            .strip_prefix(RELEASES)
            .and_then(|path| path.strip_prefix("/tag/"))
            .and_then(version)
            .is_some()
}

#[tauri::command]
pub fn open_release(app: tauri::AppHandle, url: String) -> Result<(), String> {
    if !allowed(&url) {
        return Err("发布页地址无效".into());
    }
    app.opener()
        .open_url(url, None::<&str>)
        .map_err(|_| "请稍后再试".into())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn strict_precedence() {
        let base = version("2.0.0").unwrap();
        for (tag, newer) in [
            ("v2.0.1", true),
            ("2.1.0", true),
            ("2.0.0-beta.1", false),
            ("2.0.0+build", false),
        ] {
            assert_eq!(version(tag).unwrap().cmp_precedence(&base).is_gt(), newer);
        }
        assert!(version("v02.0.0").is_none());
    }
    #[test]
    fn only_repo_releases() {
        assert!(allowed(RELEASES));
        assert!(allowed(&format!("{RELEASES}/tag/v2.0.1")));
        for suffix in [
            "-evil",
            "/../",
            "/tag/v2.1.0?redirect",
            "/tag/v2.1.0/..",
            "/tag/v2.1.0#x",
        ] {
            assert!(!allowed(&format!("{RELEASES}{suffix}")));
        }
        assert!(!allowed(
            "https://github.com.example.org/3148427574-cloud/aeri/releases"
        ));
    }
    #[test]
    fn malformed_and_missing_releases_never_offer_download() {
        assert!(
            !compare(Release {
                tag_name: "nightly".into(),
                body: None,
                published_at: None
            })
            .has_update
        );
        assert!(!result("preview").has_update);
        assert!(!result("offline").has_update);
    }
}
