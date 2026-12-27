use super::{Response, UNAVAILABLE};
use base64::{Engine, engine::general_purpose::STANDARD};
use hmac::{Hmac, KeyInit, Mac};
use serde_json::{Value, json};
use sha2::Sha256;
use tauri::AppHandle;
use zeroize::Zeroizing;

pub(super) fn perform(app: &AppHandle, request: &Value) -> Response<Value> {
    let action = request["action"].as_str().ok_or(UNAVAILABLE)?;
    let id = request["id"].as_str().unwrap_or_default();
    let scope = request["scope"].as_str().unwrap_or_default();
    let mut key = Zeroizing::new([0u8; 32]);
    #[cfg(target_os = "linux")]
    super::linux::process(app, action, id, scope, &mut key)?;
    #[cfg(any(target_os = "macos", all(target_os = "windows", target_env = "msvc")))]
    platform(app, action, id, scope, &mut key)?;
    #[cfg(not(any(
        target_os = "macos",
        target_os = "linux",
        all(target_os = "windows", target_env = "msvc")
    )))]
    return Err(UNAVAILABLE);
    if action == "supported" {
        return Ok(json!({"supported":true}));
    }
    if action == "remove" {
        return Ok(json!({}));
    }
    let mut mac = Hmac::<Sha256>::new_from_slice(&key[..]).map_err(|_| UNAVAILABLE)?;
    mac.update(b"rezics-vault-local-v1/");
    mac.update(scope.as_bytes());
    let output = Zeroizing::new(<[u8; 32]>::from(mac.finalize().into_bytes()));
    Ok(json!({"key":STANDARD.encode(output.as_slice())}))
}

#[cfg(any(target_os = "macos", all(target_os = "windows", target_env = "msvc")))]
fn platform(
    app: &AppHandle,
    action: &str,
    id: &str,
    scope: &str,
    output: &mut [u8; 32],
) -> Response<()> {
    use std::ffi::{CString, c_char};
    unsafe extern "C" {
        fn vault_platform_key(
            window: usize,
            operation: i32,
            id: *const c_char,
            approval: i32,
            key: *mut u8,
            sealed: *mut u8,
        ) -> i32;
    }
    let operation = match action {
        "supported" => 0,
        "create" => 1,
        "open" => 2,
        "remove" => 3,
        #[cfg(target_os = "macos")]
        "prepare" => 4,
        _ => return Err(UNAVAILABLE),
    };
    let mut sealed = [0u8; 256];
    #[cfg(target_os = "windows")]
    let (window, file) = {
        use tauri::Manager;
        let view = app.get_webview_window("main").ok_or(UNAVAILABLE)?;
        let file = app
            .path()
            .app_local_data_dir()
            .map_err(|_| UNAVAILABLE)?
            .join(format!("device-{id}.tpm"));
        if action == "open" {
            use std::io::Read;
            std::fs::File::open(&file)
                .and_then(|mut file| file.read_exact(&mut sealed))
                .map_err(|_| UNAVAILABLE)?;
        }
        (view.hwnd().map_err(|_| UNAVAILABLE)?.0 as usize, file)
    };
    #[cfg(target_os = "macos")]
    let window = {
        let _ = app;
        0
    };
    let name = CString::new(id).map_err(|_| UNAVAILABLE)?;
    // Both fixed-size buffers remain valid for this synchronous call. Only
    // Windows uses sealed, for an RSA-2048 OAEP ciphertext.
    let success = unsafe {
        vault_platform_key(
            window,
            operation,
            name.as_ptr(),
            (scope == "approval") as i32,
            output.as_mut_ptr(),
            sealed.as_mut_ptr(),
        )
    };
    if success != 1 {
        return Err(UNAVAILABLE);
    }
    #[cfg(target_os = "windows")]
    if action == "create" {
        use std::io::Write;
        let mut f = std::fs::File::create_new(file).map_err(|_| UNAVAILABLE)?;
        f.write_all(&sealed)
            .and_then(|_| f.sync_all())
            .map_err(|_| UNAVAILABLE)?;
    } else if action == "remove" {
        let _ = std::fs::remove_file(file);
    }
    Ok(())
}

static APP: std::sync::OnceLock<AppHandle> = std::sync::OnceLock::new();

extern "C" fn lock() {
    use tauri::Manager;
    if let Some(app) = APP.get() {
        if let Some(view) = app.get_webview_window("main") {
            let _ = view.eval("window.dispatchEvent(new Event('vault:device-lock'))");
        }
    }
}

pub(crate) fn watch(app: &AppHandle) {
    if APP.set(app.clone()).is_err() {
        return;
    }
    #[cfg(target_os = "linux")]
    super::linux::watch(lock);
    #[cfg(any(target_os = "macos", all(target_os = "windows", target_env = "msvc")))]
    {
        unsafe extern "C" {
            fn vault_watch_lock(window: usize, locked: extern "C" fn());
        }
        #[cfg(target_os = "windows")]
        let window = {
            use tauri::Manager;
            let Some(hwnd) = app
                .get_webview_window("main")
                .and_then(|view| view.hwnd().ok())
            else {
                return;
            };
            hwnd.0 as usize
        };
        #[cfg(target_os = "macos")]
        let window = 0;
        // Installed on the UI thread, and the callback lives for the process lifetime.
        unsafe { vault_watch_lock(window, lock) };
    }
}
