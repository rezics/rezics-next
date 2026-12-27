#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod files;

use files::{FileError, FileResult, LocalFile, ManuscriptFiles, OpenedManuscript, SaveManuscript};
use tauri::{AppHandle, Manager, State, WebviewWindow};
use tauri_plugin_dialog::{DialogExt, FilePath};

fn selected_path(selection: FilePath) -> FileResult<std::path::PathBuf> {
    selection
        .into_path()
        .map_err(|_| FileError::FileUnavailable)
}

#[tauri::command]
async fn open_manuscript(
    app: AppHandle,
    window: WebviewWindow,
    files: State<'_, ManuscriptFiles>,
) -> FileResult<Option<OpenedManuscript>> {
    let choice = tauri::async_runtime::spawn_blocking(move || {
        app.dialog()
            .file()
            .set_parent(&window)
            .add_filter("Markdown", &["md", "markdown"])
            .blocking_pick_file()
    })
    .await
    .map_err(|_| FileError::Io)?;
    choice
        .map(|value| files.open(selected_path(value)?))
        .transpose()
}

#[tauri::command]
fn release_manuscript(files: State<'_, ManuscriptFiles>, handle: String) -> FileResult<()> {
    files.release(&handle)
}

#[tauri::command]
async fn save_manuscript(
    files: State<'_, ManuscriptFiles>,
    handle: String,
    source: Option<String>,
) -> FileResult<Option<SaveManuscript>> {
    // A review supplies only the current handle. Never stage or replace on that path.
    match source {
        Some(source) => files.save(&handle, &source).map(Some),
        None => files.check(&handle),
    }
}

async fn copy_destination(
    app: AppHandle,
    window: WebviewWindow,
    suggested_name: String,
) -> FileResult<Option<std::path::PathBuf>> {
    let choice = tauri::async_runtime::spawn_blocking(move || {
        let mut dialog = app
            .dialog()
            .file()
            .set_parent(&window)
            .add_filter("Markdown", &["md", "markdown"]);
        if !suggested_name.is_empty()
            && !suggested_name.contains(['/', '\\', '\0'])
            && suggested_name.len() <= 255
        {
            dialog = dialog.set_file_name(suggested_name);
        }
        dialog.blocking_save_file()
    })
    .await
    .map_err(|_| FileError::Io)?;
    choice.map(selected_path).transpose()
}

#[tauri::command]
async fn save_manuscript_as(
    app: AppHandle,
    window: WebviewWindow,
    files: State<'_, ManuscriptFiles>,
    suggested_name: String,
    source: String,
) -> FileResult<Option<LocalFile>> {
    copy_destination(app, window, suggested_name)
        .await?
        .map(|path| files.save_as(path, &source))
        .transpose()
}

#[tauri::command]
async fn write_proof(
    app: AppHandle,
    window: WebviewWindow,
    files: State<'_, ManuscriptFiles>,
    suggested_name: String,
    source: String,
) -> FileResult<Option<String>> {
    copy_destination(app, window, suggested_name)
        .await?
        .map(|path| files.write_proof(path, &source))
        .transpose()
}

fn main() {
    tauri::Builder::default()
        .manage(ManuscriptFiles::default())
        .plugin(tauri_plugin_dialog::init())
        .plugin(
            tauri::plugin::Builder::<_, ()>::new("manuscript-navigation")
                .on_navigation(|webview, url| {
                    if cfg!(dev)
                        && webview
                            .app_handle()
                            .config()
                            .build
                            .dev_url
                            .as_ref()
                            .is_some_and(|dev_url| url.origin() == dev_url.origin())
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
            open_manuscript,
            release_manuscript,
            save_manuscript,
            save_manuscript_as,
            write_proof
        ])
        .run(tauri::generate_context!())
        .expect("failed to start the local editor");
}
