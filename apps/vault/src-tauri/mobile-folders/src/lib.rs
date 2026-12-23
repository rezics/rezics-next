#![cfg(mobile)]

use serde_json::{Value, json};
use std::path::Path;
use tauri::{
    AppHandle, Manager, Runtime,
    plugin::{Builder, PluginHandle, TauriPlugin},
};

#[cfg(target_os = "ios")]
tauri::ios_plugin_binding!(init_plugin_vault_folders);

struct Folders<R: Runtime>(PluginHandle<R>);
const UNAVAILABLE: &str = "Could not access the selected backup folder.";

pub fn init<R: Runtime>() -> TauriPlugin<R> {
    Builder::new("vault-folders")
        .setup(|app, api| {
            #[cfg(target_os = "android")]
            let bridge = api.register_android_plugin("app.rezics.vault.folders", "BackupFolders");
            #[cfg(target_os = "ios")]
            let bridge = api.register_ios_plugin(init_plugin_vault_folders);
            // Preserve unlock and manual export on a host without the native bridge.
            if let Ok(handle) = bridge {
                app.manage(Folders(handle));
            }
            Ok(())
        })
        .build()
}

pub fn supported<R: Runtime>(app: &AppHandle<R>) -> bool {
    app.try_state::<Folders<R>>().is_some()
}

// Called from a blocking worker. Never wait for a picker or a provider on the UI thread.
fn call<R: Runtime>(app: &AppHandle<R>, command: &str, args: Value) -> Result<Value, &'static str> {
    app.try_state::<Folders<R>>()
        .ok_or(UNAVAILABLE)?
        .inner()
        .0
        .run_mobile_plugin(command, args)
        .map_err(|_| UNAVAILABLE)
}

pub fn pick<R: Runtime>(app: &AppHandle<R>) -> Result<Option<(String, String)>, &'static str> {
    let result = call(app, "chooseFolder", json!({}))?;
    if result.is_null() {
        return Ok(None);
    }
    let token = result["token"].as_str().ok_or(UNAVAILABLE)?;
    let label = result["name"].as_str().ok_or(UNAVAILABLE)?;
    Ok(Some((token.to_owned(), label.to_owned())))
}

#[cfg(target_os = "android")]
pub fn remember<R: Runtime>(app: &AppHandle<R>, token: &str) -> Result<(), &'static str> {
    call(app, "rememberFolder", json!({ "token": token })).map(|_| ())
}

#[cfg(target_os = "android")]
pub fn release<R: Runtime>(app: &AppHandle<R>, token: &str) {
    let _ = call(app, "releaseFolder", json!({ "token": token }));
}

pub fn write<R: Runtime>(
    app: &AppHandle<R>,
    token: &str,
    name: &str,
    source: &Path,
) -> Result<(), &'static str> {
    let result = call(
        app,
        "writeBackup",
        json!({ "token": token, "name": name, "source": source }),
    )?;
    if result["permission"] == false {
        return Err("backup-permission");
    }
    if result["saved"] != true {
        return Err(UNAVAILABLE);
    }
    Ok(())
}

// UI code never calls the plugin directly. Both approval and profile operations
// require a new platform authorization, even within an unlocked app session.
pub fn device_lock<R: Runtime>(
    app: &AppHandle<R>,
    request: Value,
) -> Result<Value, &'static str> {
    call(app, "deviceLock", request).map_err(|_| "Device unlock is unavailable.")
}
