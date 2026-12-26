use crate::Response;
use serde_json::{Value, json};
use tauri::AppHandle;

#[cfg(desktop)]
mod desktop;
#[cfg(desktop)]
pub(crate) use desktop::watch;
#[cfg(target_os = "linux")]
mod linux;

const UNAVAILABLE: &str = "Device unlock is unavailable.";

async fn operation(_app: AppHandle, _request: Value) -> Response<Value> {
    #[cfg(mobile)]
    {
        tauri::async_runtime::spawn_blocking(move || {
            tauri_plugin_vault_folders::device_lock(&_app, _request)
        })
        .await
        .map_err(|_| UNAVAILABLE)?
    }
    #[cfg(desktop)]
    {
        tauri::async_runtime::spawn_blocking(move || desktop::perform(&_app, &_request))
            .await
            .map_err(|_| UNAVAILABLE)?
    }
}

fn valid(id: &str) -> bool {
    id.len() == 36 && id.bytes().all(|c| c.is_ascii_hexdigit() || c == b'-')
}

#[tauri::command]
pub async fn vault_supports_device_lock(app: AppHandle) -> bool {
    operation(app, json!({ "action": "supported" }))
        .await
        .is_ok_and(|result| result["supported"] == true)
}

#[tauri::command]
pub async fn vault_device_key(
    app: AppHandle,
    id: String,
    scope: String,
    create: bool,
) -> Response<String> {
    if !valid(&id) {
        return Err(UNAVAILABLE);
    }
    let (action, scope) = match (scope.as_str(), create) {
        // The native picker can open this binding after system verification.
        // Preparing it never invokes a prompt or enrolls a new authenticator.
        ("account", true) if cfg!(any(target_vendor = "apple", target_os = "android")) => {
            ("prepare", "profile")
        }
        (scope @ ("profile" | "approval"), _) => (if create { "create" } else { "open" }, scope),
        _ => return Err(UNAVAILABLE),
    };
    let value = operation(app, json!({ "action": action, "id": id, "scope": scope })).await?;
    value["key"].as_str().map(str::to_owned).ok_or(UNAVAILABLE)
}

#[tauri::command]
pub async fn vault_remove_device_key(app: AppHandle, id: String) -> Response<()> {
    if !valid(&id) {
        return Err(UNAVAILABLE);
    }
    operation(app, json!({ "action": "remove", "id": id })).await?;
    Ok(())
}
