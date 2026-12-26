mod backups;
mod device;
#[cfg(target_os = "android")]
mod provider;
mod storage;

#[cfg(target_vendor = "apple")]
fn provider_root(default: std::path::PathBuf) -> std::io::Result<std::path::PathBuf> {
    unsafe extern "C" {
        fn vault_shared_root(out: *mut std::ffi::c_char, size: usize) -> i32;
    }
    let mut path = [0i8; 4096];
    match unsafe { vault_shared_root(path.as_mut_ptr(), path.len()) } {
        0 => Ok(default),
        1 => Ok(unsafe { std::ffi::CStr::from_ptr(path.as_ptr()) }
            .to_string_lossy()
            .into_owned()
            .into()),
        _ => Err(std::io::Error::other("Vault app group unavailable")),
    }
}

use rezics_vault_core::Vault;
use std::sync::{Arc, Mutex};
use storage::{Records, Storage};
use tauri::{Manager, State};

struct DataRoot(std::path::PathBuf);

type Shared<T> = Arc<Mutex<T>>;
type Response<T> = Result<T, &'static str>;

async fn blocking<T, R>(
    state: State<'_, Shared<T>>,
    operation: impl FnOnce(&mut T) -> Response<R> + Send + 'static,
) -> Response<R>
where
    T: Send + 'static,
    R: Send + 'static,
{
    let state = Arc::clone(state.inner());
    tauri::async_runtime::spawn_blocking(move || {
        let mut guard = state.lock().map_err(|_| "Restart Vault to continue.")?;
        operation(&mut guard)
    })
    .await
    .map_err(|_| "The vault operation was interrupted.")?
}

#[tauri::command]
fn vault_supports_backup_folders(_app: tauri::AppHandle) -> bool {
    #[cfg(desktop)]
    {
        true
    }
    #[cfg(mobile)]
    {
        tauri_plugin_vault_folders::supported(&_app)
    }
}

#[tauri::command]
async fn vault_request(state: State<'_, Shared<Vault>>, request: String) -> Response<String> {
    blocking(state, move |vault| vault.execute(request)).await
}

const READ: &str = "Vault changed or storage is unavailable. Reopen the vault and try again.";

#[tauri::command]
fn vault_scope(root: State<'_, DataRoot>) -> Response<String> {
    storage::scope(&root.0).map_err(|_| READ)
}

#[tauri::command]
async fn vault_select(
    root: State<'_, DataRoot>,
    state: State<'_, Shared<Storage>>,
    scope: String,
) -> Response<()> {
    let data = root.0.clone();
    blocking(state, move |db| {
        *db = storage::select(&data, &scope).map_err(|_| READ)?;
        Ok(())
    })
    .await
}

#[tauri::command]
async fn vault_manifest(state: State<'_, Shared<Storage>>) -> Response<Option<String>> {
    blocking(state, |db| db.manifest().map_err(|_| READ)).await
}

#[tauri::command]
async fn vault_count(
    state: State<'_, Shared<Storage>>,
    expected: String,
    prefix: String,
) -> Response<i64> {
    blocking(state, move |db| {
        db.count(&expected, &prefix).map_err(|_| READ)
    })
    .await
}

#[tauri::command]
async fn vault_get(
    state: State<'_, Shared<Storage>>,
    expected: String,
    keys: Vec<String>,
) -> Response<Records> {
    blocking(state, move |db| db.get(&expected, &keys).map_err(|_| READ)).await
}

#[tauri::command]
async fn vault_scan(
    state: State<'_, Shared<Storage>>,
    expected: String,
    prefix: String,
    after: String,
    limit: i64,
    reverse: bool,
    keys_only: bool,
) -> Response<Records> {
    blocking(state, move |db| {
        db.scan(&expected, &prefix, &after, limit, reverse, keys_only)
            .map_err(|_| READ)
    })
    .await
}

#[tauri::command]
async fn vault_swap(
    _app: tauri::AppHandle,
    state: State<'_, Shared<Storage>>,
    expected: Option<String>,
    manifest: String,
    records: Records,
    remove: Vec<String>,
    clear_prefixes: Vec<String>,
) -> Response<bool> {
    blocking(state, move |db| {
        let (applied, _removed) = db
            .swap(
                expected.as_deref(),
                &manifest,
                &records,
                &remove,
                &clear_prefixes,
            )
            .map_err(|_| "Could not commit the change to local vault storage.")?;
        #[cfg(target_os = "android")]
        if let Some(token) = _removed {
            tauri_plugin_vault_folders::release(&_app, &token);
        }
        Ok(applied)
    })
    .await
}

