mod storage;

use rezics_vault_core::Vault;
use std::sync::{Arc, Mutex};
use storage::Storage;
use tauri::{Manager, State};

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
async fn vault_request(state: State<'_, Shared<Vault>>, request: String) -> Response<String> {
    blocking(state, move |vault| vault.execute(request)).await
}

#[tauri::command]
async fn vault_read(state: State<'_, Shared<Storage>>, key: String) -> Response<Option<String>> {
    blocking(state, move |db| {
        db.read(&key)
            .map_err(|_| "Could not read local vault storage.")
    })
    .await
}

#[tauri::command]
async fn vault_swap(
    state: State<'_, Shared<Storage>>,
    key: String,
    expected: Option<String>,
    value: Option<String>,
) -> Response<bool> {
    blocking(state, move |db| {
        db.swap(&key, expected.as_deref(), value.as_deref())
            .map_err(|_| "Could not commit the change to local vault storage.")
    })
    .await
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .manage(Shared::<Vault>::default())
        .setup(|app| {
            let data = app.path().app_local_data_dir()?;
            std::fs::create_dir_all(&data)?;
            let storage = Storage::open(&data.join("vault.sqlite3"))?;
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
            vault_read,
            vault_swap
        ])
        .run(tauri::generate_context!())
        .expect("failed to start REZICS Vault");
}
