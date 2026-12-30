// security-framework calls SecItem* in process. Never pass these bytes to a CLI.
#[cfg(target_os = "macos")]
use security_framework::passwords::{
    delete_generic_password, get_generic_password, set_generic_password,
};

#[cfg(target_os = "macos")]
const SERVICE: &str = "com.maka.aeri";
#[cfg(target_os = "macos")]
const ACCOUNT: &str = "cloud_api_key";
const UNAVAILABLE: &str = "无法访问系统钥匙串，请检查权限后重试。";

#[cfg(target_os = "macos")]
fn optional<T>(result: Result<T, security_framework::base::Error>) -> Result<Option<T>, String> {
    match result {
        Ok(value) => Ok(Some(value)),
        Err(err) if err.code() == -25300 => Ok(None), // errSecItemNotFound
        Err(_) => Err(UNAVAILABLE.into()),
    }
}

#[tauri::command]
pub fn has_secure_storage() -> bool {
    cfg!(target_os = "macos")
}

#[tauri::command]
pub async fn save_api_key(key: String) -> Result<(), String> {
    if key.trim().is_empty() {
        return Err("密钥不能为空".into());
    }
    #[cfg(target_os = "macos")]
    return set_generic_password(SERVICE, ACCOUNT, key.as_bytes()).map_err(|_| UNAVAILABLE.into());
    #[cfg(not(target_os = "macos"))]
    Err(UNAVAILABLE.into())
}

#[tauri::command]
pub async fn load_api_key() -> Result<Option<String>, String> {
    #[cfg(target_os = "macos")]
    return optional(get_generic_password(SERVICE, ACCOUNT))?
        .map(String::from_utf8)
        .transpose()
        .map_err(|_| UNAVAILABLE.into());
    #[cfg(not(target_os = "macos"))]
    Ok(None)
}

#[tauri::command]
pub async fn clear_api_key() -> Result<(), String> {
    #[cfg(target_os = "macos")]
    return optional(delete_generic_password(SERVICE, ACCOUNT)).map(|_| ());
    #[cfg(not(target_os = "macos"))]
    Err(UNAVAILABLE.into())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[tokio::test]
    async fn empty_key_never_touches_storage() {
        assert!(save_api_key(" ".into()).await.is_err());
        assert_eq!(has_secure_storage(), cfg!(target_os = "macos"));
    }

    #[cfg(target_os = "macos")]
    #[test]
    fn missing_and_denied_are_distinct() {
        use security_framework::base::Error;
        assert_eq!(optional::<()>(Err(Error::from_code(-25300))), Ok(None));
        assert!(optional::<()>(Err(Error::from_code(-25293))).is_err());
    }
}