// Android can take its task snapshot before the WebView receives a pause event.
// Protect Overview while leaving user-initiated screenshots available.
#[cfg(target_os = "android")]
fn protect_overview(view: &tauri::WebviewWindow) {
    let scheduled = view.with_webview(|webview| {
        webview.jni_handle().exec(|env, activity, _| {
            let result = env
                .get_static_field("android/os/Build$VERSION", "SDK_INT", "I")
                .and_then(|value| value.i())
                .and_then(|api| {
                    if api >= 33 {
                        env.call_method(
                            activity,
                            "setRecentsScreenshotEnabled",
                            "(Z)V",
                            &[false.into()],
                        )?;
                    }
                    Ok(())
                });
            if result.is_err() {
                let _ = env.exception_clear();
                eprintln!("Vault could not disable Android task snapshots.");
            }
        });
    });
    if scheduled.is_err() {
        eprintln!("Vault could not reach the Android activity.");
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let builder = tauri::Builder::default().manage(backups::Selection::default());
    #[cfg(mobile)]
    let builder = builder.plugin(tauri_plugin_vault_folders::init());
    #[cfg(mobile)]
    let builder = builder.on_window_event(|window, event| {
        // Android Overview can mirror the running activity while it is still resumed.
        // Cover it as soon as focus moves to the launcher, before the pause callback.
        let active = match event {
            tauri::WindowEvent::Suspended => false,
            tauri::WindowEvent::Resumed => true,
            #[cfg(target_os = "android")]
            tauri::WindowEvent::Focused(focus) => *focus,
            _ => return,
        };
        if let Some(view) = window.get_webview_window(window.label()) {
            #[cfg(target_os = "android")]
            if matches!(event, tauri::WindowEvent::Resumed) {
                protect_overview(&view);
            }
            let _ = view.eval(if active {
                "window.dispatchEvent(new Event('vault:resume'))"
            } else {
                "window.dispatchEvent(new Event('vault:suspend'))"
            });
        }
    });
    builder
        .manage(Shared::<Vault>::default())
        .setup(|app| {
            #[cfg(target_os = "android")]
            if let Some(view) = app.get_webview_window("main") {
                protect_overview(&view);
            }
            #[cfg(desktop)]
            device::watch(app.handle());
            let data = app.path().app_local_data_dir()?;
            #[cfg(target_vendor = "apple")]
            let data = provider_root(data)?;
            std::fs::create_dir_all(&data)?;
            let storage = Storage::open(&storage::active_database(&data)?)?;
            app.manage(DataRoot(data));
            app.manage(Arc::new(Mutex::new(storage)));
            Ok(())
        })
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(
            tauri::plugin::Builder::<_, ()>::new("vault-navigation")
                .on_navigation(|webview, url| {
                    if cfg!(dev)
                        && webview
                            .app_handle()
                            .config()
                            .build
                            .dev_url
                            .as_ref()
                            .is_some_and(|dev_url| dev_url.origin() == url.origin())
                    {
                        return true;
                    }
                    url.port().is_none()
                        && matches!(
                            (url.scheme(), url.host_str()),
                            ("tauri", Some("localhost"))
                                | ("http" | "https", Some("tauri.localhost"))
                        )
                })
                .build(),
        )
        .invoke_handler(tauri::generate_handler![
            vault_request,
            device::vault_supports_device_lock,
            device::vault_device_key,
            device::vault_remove_device_key,
            vault_scope,
            vault_select,
            vault_manifest,
            vault_scan,
            vault_count,
            vault_get,
            vault_swap,
            vault_supports_backup_folders,
            backups::vault_pick_backup_folder,
            backups::vault_backup_plan,
            backups::vault_set_backup_plan,
            backups::vault_begin_backup,
            backups::vault_write_backup,
            backups::vault_finish_backup
        ])
        .run(tauri::generate_context!())
        .expect("failed to start REZICS Vault");
}
